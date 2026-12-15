import mongoose from "mongoose";
import Building, { buildingExists, buildingFilter } from "../models/Building.js";
import Room from "../models/Room.js";
import { recordAudit } from "../utils/permissions.js";

const main = { _id: "main", name: "Main building" };

async function changed(req, id, actionType, summary) {
  req.app.get("io")?.to("management").emit("floorplan:updated", { buildingId: id });
  await recordAudit({ req, actionType, resourceType: "Building", resourceId: id, summary });
}

export async function listBuildings(req, res) {
  try {
    const rows = await Building.find().sort({ createdAt: 1 }).lean();
    return res.json([rows.find(b => b._id === "main") || main, ...rows.filter(b => b._id !== "main")]);
  } catch {
    return res.status(500).json({ error: "Could not load buildings." });
  }
}

export async function saveBuilding(req, res) {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const id = req.params.id;
  if (!name || name.length > 64) return res.status(400).json({ error: "Enter a building name of 1–64 characters." });
  try {
    // Reserve the default name until the owner renames it.
    await Building.updateOne({ _id: "main" }, { $setOnInsert: main }, { upsert: true, timestamps: false });
    const building = id
      ? await Building.findByIdAndUpdate(id, { name }, { new: true, runValidators: true })
      : await Building.create({ name });
    if (!building) return res.status(404).json({ error: "Building not found." });
    await changed(req, building._id, id ? "BUILDING_RENAMED" : "BUILDING_CREATED", name);
    return res.status(id ? 200 : 201).json(building);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "That building name is already in use." });
    return res.status(500).json({ error: "Could not save building." });
  }
}

export async function moveRooms(req, res) {
  const { id } = req.params;
  const { roomIds, sourceId } = req.body || {};
  if (!Array.isArray(roomIds) || !roomIds.length || !roomIds.every(v => typeof v === "string" && mongoose.isObjectIdOrHexString(v))
      || typeof sourceId !== "string" || id === sourceId) {
    return res.status(400).json({ error: "Choose rooms and a different destination building." });
  }
  try {
    if (!await buildingExists(id) || !await buildingExists(sourceId)) return res.status(404).json({ error: "Building not found." });
    const filter = { ...buildingFilter(sourceId), _id: { $in: roomIds } };
    if (await Room.countDocuments(filter) !== roomIds.length) {
      return res.status(409).json({ error: "The selection has changed. Reload buildings and try again." });
    }
    const { modifiedCount } = await Room.updateMany(filter, { $set: { buildingId: id } });
    await changed(req, id, "BUILDING_ROOMS_MOVED", `Moved ${modifiedCount} structures from ${sourceId} to ${id}`);
    return res.json({ modifiedCount });
  } catch {
    return res.status(500).json({ error: "Could not move rooms." });
  }
}

export async function deleteBuilding(req, res) {
  const { id } = req.params;
  try {
    if (id === "main" || await Room.exists({ buildingId: id })) {
      return res.status(409).json({ error: "Only empty additional buildings can be removed." });
    }
    const building = await Building.findByIdAndDelete(id);
    if (!building) return res.status(404).json({ error: "Building not found." });
    await changed(req, id, "BUILDING_REMOVED", building.name);
    return res.json({ deleted: true });
  } catch {
    return res.status(500).json({ error: "Could not remove building." });
  }
}
