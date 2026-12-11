import mongoose from "mongoose";
import Room from "../models/Room.js";
import Stay from "../models/Stay.js";
import { recordActivity } from "../utils/activityFeed.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateAccessCode() {
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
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
  return `${generateAccessCode().slice(0, 4)}${Date.now().toString(36).slice(-2).toUpperCase()}`;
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
    const room = await Room.findById(roomId);
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    if (room.status === "occupied") {
      return res.status(400).json({ error: "Room is already occupied." });
    }
    if (room.status !== "ready") {
      return res.status(400).json({
        error: `Room must be ready for check-in (currently ${room.status.replaceAll("_", " ")}).`,
      });
    }

    const existingActiveStay = await Stay.exists({ room: room._id, active: true });
    if (existingActiveStay) {
      return res.status(400).json({ error: "Room already has an active stay." });
    }

    const accessCode = await generateUniqueAccessCode();
    const stay = await Stay.create({
      guestName,
      room: room._id,
      checkIn: new Date(),
      accessCode,
      active: true,
    });

    room.status = "occupied";
    await room.save();

    const populatedStay = await Stay.findById(stay._id).populate(
      "room",
      "name floor status",
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("room:status_changed", {
        roomId: String(room._id),
        status: room.status,
        roomName: room.name,
      });
      io.emit("stay:checked_in", populatedStay);
    }

    recordActivity(io, {
      type: "stay_checkin",
      roomId: room._id,
      message: `${room.name}: ${guestName} checked in`,
    });

    return res.status(201).json({ stay: populatedStay, room });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Check-in failed." });
  }
}

export async function checkOutGuest(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid stay id." });
  }

  try {
    const stay = await Stay.findById(id);
    if (!stay) {
      return res.status(404).json({ error: "Stay not found." });
    }
    if (!stay.active) {
      return res.status(400).json({ error: "Guest is already checked out." });
    }

    stay.active = false;
    stay.checkOut = new Date();
    await stay.save();

    const room = await Room.findById(stay.room);
    if (room) {
      room.status = "cleaning_requested";
      await room.save();
    }

    const populatedStay = await Stay.findById(stay._id).populate(
      "room",
      "name floor status",
    );

    const io = req.app.get("io");
    if (io && room) {
      io.emit("room:status_changed", {
        roomId: String(room._id),
        status: room.status,
        roomName: room.name,
      });
      io.emit("stay:checked_out", populatedStay);
    }

    recordActivity(io, {
      type: "stay_checkout",
      roomId: room?._id || stay.room,
      message: `${room?.name || "Room"}: ${stay.guestName} checked out (cleaning requested)`,
    });

    return res.json({ stay: populatedStay, room });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Check-out failed." });
  }
}
