import Issue from "../models/Issue.js";
import IssueCatalog from "../models/IssueCatalog.js";
import MealPreorder from "../models/MealPreorder.js";
import Room, { ROOM_STATUSES } from "../models/Room.js";
import User from "../models/User.js";
import { getRecentActivities, recordActivity } from "../utils/activityFeed.js";
import { emitRoomScopedEvent } from "../utils/socketEmitter.js";

let simulationTimer = null;

async function runSimulationStep(io) {
  try {
    const rooms = await Room.find();
    if (rooms.length === 0) return;

    const randomRoom = rooms[Math.floor(Math.random() * rooms.length)];
    const fireIssue = Math.random() < 0.55;

    if (fireIssue && randomRoom.status !== "maintenance") {
      const catalogItems = await IssueCatalog.find({ active: true });
      if (catalogItems.length > 0) {
        const picked =
          catalogItems[Math.floor(Math.random() * catalogItems.length)];

        const existing = await Issue.findOne({
          room: randomRoom._id,
          catalogEntry: picked._id,
          amenity: "",
          status: { $ne: "resolved" },
        });

        if (!existing) {
          const created = await Issue.create({
            room: randomRoom._id,
            amenity: "",
            catalogEntry: picked._id,
            category: picked.category,
            issue: picked.issue,
            severity: picked.severity,
            status: "open",
            reportedBy: "Simulation",
            assignedTeam: picked.responsibleTeam,
            note: "Simulated demo event",
          });

          const populated = await Issue.findById(created._id)
            .populate("room", "name floor status")
            .populate(
              "catalogEntry",
              "category issue severity responsibleTeam timeLimitMinutes",
            );

          if (io) {
            await emitRoomScopedEvent(io, randomRoom._id, "issue:created", populated);
          }
          recordActivity(io, {
            type: "issue_created",
            roomId: randomRoom._id,
            severity: populated.severity,
            message: `${randomRoom.name}: ${picked.issue} reported`,
          });
          return;
        }
      }
    }

    const candidates = ROOM_STATUSES.filter((status) => {
      if (status === randomRoom.status) return false;
      if (
        randomRoom.status === "do_not_disturb" &&
        status === "cleaning_requested"
      ) {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) return;
    const nextStatus =
      candidates[Math.floor(Math.random() * candidates.length)];

    randomRoom.status = nextStatus;
    await randomRoom.save();

    if (io) {
      await emitRoomScopedEvent(io, randomRoom._id, "room:status_changed", {
        roomId: String(randomRoom._id),
        status: randomRoom.status,
        roomName: randomRoom.name,
      });
    }
    recordActivity(io, {
      type: "room_status",
      roomId: randomRoom._id,
      message: `${randomRoom.name}: status changed to ${nextStatus.replaceAll("_", " ")}`,
    });
  } catch (error) {
    console.error("Simulation tick failed:", error.message);
  }
}

export async function getDashboardSummary(_req, res) {
  try {
    const [rooms, issues, staffUsers, pendingFoodOrders] = await Promise.all([
      Room.find({ archived: { $ne: true }, kind: { $ne: "corridor" } }).lean(),
      Issue.find().lean(),
      User.find({
        active: { $ne: false },
        role: { $in: ["frontdesk", "housekeeping", "maintenance", "chef", "admin"] },
      })
        .select("availability role")
        .lean(),
      MealPreorder.countDocuments({ status: { $in: ["pending", "suggested"] } }),
    ]);

    const roomCountsByStatus = Object.fromEntries(
      ROOM_STATUSES.map((status) => [status, 0]),
    );
    for (const room of rooms) {
      const key = room.status || "ready";
      if (roomCountsByStatus[key] !== undefined) {
        roomCountsByStatus[key] += 1;
      }
    }

    const openIssuesBySeverity = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    const roomsWithOpenIssues = new Set();
    let resolvedCount = 0;
    let totalResolutionMs = 0;
    let unassignedTickets = 0;
    let overdueTickets = 0;

    for (const issue of issues) {
      if (issue.status !== "resolved") {
        roomsWithOpenIssues.add(String(issue.room));
        const sev = issue.severity || "medium";
        if (openIssuesBySeverity[sev] !== undefined) {
          openIssuesBySeverity[sev] += 1;
        }
        if (!issue.assignedTo) {
          unassignedTickets += 1;
        }
        if (issue.escalated) {
          overdueTickets += 1;
        }
      } else if (issue.resolvedAt && (issue.startedAt || issue.createdAt)) {
        resolvedCount += 1;
        totalResolutionMs += Math.max(
          0,
          new Date(issue.resolvedAt).getTime() -
            new Date(issue.startedAt || issue.createdAt).getTime(),
        );
      }
    }

    const roomsRequiringAttention = rooms.filter(
      (r) =>
        roomsWithOpenIssues.has(String(r._id)) ||
        ["cleaning_requested", "maintenance"].includes(r.status),
    ).length;

    const availableStaff = staffUsers.filter(
      (u) => (u.availability || "available") === "available",
    ).length;

    const averageResolutionMinutes =
      resolvedCount > 0
        ? Number((totalResolutionMs / resolvedCount / 60000).toFixed(1))
        : null;

    return res.json({
      totalRooms: rooms.length,
      occupiedRooms: roomCountsByStatus.occupied || 0,
      availableRooms: roomCountsByStatus.ready || 0,
      roomsRequiringAttention,
      roomCountsByStatus,
      openIssuesBySeverity,
      totalOpenIssues: Object.values(openIssuesBySeverity).reduce(
        (sum, n) => sum + n,
        0,
      ),
      unassignedTickets,
      overdueTickets,
      resolvedCount,
      availableStaff,
      totalStaff: staffUsers.length,
      pendingFoodOrders,
      averageResolutionMinutes,
      simulationRunning: Boolean(simulationTimer),
      activities: getRecentActivities(),
    });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Failed to load dashboard." });
  }
}

export function getSimulationStatus(_req, res) {
  return res.json({ running: Boolean(simulationTimer) });
}

export function startSimulation(req, res) {
  const io = req.app.get("io");
  if (!simulationTimer) {
    simulationTimer = setInterval(() => {
      runSimulationStep(io);
    }, 3500);
    runSimulationStep(io);
    recordActivity(io, {
      type: "simulation",
      message: "Simulation mode started",
    });
  }
  return res.json({ running: true });
}

export function stopSimulation(req, res) {
  const io = req.app.get("io");
  if (simulationTimer) {
    clearInterval(simulationTimer);
    simulationTimer = null;
    recordActivity(io, {
      type: "simulation",
      message: "Simulation mode stopped",
    });
  }
  return res.json({ running: false });
}
