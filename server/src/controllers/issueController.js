import mongoose from "mongoose";
import Issue, { ISSUE_STATUSES } from "../models/Issue.js";
import IssueCatalog, { ISSUE_SEVERITIES } from "../models/IssueCatalog.js";
import Room from "../models/Room.js";
import User from "../models/User.js";
import { recordActivity } from "../utils/activityFeed.js";
import { recordAudit } from "../utils/permissions.js";
import { emitRoomScopedEvent } from "../utils/socketEmitter.js";

function nextSeverity(current) {
  const index = ISSUE_SEVERITIES.indexOf(current);
  if (index === -1 || index >= ISSUE_SEVERITIES.length - 1) {
    return "critical";
  }
  return ISSUE_SEVERITIES[index + 1];
}

function generateTicketCode() {
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const stamp = Date.now().toString(36).toUpperCase().slice(-3);
  return `TKT-${stamp}${suffix}`;
}

export async function listIssues(req, res) {
  try {
    if (req.user?.role === "guest") {
      return res.status(403).json({ error: "Access denied. Sign in with an active stay code." });
    }

    const filter = {};
    const isGuestStay = req.user?.role === "guest_stay";

    if (isGuestStay) {
      if (req.query.room && String(req.query.room) !== String(req.user.roomId)) {
        return res.status(403).json({ error: "Access denied for other rooms." });
      }
      filter.room = req.user.roomId;
      if (req.user.stayId) {
        filter.$or = [{ stay: req.user.stayId }, { stay: null }];
      }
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

    if (req.query.assignedTo && mongoose.isValidObjectId(req.query.assignedTo)) {
      filter.assignedTo = req.query.assignedTo;
    }

    if (req.query.priority && ISSUE_SEVERITIES.includes(req.query.priority)) {
      filter.severity = req.query.priority;
    }

    if (req.query.category) {
      filter.category = String(req.query.category).trim();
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
      .populate("assignedTo", "name email role department availability")
      .sort({ createdAt: -1 })
      .lean();

    if (req.query.floor !== undefined && req.query.floor !== "") {
      const targetFloor = Number(req.query.floor);
      if (Number.isFinite(targetFloor)) {
        issues = issues.filter(
          (item) => item.room && Number(item.room.floor) === targetFloor,
        );
      }
    }

    if (isGuestStay) {
      issues = issues.map(({ internalNotes, ...rest }) => rest);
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
  const imageUrl = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";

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
    const reporterRole = req.user?.role || "staff";

    if (existing) {
      if (note) {
        existing.note = existing.note && existing.note !== note
          ? `${existing.note}; ${note}`
          : note;
      }
      if (imageUrl && !existing.imageUrl) {
        existing.imageUrl = imageUrl;
      }
      existing.reportedBy = reporterName;
      existing.history.push({
        status: existing.status,
        actorName: reporterName,
        actorRole: reporterRole,
        note: note || "Duplicate report merged into open ticket",
        timestamp: new Date(),
      });
      await existing.save();

      const populated = await Issue.findById(existing._id)
        .populate("room", "name floor status")
        .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
        .populate("assignedTo", "name email role department availability");

      await emitRoomScopedEvent(io, room._id, "issue:updated", populated);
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
      ticketCode: generateTicketCode(),
      room: room._id,
      stay: req.user?.stayId || null,
      amenity,
      catalogEntry: catalogEntry._id,
      category: catalogEntry.category,
      issue: catalogEntry.issue,
      severity: catalogEntry.severity,
      priority: catalogEntry.severity,
      status: "open",
      reportedBy: reporterName,
      assignedTeam: catalogEntry.responsibleTeam,
      note,
      imageUrl,
      startedAt: now,
      history: [
        {
          status: "open",
          actorName: reporterName,
          actorRole: reporterRole,
          note: note || "Ticket submitted",
          timestamp: now,
        },
      ],
    });

    const populated = await Issue.findById(created._id)
      .populate("room", "name floor status")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
      .populate("assignedTo", "name email role department availability");

    await emitRoomScopedEvent(io, room._id, "issue:created", populated);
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

    const now = new Date();
    issue.status = nextStatus;
    if (nextStatus === "assigned" && !issue.assignedAt) {
      issue.assignedAt = now;
    }
    if (nextStatus === "accepted" && !issue.acceptedAt) {
      issue.acceptedAt = now;
    }
    if (typeof req.body?.resolutionNotes === "string" && req.body.resolutionNotes.trim()) {
      issue.resolutionNotes = req.body.resolutionNotes.trim();
    }

    if (nextStatus === "resolved") {
      const startTime = (issue.startedAt || issue.createdAt || now).getTime();
      issue.resolvedAt = now;
      issue.resolutionDurationMs = Math.max(0, now.getTime() - startTime);
    } else {
      issue.resolvedAt = null;
      issue.resolutionDurationMs = null;
    }

    issue.history.push({
      status: nextStatus,
      actorName: req.user?.name || "Staff",
      actorRole: req.user?.role || "staff",
      note:
        (typeof req.body?.note === "string" && req.body.note.trim()) ||
        (nextStatus === "resolved" ? issue.resolutionNotes : "") ||
        `Status changed to ${nextStatus}`,
      timestamp: now,
    });

    await issue.save();

    const populated = await Issue.findById(issue._id)
      .populate("room", "name floor status")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
      .populate("assignedTo", "name email role department availability");

    const io = req.app.get("io");
    await emitRoomScopedEvent(io, populated.room?._id || issue.room, "issue:updated", populated);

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

export async function updateIssueDetails(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid issue id." });
  }

  try {
    const issue = await Issue.findById(id);
    if (!issue) {
      return res.status(404).json({ error: "Issue not found." });
    }

    const now = new Date();
    const historyNotes = [];

    if (req.body?.assignedTo !== undefined) {
      if (req.body.assignedTo === null || req.body.assignedTo === "") {
        issue.assignedTo = null;
        issue.assignedToName = "";
        historyNotes.push("Unassigned staff member");
      } else {
        if (!mongoose.isValidObjectId(req.body.assignedTo)) {
          return res.status(400).json({ error: "Invalid staff user id." });
        }
        const staff = await User.findById(req.body.assignedTo).select("name role department active").lean();
        if (!staff || staff.active === false) {
          return res.status(404).json({ error: "Selected staff member not found or inactive." });
        }
        issue.assignedTo = staff._id;
        issue.assignedToName = staff.name;
        if (!issue.assignedAt) {
          issue.assignedAt = now;
        }
        if (issue.status === "open") {
          issue.status = "assigned";
        }
        historyNotes.push(`Assigned to ${staff.name}`);
      }
    }

    if (typeof req.body?.assignedTeam === "string" && req.body.assignedTeam.trim()) {
      issue.assignedTeam = req.body.assignedTeam.trim();
      historyNotes.push(`Team set to ${issue.assignedTeam}`);
    }

    if (typeof req.body?.priority === "string" && ISSUE_SEVERITIES.includes(req.body.priority.trim())) {
      const nextPrio = req.body.priority.trim();
      issue.priority = nextPrio;
      issue.severity = nextPrio;
      historyNotes.push(`Priority set to ${nextPrio}`);
    }

    if (typeof req.body?.internalNotes === "string") {
      issue.internalNotes = req.body.internalNotes.trim();
    }

    if (typeof req.body?.resolutionNotes === "string") {
      issue.resolutionNotes = req.body.resolutionNotes.trim();
    }

    if (typeof req.body?.status === "string" && ISSUE_STATUSES.includes(req.body.status.trim())) {
      const nextStatus = req.body.status.trim();
      issue.status = nextStatus;
      if (nextStatus === "resolved") {
        const startTime = (issue.startedAt || issue.createdAt || now).getTime();
        issue.resolvedAt = now;
        issue.resolutionDurationMs = Math.max(0, now.getTime() - startTime);
      } else {
        issue.resolvedAt = null;
        issue.resolutionDurationMs = null;
      }
      historyNotes.push(`Status set to ${nextStatus}`);
    }

    if (req.body?.overrideReason && req.user?.role === "super_admin") {
      await recordAudit({
        req,
        actionType: "TICKET_OVERRIDDEN",
        resourceType: "Issue",
        resourceId: issue._id,
        summary: `Super Admin overrode ticket ${issue.ticketCode || issue._id}`,
        reason: String(req.body.overrideReason).trim(),
        details: { status: issue.status, priority: issue.priority, assignedTeam: issue.assignedTeam },
      });
      historyNotes.push(`Owner override: ${String(req.body.overrideReason).trim()}`);
    }

    issue.history.push({
      status: issue.status,
      actorName: req.user?.name || "Admin",
      actorRole: req.user?.role || "admin",
      note: historyNotes.join(" · ") || "Ticket details updated",
      timestamp: now,
    });

    await issue.save();

    const populated = await Issue.findById(issue._id)
      .populate("room", "name floor status")
      .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
      .populate("assignedTo", "name email role department availability");

    const io = req.app.get("io");
    await emitRoomScopedEvent(io, populated.room?._id || issue.room, "issue:updated", populated);

    recordActivity(io, {
      type: "issue_updated",
      roomId: populated.room?._id || issue.room,
      severity: populated.severity,
      message: `${populated.room?.name || "Room"}: ${populated.issue} (${historyNotes.join(", ") || "updated"})`,
    });

    return res.json(populated);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update ticket details." });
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
        issue.priority = issue.severity;
        issue.escalated = true;
        issue.escalatedAt = new Date();
        issue.history.push({
          status: issue.status,
          actorName: "Escalation Engine",
          actorRole: "system",
          note: `Auto-escalated to ${issue.severity} after ${limitMinutes} min SLA`,
          timestamp: issue.escalatedAt,
        });
        await issue.save();

        const populated = await Issue.findById(issue._id)
          .populate("room", "name floor status")
          .populate("catalogEntry", "category issue severity responsibleTeam timeLimitMinutes")
          .populate("assignedTo", "name email role department availability");

        const roomLabel = populated.room?.name || "Room";
        const alertMsg = `${roomLabel}: "${populated.issue}" escalated to ${populated.severity}`;

        if (io) {
          io.to("management").emit("issue:escalated", {
            issue: populated,
            message: alertMsg,
          });
          await emitRoomScopedEvent(io, populated.room?._id || issue.room, "issue:updated", populated);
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
