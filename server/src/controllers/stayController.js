import { randomInt } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import Room from "../models/Room.js";
import Stay from "../models/Stay.js";
import User from "../models/User.js";
import { createRoomStay } from "../utils/roomStay.js";
import { recordActivity } from "../utils/activityFeed.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateAccessCode() {
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += CODE_CHARS[randomInt(CODE_CHARS.length)];
  }
  return code;
}

async function generateUniqueAccessCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateAccessCode();
    const exists = await Stay.exists({ accessCode: candidate, active: true });
    if (!exists) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a stay code. Retry check-in.");
}

export async function listStays(_req, res) {
  try {
    const stays = await Stay.find()
      .populate("room", "name floor status")
      .sort({ active: -1, createdAt: -1 })
      .limit(50);
    return res.json(stays);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list stays." });
  }
}

export async function checkInGuest(req, res) {
  const guestName =
    typeof req.body?.guestName === "string" ? req.body.guestName.trim() : "";
  const roomId = req.body?.roomId || req.body?.room;

  if (!guestName) {
    return res.status(400).json({ error: "Guest name is required." });
  }
  if (!mongoose.isValidObjectId(roomId)) {
    return res.status(400).json({ error: "Valid room is required." });
  }

  try {
    const requestedRoom = await Room.findById(roomId);
    if (!requestedRoom || requestedRoom.archived || requestedRoom.kind !== "room") {
      return res.status(404).json({ error: "Room not found." });
    }
    if (requestedRoom.status === "occupied") {
      return res.status(400).json({ error: "Room is already occupied." });
    }
    if (requestedRoom.status !== "ready") {
      return res.status(400).json({
        error: `Room must be ready for check-in (currently ${requestedRoom.status.replaceAll("_", " ")}).`,
      });
    }

    const existingActiveStay = await Stay.exists({ room: requestedRoom._id, active: true });
    if (existingActiveStay) {
      return res.status(400).json({ error: "Room already has an active stay." });
    }

    const accessCode = await generateUniqueAccessCode();
    const reservation = await createRoomStay(requestedRoom._id, { guestName, accessCode });
    if (!reservation) return res.status(409).json({ error: "This room is no longer available for check-in." });
    const { stay, room } = reservation;

    const populatedStay = await Stay.findById(stay._id).populate(
      "room",
      "name floor status",
    );

    const io = req.app.get("io");
    if (io) {
      io.to("management").emit("room:status_changed", {
        roomId: String(room._id),
        status: room.status,
        roomName: room.name,
      });
      io.to("frontdesk").emit("stay:checked_in", { stayId: String(stay._id) });
    }

    await recordActivity(io, {
      type: "stay_checkin",
      roomId: room._id,
      message: `${room.name}: ${guestName} checked in`,
    });

    return res.status(201).json({ stay: populatedStay, room });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "Room already has an active stay." });
    return res.status(500).json({ error: error.message || "Check-in failed." });
  }
}

export async function provisionGuestLogin(req, res) {
  const { id } = req.params;
  const loginId = typeof req.body?.loginId === "string" ? req.body.loginId.trim().toLowerCase() : "";
  const password = req.body?.password;
  if (!mongoose.isValidObjectId(id) || !/^[a-z0-9._-]{3,100}$/.test(loginId) || loginId === "user1" ||
    typeof password !== "string" || password.trim().length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Use a unique login ID and a password of at least eight characters (maximum 72 bytes)." });
  }
  try {
    const stay = await Stay.findOne({ _id: id, active: true, demoGuest: { $ne: true } });
    if (!stay) return res.status(404).json({ error: "Active stay not found." });
    if (stay.guestAccount) return res.status(409).json({ error: "This stay already has a guest login." });

    const email = "stay-" + stay.id + "@guest.hotel3d.local";
    let account = await User.findOne({ _id: stay._id, email, role: "guest", guestLoginId: loginId });
    if (!account) {
      account = await User.create({
        _id: stay._id, email, name: stay.guestName, guestLoginId: loginId,
        passwordHash: await bcrypt.hash(password, 12), role: "guest",
      });
    } else if (!(await bcrypt.compare(password, account.passwordHash))) {
      return res.status(409).json({ error: "A login has already been created for this stay. Retry with the original password." });
    }
    const result = await Stay.updateOne({ _id: stay._id, active: true, guestAccount: { $exists: false } },
      { $set: { guestAccount: account._id } });
    if (!result.matchedCount) return res.status(409).json({ error: "This stay changed during setup." });
    return res.status(201).json({ loginId: account.guestLoginId });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "That login ID is already in use." });
    return res.status(500).json({ error: "Could not create guest login." });
  }
}

export async function checkOutGuest(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid stay id." });
  }

  try {
    const stay = await Stay.findOneAndUpdate({ _id: id, active: true },
      { $set: { active: false, checkOut: new Date() } }, { new: true });
    if (!stay) return res.status(409).json({ error: "No active stay to check out." });

    const io = req.app.get("io");
    if (io) {
      const channel = io.in(`stay:${stay._id}`);
      channel.emit("guest:session_ended");
      channel.disconnectSockets(true);
    }

    const room = await Room.findByIdAndUpdate(stay.room, { $set: { status: "cleaning_requested" } }, { new: true });

    const populatedStay = await Stay.findById(stay._id).populate(
      "room",
      "name floor status",
    );

    if (io && room) {
      io.to("management").emit("room:status_changed", {
        roomId: String(room._id),
        status: room.status,
        roomName: room.name,
      });
      io.to("frontdesk").emit("stay:checked_out", { stayId: String(stay._id) });
    }

    await recordActivity(io, {
      type: "stay_checkout",
      roomId: room?._id || stay.room,
      message: `${room?.name || "Room"}: ${stay.guestName} checked out (cleaning requested)`,
    });

    return res.json({ stay: populatedStay, room });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Check-out failed." });
  }
}
