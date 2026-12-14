import jwt from "jsonwebtoken";
import Stay from "../models/Stay.js";
import User from "../models/User.js";
import { demoGuestEnabled } from "../utils/guestIdentity.js";

export function getJwtSecret() {
  if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET?.trim()) {
    throw new Error("Set JWT_SECRET in production.");
  }
  return process.env.JWT_SECRET || "hotel_3d_operations_dev_jwt_secret";
}

export async function resolveUserFromToken(token) {
  const payload = jwt.verify(token, getJwtSecret());

  if (payload.role === "guest_stay") {
    const activeStay = await Stay.findOne({
      _id: payload.stayId,
      active: true,
    }).lean();
    if (!activeStay || (activeStay.demoGuest && !demoGuestEnabled())) {
      return { expiredStay: true, user: null };
    }
    return {
      expiredStay: false,
      user: {
        id: payload.sub,
        stayId: String(activeStay._id),
        roomId: String(activeStay.room),
        name: activeStay.guestName,
        role: "guest_stay",
      },
    };
  }

  if (payload.sub && /^[a-f\d]{24}$/i.test(String(payload.sub))) {
    const dbUser = await User.findById(payload.sub)
      .select("name email role department availability active")
      .lean();
    if (!dbUser || dbUser.active === false) {
      return { expiredStay: true, user: null };
    }
    return {
      expiredStay: false,
      user: {
        id: String(dbUser._id),
        name: dbUser.name,
        email: dbUser.email,
        role: dbUser.role,
        department: dbUser.department || "management",
        availability: dbUser.availability || "available",
      },
    };
  }

  return { expiredStay: true, user: null };
}

export async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return next();
  }

  const token = header.slice(7).trim();
  if (!token) {
    return next();
  }

  try {
    const { user } = await resolveUserFromToken(token);
    if (user) {
      req.user = user;
    }
  } catch {
    // Ignore invalid tokens for optional auth routes.
  }
  return next();
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }

  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }

  try {
    const { expiredStay, user } = await resolveUserFromToken(token);
    if (expiredStay || !user) {
      return res.status(401).json({
        error: "Session invalid or expired. Please sign in again.",
      });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Please sign in to continue." });
    }
    // Super Admin inherits all Admin permissions automatically.
    const isInheritedAdmin =
      req.user.role === "super_admin" && allowedRoles.includes("admin");
    if (!isInheritedAdmin && !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Access denied for your role." });
    }
    return next();
  };
}

export const requireSuperAdmin = requireRole("super_admin");
