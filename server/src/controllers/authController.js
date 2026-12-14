import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../middleware/authMiddleware.js";
import Stay from "../models/Stay.js";
import User from "../models/User.js";

export async function login(req, res) {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    if (user.active === false) {
      return res.status(403).json({ error: "This account has been deactivated." });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = jwt.sign(
      {
        sub: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department || "management",
      },
      getJwtSecret(),
      { expiresIn: "7d" },
    );

    return res.json({
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department || "management",
        availability: user.availability || "available",
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Login failed." });
  }
}

export async function guestLogin(req, res) {
  const accessCode =
    typeof req.body?.accessCode === "string"
      ? req.body.accessCode.trim().toUpperCase()
      : "";

  if (!accessCode) {
    return res.status(400).json({ error: "Access code is required." });
  }

  try {
    const stay = await Stay.findOne({ accessCode, active: true }).populate("room");
    if (!stay || !stay.room) {
      return res
        .status(401)
        .json({ error: "Invalid or expired access code." });
    }

    const token = jwt.sign(
      {
        sub: String(stay._id),
        stayId: String(stay._id),
        roomId: String(stay.room._id),
        name: stay.guestName,
        role: "guest_stay",
      },
      getJwtSecret(),
      { expiresIn: "7d" },
    );

    return res.json({
      token,
      user: {
        id: String(stay._id),
        stayId: String(stay._id),
        roomId: String(stay.room._id),
        roomName: stay.room.name,
        name: stay.guestName,
        role: "guest_stay",
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Guest sign-in failed." });
  }
}

export function getMe(req, res) {
  return res.json({ user: req.user });
}
