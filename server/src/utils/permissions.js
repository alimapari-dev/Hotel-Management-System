import AuditLog from "../models/AuditLog.js";
import RolePermission from "../models/RolePermission.js";

export const ALL_PERMISSIONS = [
  "guest.own_stay.read",
  "guest.issue.create",
  "guest.issue.read_own",
  "guest.dining.read",
  "guest.dining.order",
  "ops.dashboard.read",
  "ops.map.read",
  "ops.tickets.read",
  "ops.tickets.assign",
  "ops.tickets.update",
  "ops.staff.read",
  "ops.staff.manage",
  "ops.guests.checkin_out",
  "ops.rooms.status",
  "ops.rooms.amenity_status",
  "ops.dining.manage",
  "ops.catalog.manage",
  "owner.structure.build",
  "owner.floorplan.ai_import",
  "owner.floors.manage",
  "owner.rooms.configure",
  "owner.analytics.read",
  "owner.admins.manage",
  "owner.permissions.manage",
  "owner.audit_logs.read",
  "owner.settings.manage",
  "owner.tickets.override",
];

export const DEFAULT_ROLE_PERMISSIONS = {
  super_admin: {
    label: "Super Admin (Hotel Owner)",
    locked: true,
    permissions: [...ALL_PERMISSIONS],
  },
  admin: {
    label: "Admin (Hotel Manager)",
    locked: false,
    permissions: [
      "ops.dashboard.read",
      "ops.map.read",
      "ops.tickets.read",
      "ops.tickets.assign",
      "ops.tickets.update",
      "ops.staff.read",
      "ops.staff.manage",
      "ops.guests.checkin_out",
      "ops.rooms.status",
      "ops.rooms.amenity_status",
      "ops.dining.manage",
      "ops.catalog.manage",
    ],
  },
  frontdesk: {
    label: "Front Desk Staff",
    locked: false,
    permissions: [
      "ops.dashboard.read",
      "ops.map.read",
      "ops.tickets.read",
      "ops.tickets.update",
      "ops.guests.checkin_out",
      "ops.rooms.status",
    ],
  },
  housekeeping: {
    label: "Housekeeping Staff",
    locked: false,
    permissions: [
      "ops.map.read",
      "ops.tickets.read",
      "ops.tickets.update",
      "ops.rooms.status",
      "ops.rooms.amenity_status",
    ],
  },
  maintenance: {
    label: "Maintenance Staff",
    locked: false,
    permissions: [
      "ops.map.read",
      "ops.tickets.read",
      "ops.tickets.update",
      "ops.rooms.status",
      "ops.rooms.amenity_status",
    ],
  },
  chef: {
    label: "Kitchen / Chef",
    locked: false,
    permissions: ["ops.dining.manage"],
  },
  guest_stay: {
    label: "Checked-In Guest",
    locked: true,
    permissions: [
      "guest.own_stay.read",
      "guest.issue.create",
      "guest.issue.read_own",
      "guest.dining.read",
      "guest.dining.order",
    ],
  },
  guest: {
    label: "Guest Account (Unallotted)",
    locked: true,
    permissions: ["guest.dining.read"],
  },
};

export function isSuperAdmin(user) {
  return user?.role === "super_admin";
}

export function isManagementRole(user) {
  return ["super_admin", "admin", "frontdesk", "housekeeping", "maintenance", "chef"].includes(
    user?.role,
  );
}

export async function operationsPermissions(user) {
  if (user.role === "super_admin") return new Set(ALL_PERMISSIONS);
  const configured = await RolePermission.findOne({ role: user.role }).select("permissions").lean();
  return new Set(configured?.permissions ?? DEFAULT_ROLE_PERMISSIONS[user.role]?.permissions ?? []);
}

export function requireOperationsPermission(permission) {
  return async (req, res, next) => {
    try {
      req.operationsPermissions ??= await operationsPermissions(req.user);
      if (!req.operationsPermissions.has(permission)) return res.status(403).json({ error: "You do not have permission for this operation." });
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function refreshOperationsSockets(io, room) {
  if (!io) return;
  io.to(room).emit("ops:authorization_changed");
  io.in(room).disconnectSockets(true);
}

export async function recordAudit({
  req,
  actor,
  actionType,
  resourceType,
  resourceId = "",
  summary,
  reason = "",
  details = {},
}) {
  const actorUser = actor || req?.user;
  if (!actorUser) return null;
  try {
    return await AuditLog.create({
      actor: actorUser.id && /^[a-f\d]{24}$/i.test(String(actorUser.id)) ? actorUser.id : null,
      actorName: actorUser.name || actorUser.email || "System",
      actorRole: actorUser.role || "system",
      actionType,
      resourceType,
      resourceId: resourceId ? String(resourceId) : "",
      summary,
      reason,
      details,
    });
  } catch (err) {
    console.error("Failed to record audit log:", err?.message || err);
    return null;
  }
}
