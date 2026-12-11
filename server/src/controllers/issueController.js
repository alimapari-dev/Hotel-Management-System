import mongoose from "mongoose";
import Issue, { ISSUE_STATUSES } from "../models/Issue.js";
import IssueCatalog, { ISSUE_SEVERITIES } from "../models/IssueCatalog.js";
import Room from "../models/Room.js";
import { recordActivity } from "../utils/activityFeed.js";

function nextSeverity(current) {
  const index = ISSUE_SEVERITIES.indexOf(current);
  if (index === -1 || index >= ISSUE_SEVERITIES.length - 1) {
    return "critical";
  }
  return ISSUE_SEVERITIES[index + 1];
}

export async function listIssues(req, res) {
  try {
    const filter = {};

    if (req.user?.role === "guest_stay") {
      if (req.query.room && String(req.query.room) !== String(req.user.roomId)) {
        return res.status(403).json({ error: "Access denied for other rooms." });
      }
      filter.room = req.user.roomId;
    } else if (req.query.room) {
      if (!mongoose.isValidObjectId(req.query.room)) {
        return res.status(400).json({ error: "Invalid room id." });
      }
      filter.room = req.query.room;
    }

    if (req.query.activeOnly === "true") {
      filter.status = { $ne: "resolved" };
    } else if (req.query.status && ISSUE_STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }

    if (req.query.team) {
      const teams = String(req.query.team)
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      if (teams.length === 1) {
        filter.assignedTeam = teams[0];
      } else if (teams.length > 1) {
        filter.assignedTeam = { $in: teams };
      }
    }

    if (req.query.topic) {
      const topic = String(req.query.topic).trim();
      if (topic) {
        filter.issue = topic;
      }
    }

    if (req.query.date) {
      const dateStr = String(req.query.date).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const start = new Date(`${dateStr}T00:00:00.000Z`);
        const end = new Date(`${dateStr}T23:59:59.999Z`);
        filter.createdAt = { $gte: start, $lte: end };
      }
    }

    let issues = await Issue.find(filter)
      .populate("room", "name floor status kind")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
      .sort({ createdAt: -1 });

    if (req.query.floor !== undefined && req.query.floor !== "") {
      const targetFloor = Number(req.query.floor);
      if (Number.isFinite(targetFloor)) {
        issues = issues.filter(
          (item) => item.room && Number(item.room.floor) === targetFloor,
        );
      }
    }

    return res.json(issues);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list issues." });
  }
}

export async function createOrUpdateIssue(req, res) {
  const roomId = req.body?.roomId || req.body?.room;
  const catalogEntryId = req.body?.catalogEntryId || req.body?.catalogEntry;
  const amenity = typeof req.body?.amenity === "string" ? req.body.amenity.trim() : "";
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";

  if (!mongoose.isValidObjectId(roomId)) {
    return res.status(400).json({ error: "Valid room is required." });
  }
  if (!mongoose.isValidObjectId(catalogEntryId)) {
    return res.status(400).json({ error: "Valid issue selection is required." });
  }

  if (req.user?.role === "guest_stay" && String(roomId) !== String(req.user.roomId)) {
    return res.status(403).json({ error: "You can only report issues for your room." });
  }

  try {
    const [room, catalogEntry] = await Promise.all([
      Room.findById(roomId),
      IssueCatalog.findById(catalogEntryId),
    ]);

    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    if (room.status === "maintenance") {
      return res.status(400).json({
        error: "Room is under maintenance. New issues cannot be reported.",
      });
    }
    if (!catalogEntry || !catalogEntry.active) {
      return res.status(400).json({ error: "Selected issue is unavailable." });
    }

    if (amenity) {
      const hasAmenity = Array.isArray(room.amenities)
        ? room.amenities.some((item) => item.type === amenity)
        : false;
      if (!hasAmenity) {
        return res.status(400).json({
          error: `Amenity "${amenity}" does not exist in ${room.name}.`,
        });
      }
    }

    const existing = await Issue.findOne({
      room: room._id,
      catalogEntry: catalogEntry._id,
      amenity,
      status: { $ne: "resolved" },
    });

    const io = req.app.get("io");
    const reporterName = req.user?.name || "Staff";

    if (existing) {
      if (note) {
        existing.note = existing.note && existing.note !== note
          ? `${existing.note}; ${note}`
          : note;
      }
      existing.reportedBy = reporterName;
      await existing.save();

      const populated = await Issue.findById(existing._id)
        .populate("room", "name floor status")
        .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes");

      if (io) {
        io.emit("issue:updated", populated);
      }
      recordActivity(io, {
        type: "issue_updated",
        roomId: room._id,
        severity: populated.severity,
        message: `${room.name}: ${catalogEntry.issue} updated`,
      });

      return res.status(200).json(populated);
    }

    const now = new Date();
    const created = await Issue.create({
      room: room._id,
      amenity,
      catalogEntry: catalogEntry._id,
      category: catalogEntry.category,
      issue: catalogEntry.issue,
      severity: catalogEntry.severity,
      status: "open",
      reportedBy: reporterName,
      assignedTeam: catalogEntry.responsibleTeam,
      note,
      startedAt: now,
    });

    const populated = await Issue.findById(created._id)
      .populate("room", "name floor status")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes");

    if (io) {
      io.emit("issue:created", populated);
    }
    recordActivity(io, {
      type: "issue_created",
      roomId: room._id,
      severity: populated.severity,
      message: `${room.name}: ${catalogEntry.issue} reported`,
    });

    return res.status(201).json(populated);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to report issue." });
  }
}

export async function updateIssueStatus(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid issue id." });
  }

  const nextStatus = typeof req.body?.status === "string" ? req.body.status.trim() : "";
  if (!ISSUE_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ error: "Invalid issue status." });
  }

  try {
    const issue = await Issue.findById(id);
    if (!issue) {
      return res.status(404).json({ error: "Issue not found." });
    }

    issue.status = nextStatus;
    if (nextStatus === "resolved") {
      const resolvedAt = new Date();
      const startTime = (issue.startedAt || issue.createdAt || resolvedAt).getTime();
      issue.resolvedAt = resolvedAt;
      issue.resolutionDurationMs = Math.max(0, resolvedAt.getTime() - startTime);
    } else {
      issue.resolvedAt = null;
      issue.resolutionDurationMs = null;
    }
    await issue.save();

    const populated = await Issue.findById(issue._id)
      .populate("room", "name floor status")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes");

    const io = req.app.get("io");
    if (io) {
      io.emit("issue:updated", populated);
    }

    const roomLabel = populated.room?.name || "Room";
    recordActivity(io, {
      type: "issue_status",
      roomId: populated.room?._id || issue.room,
      severity: populated.severity,
      message: `${roomLabel}: ${populated.issue} marked ${nextStatus.replaceAll("_", " ")}`,
    });

    return res.json(populated);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update issue." });
  }
}

export async function escalateOverdueIssues(io) {
  try {
    const openIssues = await Issue.find({
      status: { $ne: "resolved" },
      escalated: false,
    })
      .populate("catalogEntry", "timeLimitMinutes")
      .populate("room", "name floor status");

    const now = Date.now();
    for (const issue of openIssues) {
      const limitMinutes = issue.catalogEntry?.timeLimitMinutes ?? 30;
      const limitMs = limitMinutes * 60 * 1000;
      if (now - issue.createdAt.getTime() > limitMs) {
        issue.severity = nextSeverity(issue.severity);
        issue.escalated = true;
        issue.escalatedAt = new Date();
        await issue.save();

        const populated = await Issue.findById(issue._id)
          .populate("room", "name floor status")
          .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes");

        const roomLabel = populated.room?.name || "Room";
        const alertMsg = `${roomLabel}: "${populated.issue}" escalated to ${populated.severity}`;

        if (io) {
          io.emit("issue:escalated", {
            issue: populated,
            message: alertMsg,
          });
          io.emit("issue:updated", populated);
        }

        recordActivity(io, {
          type: "issue_escalated",
          roomId: populated.room?._id || issue.room,
          severity: populated.severity,
          message: alertMsg,
        });
      }
    }
  } catch (error) {
    console.error("Escalation check error:", error.message);
  }
}
