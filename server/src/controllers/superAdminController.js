import bcrypt from "bcrypt";
import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import FloorPlanLayout from "../models/FloorPlanLayout.js";
import HotelSetting from "../models/HotelSetting.js";
import Issue from "../models/Issue.js";
import MealPreorder from "../models/MealPreorder.js";
import RolePermission from "../models/RolePermission.js";
import Room from "../models/Room.js";
import User, { STAFF_DEPARTMENTS, USER_ROLES } from "../models/User.js";
import { issueLocation, issueTiming, issueSLAPolicy } from "../utils/issueOperations.js";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  roleGrants,
  recordAudit,
  refreshOperationsSockets,
} from "../utils/permissions.js";

export async function getOwnerAnalytics(_req, res) {
  try {
    const [rooms, issues, staff, preorders, policy] = await Promise.all([
      Room.find({ archived: { $ne: true }, kind: { $ne: "corridor" } }).lean(),
      Issue.find()
        .populate("room", "name floor status")
        .populate("catalogEntry", "timeLimitMinutes")
        .populate("assignedTo", "name department")
        .lean(),
      User.find({
        active: { $ne: false },
        role: { $in: ["admin", "frontdesk", "housekeeping", "maintenance", "chef"] },
      })
        .select("name role department availability")
        .lean(),
      MealPreorder.find().select("status service date").lean(),
      issueSLAPolicy(),
    ]);

    const totalRooms = rooms.length;
    const occupiedRooms = rooms.filter((r) => r.status === "occupied").length;
    const occupancyRate =
      totalRooms > 0 ? Number(((occupiedRooms / totalRooms) * 100).toFixed(1)) : 0;

    const activeTickets = issues.filter((i) => i.status !== "resolved");
    const resolvedTickets = issues.filter((i) => i.status === "resolved");

    let totalResolutionMs = 0;
    let totalAssignmentMs = 0;
    let assignedWithTime = 0;
    let slaCompliantCount = 0;
    let overdueCount = 0;
    let fastest = null;
    let slowest = null;

    const deptBuckets = new Map();
    const categoryBuckets = new Map();
    const staffBuckets = new Map();
    const roomIssueCounts = new Map();
    const topicCounts = new Map();

    for (const t of issues) {
      const roomName = issueLocation(t).name;
      roomIssueCounts.set(roomName, (roomIssueCounts.get(roomName) || 0) + 1);
      topicCounts.set(t.issue, (topicCounts.get(t.issue) || 0) + 1);

      if (t.assignedAt && (t.startedAt || t.createdAt)) {
        const assignMs = Math.max(
          0,
          new Date(t.assignedAt).getTime() -
            new Date(t.startedAt || t.createdAt).getTime(),
        );
        totalAssignmentMs += assignMs;
        assignedWithTime += 1;
      }

      if (issueTiming(t, policy.defaultMinutes).overdue) {
        overdueCount += 1;
      }

      const dept = t.assignedTeam || "maintenance";
      if (!deptBuckets.has(dept)) {
        deptBuckets.set(dept, { department: dept, total: 0, open: 0, resolved: 0, totalMs: 0 });
      }
      const db = deptBuckets.get(dept);
      db.total += 1;

      const cat = t.category || "Other";
      if (!categoryBuckets.has(cat)) {
        categoryBuckets.set(cat, { category: cat, total: 0, resolved: 0, totalMs: 0 });
      }
      const cb = categoryBuckets.get(cat);
      cb.total += 1;

      if (t.assignedTo) {
        const sid = String(t.assignedTo._id || t.assignedTo);
        const sname = t.assignedTo.name || t.assignedToName || "Staff";
        if (!staffBuckets.has(sid)) {
          staffBuckets.set(sid, { staffId: sid, name: sname, total: 0, resolved: 0, totalMs: 0 });
        }
        staffBuckets.get(sid).total += 1;
      }

      if (t.status === "resolved" && t.resolvedAt) {
        const durMs =
          typeof t.resolutionDurationMs === "number"
            ? t.resolutionDurationMs
            : Math.max(
                0,
                new Date(t.resolvedAt).getTime() -
                  new Date(t.startedAt || t.createdAt).getTime(),
              );
        totalResolutionMs += durMs;
        db.resolved += 1;
        db.totalMs += durMs;
        cb.resolved += 1;
        cb.totalMs += durMs;

        if (t.assignedTo) {
          const sid = String(t.assignedTo._id || t.assignedTo);
          const sb = staffBuckets.get(sid);
          if (sb) {
            sb.resolved += 1;
            sb.totalMs += durMs;
          }
        }

        const limitMs = issueTiming(t, policy.defaultMinutes).slaTargetMinutes * 60000;
        if (durMs <= limitMs) {
          slaCompliantCount += 1;
        }

        const itemSummary = {
          id: String(t._id),
          ticketCode: t.ticketCode || String(t._id).slice(-6),
          room: roomName,
          issue: t.issue,
          durationMs: durMs,
          handledBy: t.assignedTo?.name || t.assignedToName || t.assignedTeam,
        };
        if (!fastest || durMs < fastest.durationMs) fastest = itemSummary;
        if (!slowest || durMs > slowest.durationMs) slowest = itemSummary;
      } else {
        db.open += 1;
      }
    }

    const avgResolutionMinutes =
      resolvedTickets.length > 0
        ? Number((totalResolutionMs / resolvedTickets.length / 60000).toFixed(1))
        : 0;
    const avgAssignmentMinutes =
      assignedWithTime > 0
        ? Number((totalAssignmentMs / assignedWithTime / 60000).toFixed(1))
        : 0;
    const overduePercentage =
      issues.length > 0 ? Number(((overdueCount / issues.length) * 100).toFixed(1)) : 0;
    const slaComplianceRate =
      resolvedTickets.length > 0
        ? Number(((slaCompliantCount / resolvedTickets.length) * 100).toFixed(1))
        : 100;

    const departmentPerformance = Array.from(deptBuckets.values()).map((d) => ({
      ...d,
      avgMinutes: d.resolved > 0 ? Number((d.totalMs / d.resolved / 60000).toFixed(1)) : 0,
    }));

    const categoryPerformance = Array.from(categoryBuckets.values()).map((c) => ({
      ...c,
      avgMinutes: c.resolved > 0 ? Number((c.totalMs / c.resolved / 60000).toFixed(1)) : 0,
    }));

    const staffEfficiency = Array.from(staffBuckets.values()).map((s) => ({
      ...s,
      avgMinutes: s.resolved > 0 ? Number((s.totalMs / s.resolved / 60000).toFixed(1)) : 0,
    }));

    const recurringRooms = Array.from(roomIssueCounts.entries())
      .map(([room, count]) => ({ room, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topIssues = Array.from(topicCounts.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const diningStats = {
      total: preorders.length,
      pending: preorders.filter((p) => ["pending", "suggested"].includes(p.status)).length,
      preparingOrReady: preorders.filter((p) => ["confirmed", "preparing", "ready"].includes(p.status)).length,
      served: preorders.filter((p) => p.status === "served").length,
      declined: preorders.filter((p) => p.status === "declined").length,
    };

    return res.json({
      totalRooms,
      occupiedRooms,
      occupancyRate,
      totalTickets: issues.length,
      activeTickets: activeTickets.length,
      resolvedTickets: resolvedTickets.length,
      avgResolutionMinutes,
      avgAssignmentMinutes,
      overdueCount,
      overduePercentage,
      slaComplianceRate,
      fastestResolution: fastest,
      slowestResolution: slowest,
      departmentPerformance,
      categoryPerformance,
      staffEfficiency,
      recurringRooms,
      topIssues,
      diningStats,
      totalStaff: staff.length,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load analytics." });
  }
}

export async function listAdminAccounts(_req, res) {
  try {
    const users = await User.find({
      role: { $in: ["super_admin", "admin", "chef", "frontdesk", "housekeeping", "maintenance"] },
    })
      .select("name email role department availability active createdAt")
      .sort({ role: 1, name: 1 })
      .lean();
    return res.json(users);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list accounts." });
  }
}

export async function createAdminOrStaffAccount(req, res) {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const role = typeof req.body?.role === "string" ? req.body.role.trim() : "admin";
  const department =
    typeof req.body?.department === "string" && STAFF_DEPARTMENTS.includes(req.body.department.trim())
      ? req.body.department.trim()
      : "management";

  if (!name || !email || password.length < 6) {
    return res.status(400).json({ error: "Name, valid email, and password (6+ chars) are required." });
  }
  if (!USER_ROLES.includes(role) || role === "guest") {
    return res.status(400).json({ error: "Invalid account role." });
  }

  try {
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      name,
      email,
      passwordHash,
      role,
      department,
      availability: "available",
      active: true,
    });

    await recordAudit({
      req,
      actionType: "USER_CREATED",
      resourceType: "User",
      resourceId: created._id,
      summary: `Created ${role} account for ${created.name} (${created.email})`,
    });

    return res.status(201).json({
      _id: created._id,
      name: created.name,
      email: created.email,
      role: created.role,
      department: created.department,
      availability: created.availability,
      active: created.active,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to create account." });
  }
}

export async function updateAdminOrStaffAccount(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid user id." });
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (String(target._id) === String(req.user.id) && req.body?.active === false) {
      return res.status(400).json({ error: "You cannot deactivate your own Super Admin account." });
    }

    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      target.name = req.body.name.trim();
    }
    if (typeof req.body?.role === "string" && USER_ROLES.includes(req.body.role.trim())) {
      target.role = req.body.role.trim();
    }
    if (
      typeof req.body?.department === "string" &&
      STAFF_DEPARTMENTS.includes(req.body.department.trim())
    ) {
      target.department = req.body.department.trim();
    }
    if (typeof req.body?.active === "boolean") {
      target.active = req.body.active;
    }

    const accessChanged = ["role", "active", "department"].some((field) => target.isModified(field));
    await target.save();
    if (accessChanged) refreshOperationsSockets(req.app.get("io"), "ops-user:" + target.id);
    req.app.get("io")?.to("ticket-managers").emit("staff:changed");
    await recordAudit({
      req,
      actionType: "USER_UPDATED",
      resourceType: "User",
      resourceId: target._id,
      summary: `Updated account ${target.email} (role: ${target.role}, active: ${target.active})`,
    });

    return res.json({
      _id: target._id,
      name: target.name,
      email: target.email,
      role: target.role,
      department: target.department,
      availability: target.availability,
      active: target.active,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update account." });
  }
}

export async function listRolePermissions(_req, res) {
  try {
    const existing = await RolePermission.find().lean();
    const byRole = new Map(existing.map((entry) => [entry.role, entry]));
    const roles = Object.entries(DEFAULT_ROLE_PERMISSIONS).map(([role, defaults]) =>
      ({ role, ...defaults, ...byRole.get(role), permissions: roleGrants(role, byRole.get(role)) }));
    return res.json({ allPermissions: ALL_PERMISSIONS, roles });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load role permissions." });
  }
}

export async function updateRolePermissions(req, res) {
  const { role } = req.params;
  if (!Object.hasOwn(DEFAULT_ROLE_PERMISSIONS, role)) return res.status(404).json({ error: "Role not found." });
  if (role === "super_admin" || role === "guest_stay") {
    return res.status(403).json({
      error: `Role "${role}" security policy is locked and cannot be downgraded or altered.`,
    });
  }

  const incoming = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
  const filtered = incoming.filter(
    (p) => ALL_PERMISSIONS.includes(p) && !p.startsWith("owner."),
  );

  try {
    const updated = await RolePermission.findOneAndUpdate(
      { role },
      {
        $set: { permissions: filtered, updatedByName: req.user?.name || "Super Admin" },
        $setOnInsert: { label: DEFAULT_ROLE_PERMISSIONS[role].label },
      },
      { new: true, upsert: true, runValidators: true },
    );

    refreshOperationsSockets(req.app.get("io"), "ops-role:" + role);
    await recordAudit({
      req,
      actionType: "ROLE_PERMISSION_UPDATED",
      resourceType: "RolePermission",
      resourceId: role,
      summary: `Updated ${role} permissions (${filtered.length} grants)`,
      details: { permissions: filtered },
    });

    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update permissions." });
  }
}

export async function listAuditLogs(req, res) {
  try {
    const filter = {};
    if (req.query.actionType && req.query.actionType !== "all") {
      filter.actionType = String(req.query.actionType).trim();
    }
    if (req.query.actorRole && req.query.actorRole !== "all") {
      filter.actorRole = String(req.query.actorRole).trim();
    }
    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    return res.json(logs);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load audit logs." });
  }
}

export async function getHotelSettings(_req, res) {
  try {
    let settings = await HotelSetting.findOne({ key: "default" }).lean();
    if (!settings) {
      settings = await HotelSetting.create({ key: "default" });
    }
    return res.json(settings);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load settings." });
  }
}

export async function updateHotelSettings(req, res) {
  try {
    const update = {
      updatedByName: req.user?.name || "Super Admin",
    };
    if (typeof req.body?.hotelName === "string" && req.body.hotelName.trim()) {
      update.hotelName = req.body.hotelName.trim();
    }
    if (typeof req.body?.escalationEnabled === "boolean") {
      update.escalationEnabled = req.body.escalationEnabled;
    }
    if (Number.isFinite(Number(req.body?.defaultSlaMinutes))) {
      update.defaultSlaMinutes = Math.max(5, Number(req.body.defaultSlaMinutes));
    }
    if (req.body?.timezoneOffsetMinutes !== undefined) {
      const offset = req.body.timezoneOffsetMinutes;
      if (!Number.isInteger(offset) || offset < -720 || offset > 840) {
        return res.status(400).json({ error: "Timezone offset must be an integer between -720 and 840 minutes." });
      }
      update.timezoneOffsetMinutes = offset;
    }
    if (typeof req.body?.allowGuestCustomDining === "boolean") {
      update.allowGuestCustomDining = req.body.allowGuestCustomDining;
    }

    const settings = await HotelSetting.findOneAndUpdate(
      { key: "default" },
      update,
      { new: true, upsert: true },
    );

    await recordAudit({
      req,
      actionType: "SETTINGS_UPDATED",
      resourceType: "HotelSetting",
      resourceId: "default",
      summary: `Updated global hotel settings (${settings.hotelName})`,
      details: update,
    });

    return res.json(settings);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update settings." });
  }
}

export async function listFloors(_req, res) {
  try {
    const [layouts, rooms] = await Promise.all([
      FloorPlanLayout.find().sort({ floorNumber: 1 }).lean(),
      Room.find({ archived: { $ne: true } }).select("floor kind status").lean(),
    ]);

    const floorMap = new Map();
    for (const l of layouts) {
      floorMap.set(l.floorNumber, {
        ...l,
        roomCount: 0,
        corridorCount: 0,
      });
    }
    for (const r of rooms) {
      const f = Number(r.floor || 1);
      if (!floorMap.has(f)) {
        floorMap.set(f, {
          floorNumber: f,
          label: `Floor ${f}`,
          published: true,
          sourceType: "manual",
          roomCount: 0,
          corridorCount: 0,
        });
      }
      const entry = floorMap.get(f);
      if (r.kind === "corridor") entry.corridorCount += 1;
      else entry.roomCount += 1;
    }

    return res.json(
      Array.from(floorMap.values()).sort((a, b) => a.floorNumber - b.floorNumber),
    );
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list floors." });
  }
}

export async function upsertFloor(req, res) {
  const floorNumber = Number(req.body?.floorNumber);
  const label =
    typeof req.body?.label === "string" && req.body.label.trim()
      ? req.body.label.trim()
      : `Floor ${floorNumber}`;
  if (!Number.isFinite(floorNumber)) {
    return res.status(400).json({ error: "Valid floorNumber is required." });
  }

  try {
    const floor = await FloorPlanLayout.findOneAndUpdate(
      { floorNumber },
      {
        floorNumber,
        label,
        published: req.body?.published !== false,
        publishedBy: req.user?.name || "Super Admin",
        notes: typeof req.body?.notes === "string" ? req.body.notes.trim() : "",
      },
      { new: true, upsert: true },
    );
    await recordAudit({
      req,
      actionType: "FLOOR_SAVED",
      resourceType: "FloorPlanLayout",
      resourceId: String(floorNumber),
      summary: `Configured Floor ${floorNumber} (${label})`,
    });
    return res.json(floor);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to save floor." });
  }
}

export async function deleteFloor(req, res) {
  const floorNumber = Number(req.params.floorNumber);
  if (!Number.isFinite(floorNumber)) {
    return res.status(400).json({ error: "Invalid floorNumber." });
  }
  try {
    const activeRooms = await Room.countDocuments({
      floor: floorNumber,
      archived: { $ne: true },
    });
    if (activeRooms > 0) {
      return res.status(409).json({
        error: `Cannot delete Floor ${floorNumber} while ${activeRooms} active room(s) exist on it.`,
      });
    }
    await FloorPlanLayout.deleteOne({ floorNumber });
    await recordAudit({
      req,
      actionType: "FLOOR_DELETED",
      resourceType: "FloorPlanLayout",
      resourceId: String(floorNumber),
      summary: `Removed Floor ${floorNumber}`,
    });
    return res.json({ deleted: true, floorNumber });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to delete floor." });
  }
}
