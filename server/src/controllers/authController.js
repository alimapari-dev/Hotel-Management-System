import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { getJwtSecret } from "../middleware/authMiddleware.js";
import Stay from "../models/Stay.js";
import User from "../models/User.js";
import { demoGuestEnabled, normalizeRoomNumber } from "../utils/guestIdentity.js";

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
    if (!user || user.guestLoginId || user.demoGuest) {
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

function guestSession(res, stay) {
  const user = {
    id: String(stay._id),
    stayId: String(stay._id),
    roomId: String(stay.room._id),
    roomName: stay.room.name,
    name: stay.guestName,
    role: "guest_stay",
  };
  const token = jwt.sign(
    { sub: user.id, stayId: user.stayId, role: user.role },
    getJwtSecret(),
    { expiresIn: "7d" },
  );
  return res.json({ token, user });
}

export async function guestLogin(req, res) {
  if (req.body?.loginId !== undefined || req.body?.password !== undefined || req.body?.roomNumber !== undefined) {
    const { loginId, password, roomNumber } = req.body;
    if (![loginId, password, roomNumber].every((value) => typeof value === "string" && value.trim()) ||
      loginId.length > 100 || Buffer.byteLength(password) > 72 || roomNumber.length > 100) {
      return res.status(400).json({ error: "Enter your login ID, password, and room number." });
    }
    const invalid = () => res.status(401).json({ error: "Login ID, password, or room number is incorrect for this stay." });
    try {
      const account = await User.findOne({ guestLoginId: loginId.trim().toLowerCase(), role: "guest", active: true });
      if (!account || (account.demoGuest && !demoGuestEnabled()) || !(await bcrypt.compare(password, account.passwordHash))) {
        return invalid();
      }
      const stays = await Stay.find({ guestAccount: account._id, active: true }).populate("room", "name");
      const number = normalizeRoomNumber(roomNumber);
      const matches = stays.filter((stay) => stay.room && normalizeRoomNumber(stay.room.name) === number);
      if (matches.length !== 1 || (matches[0].demoGuest && !demoGuestEnabled())) return invalid();
      return guestSession(res, matches[0]);
    } catch {
      return res.status(500).json({ error: "Guest sign-in failed." });
    }
  }

  const accessCode =
    typeof req.body?.accessCode === "string"
      ? req.body.accessCode.trim().toUpperCase()
      : "";

  if (!accessCode) {
    return res.status(400).json({ error: "Access code is required." });
  }

  try {
    const stay = await Stay.findOne({ accessCode, active: true }).populate("room");
    if (!stay || !stay.room || (stay.demoGuest && !demoGuestEnabled())) {
      return res
        .status(401)
        .json({ error: "Invalid or expired access code." });
    }

    return guestSession(res, stay);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Guest sign-in failed." });
  }
}

export function getMe(req, res) {
  return res.json({ user: req.user });
}
