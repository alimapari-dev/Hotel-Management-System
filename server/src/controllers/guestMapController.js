import mongoose from "mongoose";
import sharp from "sharp";
import { GuestMap, GuestMedia } from "../models/GuestMap.js";
import FloorPlanLayout from "../models/FloorPlanLayout.js";
import Room from "../models/Room.js";
import { normalizeRaster } from "../utils/rasterImage.js";

const isId = (value) => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);
const coordinate = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const kinds = ["diagram", "gallery", "panorama"];

function parseFloor(value) {
  if (!/^-?\d{1,3}$/.test(String(value))) return null;
  return Number(value);
}

function mapError(res, error) {
  if (error.name === "VersionError" || error.name === "DocumentNotFoundError" || error.code === 11000) {
    return res.status(409).json({ error: "This floor changed. Reload it and try again." });
  }
  if (error.name === "ValidationError") return res.status(400).json({ error: error.message });
  return res.status(500).json({ error: "Could not save or load the hotel map." });
}

export async function listPublicMaps(_req, res) {
  try {
    const maps = await GuestMap.find({ publishedAt: { $type: "date" } }).select("floor publicMap").sort("floor").lean();
    return res.json(maps.map(({ floor, publicMap }) => ({ floor, ...publicMap })));
  } catch (error) {
    return mapError(res, error);
  }
}

export async function listMapDrafts(_req, res) {
  try {
    return res.json(await GuestMap.find().sort("floor").lean());
  } catch (error) {
    return mapError(res, error);
  }
}

export async function getBuilderGeometry(req, res) {
  const floor = parseFloor(req.params.floor);
  if (floor === null) return res.status(400).json({ error: "Enter a valid floor number." });
  try {
    const layout = await FloorPlanLayout.findOne({ floorNumber: floor }).select("label published").lean();
    if (layout?.published === false) return res.status(409).json({ error: "Publish the floor in Hotel Builder first." });
    const rooms = await Room.find({
      floor, published: { $ne: false }, archived: { $ne: true },
    }).select("points").limit(501).lean();
    if (!rooms.length) return res.status(404).json({ error: "No published Hotel Builder geometry on this floor." });
    if (rooms.length > 500 || rooms.some((room) => room.points.length > 128)) {
      return res.status(409).json({ error: "Upload a map image for this floor. The builder geometry exceeds the interactive diagram limits." });
    }
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { points } of rooms) {
      for (const { x, y } of points) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const width = right - left;
    const height = bottom - top;
    if (!(width > 0 && height > 0)) return res.status(409).json({ error: "Builder geometry has no usable bounds." });
    const geometry = rooms.map(({ points }) => points.map(({ x, y }) => ({
      x: (x - left) / width, y: (y - top) / height,
    })));
    return res.json({ label: layout?.label || "Floor " + floor, geometry, aspectRatio: Math.max(0.1, Math.min(10, width / height)) });
  } catch (error) {
    return mapError(res, error);
  }
}

async function parseContent(body) {
  const label = typeof body.label === "string" ? body.label.trim() : "";
  const { diagram, geometry = [], places = [] } = body;
  if (!label || !Array.isArray(geometry) || geometry.length > 500 || !Array.isArray(places) || places.length > 100) {
    throw new Error("Enter a floor label and check the map contents.");
  }
  if (diagram && !isId(diagram)) throw new Error("Select an uploaded map image.");
  if (geometry.some((polygon) => !Array.isArray(polygon) || polygon.length < 3 || polygon.length > 128 ||
    polygon.some((point) => !coordinate(point?.x) || !coordinate(point?.y)))) throw new Error("Invalid map geometry.");

  const references = new Map();
  const add = (id, kind) => {
    if (!isId(id) || (references.has(id) && references.get(id) !== kind)) throw new Error("Invalid media reference.");
    references.set(id, kind);
  };
  if (diagram) add(diagram, "diagram");
  const placeIds = new Set();
  const cleanPlaces = places.map((place) => {
    if (!place || typeof place.name !== "string" || !place.name.trim() ||
      !coordinate(place.x) || !coordinate(place.y) || !Array.isArray(place.gallery) || place.gallery.length > 12) {
      throw new Error("Each facility needs a name and a position. Use up to 12 gallery images per facility.");
    }
    if (isId(place._id)) {
      const id = place._id.toLowerCase();
      if (placeIds.has(id)) throw new Error("Facility IDs must be unique within a floor.");
      placeIds.add(id);
    }
    const gallery = [...new Set(place.gallery)];
    gallery.forEach((id) => add(id, "gallery"));
    if (place.panorama) add(place.panorama, "panorama");
    const text = (field, max) => typeof field === "string" ? field.trim().slice(0, max) : "";
    return {
      ...(isId(place._id) ? { _id: place._id } : {}), name: text(place.name, 120),
      x: place.x, y: place.y, description: text(place.description, 2000), location: text(place.location, 200),
      hours: text(place.hours, 200), gallery, panorama: place.panorama || undefined,
    };
  });
  const media = await GuestMedia.find({ _id: { $in: [...references.keys()] } }).select("kind aspectRatio").lean();
  if (media.length !== references.size || media.some(({ _id, kind }) => references.get(String(_id)) !== kind)) {
    throw new Error("One or more uploaded assets are missing or have the wrong media type.");
  }
  const uploadedRatio = media.find(({ kind }) => kind === "diagram")?.aspectRatio;
  const ratio = uploadedRatio || Number(body.aspectRatio) || 1.6;
  return {
    label: label.slice(0, 120), diagram: diagram || undefined, geometry, places: cleanPlaces,
    aspectRatio: Math.max(0.1, Math.min(10, ratio)),
  };
}

export async function saveMapDraft(req, res) {
  const floor = parseFloor(req.params.floor);
  if (floor === null) return res.status(400).json({ error: "Enter a valid floor number." });

  let draft;
  try {
    draft = await parseContent(req.body || {});
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  try {
    const existing = await GuestMap.findOne({ floor });
    if ((existing && req.body.version !== existing.__v) || (!existing && req.body.version != null)) {
      return res.status(409).json({ error: "This floor changed. Reload it before saving." });
    }
    const map = existing || new GuestMap({ floor });
    map.draft = draft;
    await map.save();
    return res.json(map);
  } catch (error) {
    return mapError(res, error);
  }
}

export async function publishMap(req, res) {
  const floor = parseFloor(req.params.floor);
  const { published, version } = req.body || {};
  if (floor === null || typeof published !== "boolean") {
    return res.status(400).json({ error: "Select a valid floor and publish action." });
  }
  try {
    const map = await GuestMap.findOne({ floor });
    if (!map) return res.status(404).json({ error: "Save a draft before publishing." });
    if (map.__v !== version) return res.status(409).json({ error: "This floor changed. Reload it before publishing." });
    if (published && !map.draft.diagram && !map.draft.geometry.length && !map.draft.places.length) {
      return res.status(400).json({ error: "Add a structural map or a facility before publishing." });
    }
    map.publicMap = published ? map.draft.toObject() : undefined;
    map.publishedAt = published ? new Date() : undefined;
    await map.save();
    req.app.get("io")?.to("active-guests").emit("guest:map_changed");
    return res.json(map);
  } catch (error) {
    return mapError(res, error);
  }
}

export async function removeMap(req, res) {
  const floor = parseFloor(req.params.floor);
  if (floor === null) return res.status(400).json({ error: "Enter a valid floor number." });
  try {
    const result = await GuestMap.deleteOne({ floor, __v: req.body?.version, publishedAt: null });
    if (!result.deletedCount) return res.status(409).json({ error: "Reload the floor and unpublish it before removing it." });
    return res.sendStatus(204);
  } catch (error) {
    return mapError(res, error);
  }
}

export async function uploadMapMedia(req, res) {
  const { kind } = req.params;
  if (!kinds.includes(kind) || !req.file) return res.status(400).json({ error: "Select an image and a valid media type." });

  let data, aspectRatio;
  try {
    data = await normalizeRaster(req.file.buffer, { panorama: kind === "panorama", maxWidth: kind === "panorama" ? 4096 : 2400 });
    const { width, height } = await sharp(data).metadata();
    aspectRatio = width / height;
    if (kind === "diagram" && (aspectRatio < 0.1 || aspectRatio > 10)) {
      return res.status(400).json({ error: "Choose a structural image with an aspect ratio between 1:10 and 10:1." });
    }
  } catch (error) {
    return res.status(400).json({ error: kind === "panorama"
      ? "Choose a readable 2:1 equirectangular JPEG, PNG or WebP panorama at least 1024 pixels wide."
      : "Choose a readable JPEG, PNG or WebP image." });
  }

  try {
    const asset = await GuestMedia.create({ kind, data, aspectRatio });
    return res.status(201).json({ id: asset._id, aspectRatio, kind });
  } catch (error) {
    return mapError(res, error);
  }
}

export async function getMapMedia(req, res) {
  const { id } = req.params;
  if (!isId(id)) return res.sendStatus(404);
  try {
    if (req.user.role === "guest_stay") {
      const published = await GuestMap.exists({ publishedAt: { $type: "date" }, $or: [
        { "publicMap.diagram": id }, { "publicMap.places.gallery": id }, { "publicMap.places.panorama": id },
      ] });
      if (!published) return res.sendStatus(404);
    }
    const asset = await GuestMedia.findById(id);
    if (!asset) return res.sendStatus(404);
    return res.set({
      "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    }).send(asset.data);
  } catch (error) {
    return mapError(res, error);
  }
}
