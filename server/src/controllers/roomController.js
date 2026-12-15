import mongoose from "mongoose";
import Issue from "../models/Issue.js";
import Room, {
  AMENITY_STATUSES,
  AMENITY_TYPES,
  ROOM_STATUSES,
  WALL_TYPES,
} from "../models/Room.js";
import Stay from "../models/Stay.js";
import { recordActivity } from "../utils/activityFeed.js";
import { buildingExists } from "../models/Building.js";
import { recordAudit } from "../utils/permissions.js";
import { emitManagementEvent } from "../utils/socketEmitter.js";
import { guestRoomFields } from "../utils/guestResponses.js";

function orientation(p, q, r) {
  const value = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  if (Math.abs(value) < 1e-9) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(p, q, r) {
  return (
    q.x <= Math.max(p.x, r.x) + 1e-9 &&
    q.x >= Math.min(p.x, r.x) - 1e-9 &&
    q.y <= Math.max(p.y, r.y) + 1e-9 &&
    q.y >= Math.min(p.y, r.y) - 1e-9
  );
}

// Checks whether two line segments (a-b and c-d) cross or overlap each other.
function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;
  return false;
}

function normalizeWallType(rawType) {
  if (typeof rawType === "string") {
    const trimmed = rawType.trim();
    if (WALL_TYPES.includes(trimmed)) {
      return trimmed;
    }
  }
  return "plain";
}

function buildWallsFromInput(points, rawWalls) {
  if (Array.isArray(rawWalls) && rawWalls.length > 0) {
    return rawWalls.map((wall) => ({
      fromIndex: Number(wall.fromIndex),
      toIndex: Number(wall.toIndex),
      length: Number(wall.length),
      type: normalizeWallType(wall.type),
    }));
  }

  const derived = [];
  for (let i = 0; i < points.length; i += 1) {
    const nextIndex = (i + 1) % points.length;
    const dx = points[nextIndex].x - points[i].x;
    const dy = points[nextIndex].y - points[i].y;
    derived.push({
      fromIndex: i,
      toIndex: nextIndex,
      length: Math.hypot(dx, dy),
      type: "plain",
    });
  }
  return derived;
}

function normalizeAmenities(rawAmenities) {
  if (!Array.isArray(rawAmenities)) {
    return { amenities: [] };
  }

  const amenities = [];
  for (const item of rawAmenities) {
    const type = typeof item?.type === "string" ? item.type.trim() : "";
    if (!AMENITY_TYPES.includes(type)) {
      return { error: `Invalid amenity type: ${type || "unknown"}.` };
    }

    const x = Number(item?.x);
    const y = Number(item?.y);
    const rotation = item?.rotation !== undefined ? Number(item.rotation) : 0;
    const status =
      typeof item?.status === "string" && AMENITY_STATUSES.includes(item.status.trim())
        ? item.status.trim()
        : "working";

    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(rotation)) {
      return { error: "Amenities must have valid numeric x, y, and rotation." };
    }

    amenities.push({ type, x, y, rotation, status });
  }

  return { amenities };
}

function validateRoomPayload(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return { error: "Room name is required." };
  }

  const floor = Number(body?.floor);
  if (!Number.isFinite(floor)) {
    return { error: "Floor must be a valid number." };
  }

  const rawPoints = body?.points;
  if (!Array.isArray(rawPoints) || rawPoints.length < 3) {
    return { error: "Polygon must have at least 3 points." };
  }

  const points = rawPoints.map((pt) => ({
    x: Number(pt?.x),
    y: Number(pt?.y),
  }));

  if (points.some((pt) => !Number.isFinite(pt.x) || !Number.isFinite(pt.y))) {
    return { error: "All points must have valid numeric x and y coordinates." };
  }

  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) <= 1e-6) {
        return { error: "Duplicate points are not allowed." };
      }
    }
  }

  const walls = buildWallsFromInput(points, body?.walls);
  for (const wall of walls) {
    if (
      !Number.isInteger(wall.fromIndex) ||
      !Number.isInteger(wall.toIndex) ||
      wall.fromIndex < 0 ||
      wall.fromIndex >= points.length ||
      wall.toIndex < 0 ||
      wall.toIndex >= points.length
    ) {
      return { error: "Walls contain invalid point indices." };
    }
    if (!Number.isFinite(wall.length) || wall.length <= 1e-6) {
      return { error: "Walls cannot have zero or negative length." };
    }
  }

  for (let i = 0; i < walls.length; i += 1) {
    for (let j = i + 1; j < walls.length; j += 1) {
      const w1 = walls[i];
      const w2 = walls[j];
      const sharesVertex =
        w1.fromIndex === w2.fromIndex ||
        w1.fromIndex === w2.toIndex ||
        w1.toIndex === w2.fromIndex ||
        w1.toIndex === w2.toIndex;

      if (
        !sharesVertex &&
        segmentsIntersect(
          points[w1.fromIndex],
          points[w1.toIndex],
          points[w2.fromIndex],
          points[w2.toIndex],
        )
      ) {
        return { error: "Walls must not cross each other (self-intersecting shape)." };
      }
    }
  }

  const { error: amenityError, amenities } = normalizeAmenities(body?.amenities);
  if (amenityError) {
    return { error: amenityError };
  }

  const data = { name, floor, points, walls, amenities };

  if (body?.wallHeight !== undefined) {
    const wallHeight = Number(body.wallHeight);
    if (!Number.isFinite(wallHeight) || wallHeight <= 0) {
      return { error: "wallHeight must be greater than 0." };
    }
    data.wallHeight = wallHeight;
  }

  if (typeof body?.status === "string" && body.status.trim()) {
    const trimmedStatus = body.status.trim();
    if (!ROOM_STATUSES.includes(trimmedStatus)) {
      return { error: "Invalid room status." };
    }
    data.status = trimmedStatus;
  }

  if (body?.kind === "room" || body?.kind === "corridor") {
    data.kind = body.kind;
  }

  if (body?.uncertain !== undefined) {
    data.uncertain = Boolean(body.uncertain);
  }

  if (typeof body?.uncertaintyReason === "string") {
    data.uncertaintyReason = body.uncertaintyReason.trim();
  }

  return { data };
}

export async function listRooms(req, res) {
  try {
    if (req.user?.role === "guest") {
      return res.status(403).json({ error: "Access denied. Sign in with an active stay code." });
    }
    if (req.user?.role === "guest_stay") {
      const assignedRoom = await Room.findById(req.user.roomId).select(guestRoomFields);
      return res.json(assignedRoom ? [assignedRoom] : []);
    }
    const includeArchived =
      req.query.includeArchived === "true" && req.user?.role === "super_admin";
    const filter = includeArchived ? {} : { archived: { $ne: true } };
    const rooms = await Room.find(filter).sort({ floor: 1, name: 1 });
    return res.json(rooms);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to list rooms." });
  }
}

export async function getRoomById(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }
  if (req.user?.role === "guest") {
    return res.status(403).json({ error: "Access denied." });
  }
  if (req.user?.role === "guest_stay" && String(id) !== String(req.user.roomId)) {
    return res.status(403).json({ error: "Access denied: you can only view your own room." });
  }

  try {
    const query = Room.findById(id);
    if (req.user.role === "guest_stay") query.select(guestRoomFields);
    const room = await query;
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    return res.json(room);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to fetch room." });
  }
}

export async function createRoom(req, res) {
  const { error, data } = validateRoomPayload(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    const roomType = typeof req.body?.roomType === "string" ? req.body.roomType.trim() : undefined;
    if (req.body.buildingId !== undefined) {
      if (!await buildingExists(req.body.buildingId)) return res.status(400).json({ error: "Unknown building." });
      data.buildingId = req.body.buildingId;
    }
    const room = await Room.create({
      ...data,
      ...(roomType ? { roomType } : {}),
    });
    await recordAudit({
      req,
      actionType: "ROOM_CREATED",
      resourceType: "Room",
      resourceId: room._id,
      summary: `Created ${room.name} on Floor ${room.floor}`,
    });
    recordActivity(req.app.get("io"), {
      type: "room_created",
      roomId: room._id,
      message: `${room.name}: created on Floor ${room.floor}`,
    });
    return res.status(201).json(room);
  } catch (err) {
    return res.status(400).json({ error: err.message || "Failed to create room." });
  }
}

export async function updateRoom(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }

  const { error, data } = validateRoomPayload(req.body);
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    const roomType = typeof req.body?.roomType === "string" ? req.body.roomType.trim() : undefined;
    if (req.body.buildingId !== undefined) {
      if (!await buildingExists(req.body.buildingId)) return res.status(400).json({ error: "Unknown building." });
      data.buildingId = req.body.buildingId;
    }
    const room = await Room.findByIdAndUpdate(
      id,
      { ...data, ...(roomType ? { roomType } : {}) },
      { new: true, runValidators: true },
    );
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    await recordAudit({
      req,
      actionType: "ROOM_UPDATED",
      resourceType: "Room",
      resourceId: room._id,
      summary: `Updated structure/configuration for ${room.name} (Floor ${room.floor})`,
    });
    recordActivity(req.app.get("io"), {
      type: "room_updated",
      roomId: room._id,
      message: `${room.name}: floorplan updated`,
    });
    return res.json(room);
  } catch (err) {
    return res.status(400).json({ error: err.message || "Failed to update room." });
  }
}

export async function updateRoomStatus(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }

  const nextStatus =
    typeof req.body?.status === "string" ? req.body.status.trim() : "";
  if (!ROOM_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ error: "Invalid room status." });
  }

  try {
    const room = await Room.findById(id);
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }

    if (room.status === "do_not_disturb" && nextStatus === "cleaning_requested") {
      return res.status(400).json({
        error: "Cannot request cleaning while room is Do Not Disturb.",
      });
    }

    room.status = nextStatus;
    await room.save();

    const io = req.app.get("io");
    emitManagementEvent(io, "room:status_changed", {
      roomId: String(room._id),
      status: room.status,
      roomName: room.name,
    });
    await recordActivity(io, {
      type: "room_status",
      roomId: room._id,
      message: `${room.name}: status changed to ${nextStatus.replaceAll("_", " ")}`,
    });

    return res.json(room);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update status." });
  }
}

export async function updateAmenityStatus(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }
  const index = Number(req.body?.amenityIndex);
  const nextStatus =
    typeof req.body?.status === "string" ? req.body.status.trim() : "";
  if (!Number.isInteger(index) || index < 0) {
    return res.status(400).json({ error: "Valid amenityIndex is required." });
  }
  if (!AMENITY_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ error: "Invalid amenity status." });
  }

  try {
    const room = await Room.findById(id);
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    if (!room.amenities[index]) {
      return res.status(404).json({ error: "Amenity not found at index." });
    }
    room.amenities[index].status = nextStatus;
    await room.save();
    const io = req.app.get("io");
    await recordActivity(io, {
      type: "amenity_status",
      roomId: room._id,
      message: `${room.name}: ${room.amenities[index].type} marked ${nextStatus.replaceAll("_", " ")}`,
    });
    return res.json(room);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update amenity status." });
  }
}

export async function duplicateRoom(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }
  try {
    const src = await Room.findById(id).lean();
    if (!src) {
      return res.status(404).json({ error: "Room not found." });
    }
    const targetFloor =
      req.body?.floor !== undefined ? Number(req.body.floor) : src.floor;
    const newName =
      typeof req.body?.name === "string" && req.body.name.trim()
        ? req.body.name.trim()
        : `${src.name} Copy`;

    const offsetPoints = src.points.map((pt) => ({
      x: Number((pt.x + 1).toFixed(2)),
      y: Number((pt.y + 1).toFixed(2)),
    }));
    const offsetAmenities = (src.amenities || []).map((am) => ({
      ...am,
      x: Number((am.x + 1).toFixed(2)),
      y: Number((am.y + 1).toFixed(2)),
      status: "working",
    }));

    const created = await Room.create({
      buildingId: src.buildingId || "main",
      name: newName,
      floor: Number.isFinite(targetFloor) ? targetFloor : src.floor,
      points: offsetPoints,
      walls: src.walls,
      wallHeight: src.wallHeight,
      amenities: offsetAmenities,
      status: "ready",
      kind: src.kind || "room",
      roomType: src.roomType || "standard",
      archived: false,
    });
    await recordAudit({
      req,
      actionType: "ROOM_DUPLICATED",
      resourceType: "Room",
      resourceId: created._id,
      summary: `Duplicated ${src.name} as ${created.name} (Floor ${created.floor})`,
    });
    req.app.get("io")?.to("management").emit("floorplan:updated", {});
    return res.status(201).json(created);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to duplicate room." });
  }
}

export async function archiveRoom(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }
  const archived = req.body?.archived !== false;
  try {
    if (archived) {
      const [activeStay, openIssue] = await Promise.all([
        Stay.findOne({ room: id, active: true }).lean(),
        Issue.findOne({ room: id, status: { $ne: "resolved" } }).lean(),
      ]);
      if (activeStay) {
        return res.status(409).json({
          error: "Cannot archive a room with an active guest stay. Check out guest first.",
        });
      }
      if (openIssue) {
        return res.status(409).json({
          error: "Cannot archive a room with unresolved tickets. Resolve tickets first.",
        });
      }
    }
    const room = await Room.findByIdAndUpdate(
      id,
      { archived },
      { new: true },
    );
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    await recordAudit({
      req,
      actionType: archived ? "ROOM_ARCHIVED" : "ROOM_RESTORED",
      resourceType: "Room",
      resourceId: room._id,
      summary: `${archived ? "Archived" : "Restored"} ${room.name}`,
    });
    req.app.get("io")?.to("management").emit("floorplan:updated", {});
    return res.json(room);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to update archive state." });
  }
}

export async function deleteRoom(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid room id." });
  }

  try {
    const [activeStay, openIssue] = await Promise.all([
      Stay.findOne({ room: id, active: true }).lean(),
      Issue.findOne({ room: id, status: { $ne: "resolved" } }).lean(),
    ]);
    if (activeStay) {
      return res.status(409).json({
        error: "Cannot delete a room with an active guest stay. Check out guest first.",
      });
    }
    if (openIssue) {
      return res.status(409).json({
        error: "Cannot delete a room with unresolved tickets. Resolve tickets first.",
      });
    }

    const room = await Room.findByIdAndDelete(id);
    if (!room) {
      return res.status(404).json({ error: "Room not found." });
    }
    await recordAudit({
      req,
      actionType: "ROOM_DELETED",
      resourceType: "Room",
      resourceId: id,
      summary: `Deleted ${room.name} (Floor ${room.floor})`,
    });
    req.app.get("io")?.to("management").emit("floorplan:updated", {});
    return res.json({ deleted: true, id });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to delete room." });
  }
}
