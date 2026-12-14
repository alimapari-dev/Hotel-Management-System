import mongoose from "mongoose";
import Issue from "../models/Issue.js";
import User, { STAFF_AVAILABILITY, STAFF_DEPARTMENTS } from "../models/User.js";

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
        .select("name email role department availability active createdAt")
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
    if (target.role === "super_admin") {
      return res.status(403).json({ error: "Cannot modify Super Admin account." });
    }
    if (target.role === "admin" && req.user?.role !== "super_admin") {
      return res.status(403).json({ error: "Only Super Admin can modify Admin accounts." });
    }

    if (
      typeof req.body?.availability === "string" &&
      STAFF_AVAILABILITY.includes(req.body.availability.trim())
    ) {
      target.availability = req.body.availability.trim();
    }
    if (
      typeof req.body?.department === "string" &&
      STAFF_DEPARTMENTS.includes(req.body.department.trim())
    ) {
      target.department = req.body.department.trim();
    }

    await target.save();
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
    return res.status(500).json({ error: error.message || "Failed to update staff." });
  }
}
