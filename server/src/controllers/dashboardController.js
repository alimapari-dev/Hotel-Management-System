import Issue from "../models/Issue.js";
import IssueCatalog from "../models/IssueCatalog.js";
import MealPreorder from "../models/MealPreorder.js";
import Room, { ROOM_STATUSES } from "../models/Room.js";
import User from "../models/User.js";
import { getRecentActivities, recordActivity } from "../utils/activityFeed.js";
import { getHotelDiningContext } from "../utils/hotelTime.js";
import { diningTiming, orderReference } from "../utils/diningOperations.js";
import { issueLocation, issueSLAPolicy, issueTiming, managesIssues } from "../utils/issueOperations.js";

const simulationEnabled = () => process.env.NODE_ENV !== "production" && process.env.ENABLE_OPERATIONS_SIMULATION === "true";
let simulationTimer = null;

async function runSimulationStep(io) {
  try {
    const rooms = await Room.find({ archived: { $ne: true }, kind: "room" });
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
            io.to("ticket-managers").emit("issue:created", populated);
            io.to("operations-map").emit("issue:map_changed");
          }
          recordActivity(io, {
            type: "simulation",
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
      io.to("management").emit("room:status_changed", {
        roomId: String(randomRoom._id),
        status: randomRoom.status,
        roomName: randomRoom.name,
      });
    }
    recordActivity(io, {
      type: "simulation",
      roomId: randomRoom._id,
      message: `${randomRoom.name}: status changed to ${nextStatus.replaceAll("_", " ")}`,
    });
  } catch (error) {
    console.error("Simulation tick failed:", error.message);
  }
}

export async function getDashboardSummary(req, res) {
  try {
    const now = Date.now();
    const [{ hotelNow }, policy] = await Promise.all([getHotelDiningContext(), issueSLAPolicy()]);
    const [rooms, openIssues, resolved, staffUsers, orders, activities] = await Promise.all([
      Room.find({ archived: { $ne: true }, kind: { $ne: "corridor" } }).select("status").lean(),
      Issue.find({ status: { $ne: "resolved" }, reportedBy: { $ne: "Simulation" } })
        .select("room location catalogEntry status category issue severity priority ticketCode startedAt createdAt slaTargetMinutes assignedTo assignedToName assignedTeam")
        .populate("room", "name floor").populate("catalogEntry", "timeLimitMinutes").lean(),
      Issue.aggregate([
        { $match: { status: "resolved", resolvedAt: { $type: "date" }, reportedBy: { $ne: "Simulation" } } },
        { $group: { _id: null, count: { $sum: 1 }, averageMs: { $avg: {
          $ifNull: ["$resolutionDurationMs", { $subtract: ["$resolvedAt", { $ifNull: ["$startedAt", "$createdAt"] }] }],
        } } } },
      ]),
      User.find({ active: { $ne: false }, role: { $in: ["frontdesk", "housekeeping", "maintenance", "chef", "admin"] } })
        .select("name department availability role").lean(),
      MealPreorder.find({ date: hotelNow.date }).select("date roomName service requestedTime confirmedTime suggestedTime servedAt dishName status requestedAt").lean(),
      getRecentActivities(),
    ]);

    const roomCountsByStatus = Object.fromEntries(ROOM_STATUSES.map((status) => [status, 0]));
    for (const room of rooms) {
      if (roomCountsByStatus[room.status] !== undefined) roomCountsByStatus[room.status] += 1;
    }
    const countBy = (items, keyOf) => {
      const counts = new Map();
      for (const item of items) {
        const key = keyOf(item);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return Array.from(counts, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    };

    const times = openIssues.map((issue) => ({ issue, timing: issueTiming(issue, policy.defaultMinutes, now) }));
    const openIssuesBySeverity = { low: 0, medium: 0, high: 0, critical: 0 };
    const activeRooms = new Set();
    const workload = new Map();
    const locations = new Map();
    let unassignedTickets = 0;
    let overdueTickets = 0;
    for (const { issue, timing } of times) {
      openIssuesBySeverity[issue.priority || issue.severity || "medium"] += 1;
      if (issue.room) activeRooms.add(String(issue.room._id));
      if (timing.overdue) overdueTickets += 1;
      if (!issue.assignedTo) unassignedTickets += 1;
      else {
        const id = String(issue.assignedTo);
        const load = workload.get(id) || { active: 0, overdue: 0 };
        load.active += 1;
        if (timing.overdue) load.overdue += 1;
        workload.set(id, load);
      }
      const place = issueLocation(issue);
      const key = place.kind === "facility" ? place.floor + ":" + place.facilityId : String(issue.room?._id || place.name);
      const location = locations.get(key) || { key, ...place, count: 0 };
      location.count += 1;
      locations.set(key, location);
    }

    const staffWorkload = staffUsers.map((user) => ({
      id: user._id, name: user.name, role: user.role, team: user.department,
      availability: user.availability || "available",
      active: workload.get(String(user._id))?.active || 0,
      overdue: workload.get(String(user._id))?.overdue || 0,
    })).sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));

    const priority = ["critical", "high", "medium", "low"];
    const ticketQueue = times.sort((a, b) => Number(b.timing.overdue) - Number(a.timing.overdue) ||
      priority.indexOf(a.issue.priority || a.issue.severity) - priority.indexOf(b.issue.priority || b.issue.severity) ||
      a.timing.slaDueAt - b.timing.slaDueAt).slice(0, 20).map(({ issue, timing }) => ({
        id: issue._id, reference: issue.ticketCode, title: managesIssues(req.user) ? issue.issue : issue.category,
        priority: issue.priority || issue.severity, team: issue.assignedTeam, assignee: issue.assignedToName,
        category: issue.category, status: issue.status, location: issueLocation(issue), ...timing,
      }));

    const orderQueue = orders.map((order) => ({
      id: order._id, reference: orderReference(order), roomName: order.roomName, dish: order.dishName, service: order.service,
      status: order.status, requestedTime: order.requestedTime, confirmedTime: order.confirmedTime,
      suggestedTime: order.suggestedTime, ...diningTiming(order, hotelNow.timezoneOffsetMinutes, now),
    }));
    const resolvedCount = resolved[0]?.count ?? 0;

    return res.json({
      serverNow: new Date(now), hotelDate: hotelNow.date,
      totalRooms: rooms.length, occupiedRooms: roomCountsByStatus.occupied, availableRooms: roomCountsByStatus.ready,
      roomsRequiringAttention: rooms.filter((room) => activeRooms.has(String(room._id)) ||
        ["cleaning_requested", "maintenance"].includes(room.status)).length,
      roomCountsByStatus, openIssuesBySeverity, totalOpenIssues: openIssues.length, overdueTickets, unassignedTickets,
      openIssuesByCategory: countBy(openIssues, (issue) => issue.category),
      openIssuesByTeam: countBy(openIssues, (issue) => issue.assignedTeam),
      openIssuesByLocation: Array.from(locations.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      ticketQueue, resolvedCount,
      availableStaff: staffWorkload.filter((user) => user.availability === "available").length,
      totalStaff: staffWorkload.length, staffWorkload,
      averageResolutionMinutes: resolvedCount ? Number((resolved[0].averageMs / 60000).toFixed(1)) : null,
      pendingFoodOrders: orderQueue.filter((order) => ["pending", "suggested"].includes(order.status)).length,
      kitchen: {
        statuses: countBy(orderQueue, (order) => order.status),
        delayed: orderQueue.filter((order) => order.delayMs > 0 && !["served", "declined"].includes(order.status)).length,
        orders: managesIssues(req.user) && req.operationsPermissions.has("ops.dining.manage")
          ? orderQueue.sort((a, b) => Number(["served", "declined"].includes(a.status)) -
            Number(["served", "declined"].includes(b.status)) || (a.dueAt || 0) - (b.dueAt || 0)).slice(0, 12)
          : [],
      },
      simulationEnabled: simulationEnabled(), simulationRunning: Boolean(simulationTimer), activities,
    });
  } catch (error) {
    return res.status(500).json({ error: "Failed to load operations dashboard." });
  }
}

export function getSimulationStatus(_req, res) {
  return res.json({ running: Boolean(simulationTimer) });
}

export function startSimulation(req, res) {
  if (!simulationEnabled()) return res.status(403).json({ error: "Simulation is disabled." });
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
