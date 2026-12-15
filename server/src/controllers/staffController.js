import mongoose from "mongoose";
import { recordAudit, refreshOperationsSockets } from "../utils/permissions.js";
import { recordActivity } from "../utils/activityFeed.js";
import Issue from "../models/Issue.js";
import { availableForAssignment, issueWorkers } from "../utils/issueOperations.js";
import User, { STAFF_AVAILABILITY, STAFF_DEPARTMENTS } from "../models/User.js";

// A dispatch roster contains no contact information or staff-management fields.
export async function listAssignees(req, res) {
  try {
    const [staff, workload] = await Promise.all([
      User.find({ role: { $in: issueWorkers }, active: { $ne: false } })
        .select("name role department availability").sort({ name: 1 }).lean(),
      Issue.aggregate([
        { $match: { status: { $ne: "resolved" }, assignedTo: { $ne: null } } },
        { $group: { _id: "$assignedTo", count: { $sum: 1 } } },
      ]),
    ]);
    const counts = new Map(workload.map(row => [String(row._id), row.count]));
    return res.json(staff.filter(availableForAssignment).map(member => ({
      ...member, activeAssignments: counts.get(String(member._id)) || 0,
    })));
  } catch {
    return res.status(500).json({ error: "Could not load available staff." });
  }
}

export async function listStaff(req, res) {
  try {
    const allowedRoles =
      req.user?.role === "super_admin"
        ? ["admin", "chef", "frontdesk", "housekeeping", "maintenance"]
        : ["chef", "frontdesk", "housekeeping", "maintenance"];

    const filter = { role: { $in: allowedRoles } };
    if (req.query.department && req.query.department !== "all") {
      filter.department = String(req.query.department).trim();
    }

    const [staff, issues] = await Promise.all([
      User.find(filter)
        .select("name email role department availability active createdAt __v")
        .sort({ department: 1, name: 1 })
        .lean(),
      Issue.find().select("assignedTo status resolutionDurationMs").lean(),
    ]);

    const activeByStaff = new Map();
    const resolvedByStaff = new Map();
    for (const item of issues) {
      if (!item.assignedTo) continue;
      const key = String(item.assignedTo);
      if (item.status === "resolved") {
        resolvedByStaff.set(key, (resolvedByStaff.get(key) || 0) + 1);
      } else {
        activeByStaff.set(key, (activeByStaff.get(key) || 0) + 1);
      }
    }

    const enriched = staff.map((member) => {
      const id = String(member._id);
      return {
        ...member,
        activeAssignments: activeByStaff.get(id) || 0,
        resolvedTickets: resolvedByStaff.get(id) || 0,
      };
    });

    return res.json(enriched);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list staff." });
  }
}

export async function updateStaffAvailability(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid staff user id." });
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      return res.status(404).json({ error: "Staff member not found." });
    }
    if (!["admin", "chef", "frontdesk", "housekeeping", "maintenance"].includes(target.role)) {
      return res.status(403).json({ error: "Only operational staff accounts can be modified here." });
    }
    if (target.role === "admin" && req.user?.role !== "super_admin") {
      return res.status(403).json({ error: "Only Super Admin can modify Admin accounts." });
    }

    const { availability, department, version } = req.body || {};
    if ((availability !== undefined && !STAFF_AVAILABILITY.includes(availability)) ||
      (department !== undefined && !STAFF_DEPARTMENTS.includes(department))) {
      return res.status(400).json({ error: "Choose a valid availability and department." });
    }
    if (version !== undefined && version !== target.__v) {
      return res.status(409).json({ error: "Staff details have changed. Reload and try again." });
    }
    if (availability !== undefined) target.availability = availability;
    const changedDepartment = department !== undefined && department !== target.department;
    if (changedDepartment) target.department = department;

    if (target.isModified()) {
      await target.save();
      const io = req.app.get("io");
      if (changedDepartment) refreshOperationsSockets(io, "ops-user:" + target.id);
      io?.to("ticket-managers").to("ticket-dispatch").emit("staff:changed");
      await Promise.all([
        recordAudit({ req, actionType: "STAFF_AVAILABILITY_UPDATED", resourceType: "User", resourceId: target.id,
          summary: "Staff availability or department updated", details: { availability: target.availability, department: target.department } }),
        recordActivity(io, { type: "staff_updated", message: "Staff availability or department updated" }),
      ]);
    }
    return res.json({
      _id: target._id,
      __v: target.__v,
      name: target.name,
      email: target.email,
      role: target.role,
      department: target.department,
      availability: target.availability,
      active: target.active,
    });
  } catch (error) {
    if (error.name === "VersionError") return res.status(409).json({ error: "Staff details have changed. Reload and try again." });
    return res.status(500).json({ error: "Failed to update staff." });
  }
}
