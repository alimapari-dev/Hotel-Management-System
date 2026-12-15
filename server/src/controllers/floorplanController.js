import mongoose from "mongoose";
import FloorPlanLayout from "../models/FloorPlanLayout.js";
import { buildingExists, buildingFilter } from "../models/Building.js";
import Room from "../models/Room.js";
import {
  analyzeFloorplanImage,
  generateSampleFloorplanPngs,
} from "../services/floorplanAnalyzer.js";
import { recordActivity } from "../utils/activityFeed.js";
import { recordAudit } from "../utils/permissions.js";

export async function getSampleFloorplans(_req, res) {
  try {
    const samples = await generateSampleFloorplanPngs();
    return res.json({ samples });
  } catch (error) {
    return res.status(500).json({
      error: error.message || "Could not generate sample floor plans.",
    });
  }
}

export async function analyzeFloorplans(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    return res.status(400).json({ error: "Upload at least one floor plan image." });
  }

  let floors = [];
  try {
    floors = req.body?.floors ? JSON.parse(req.body.floors) : [];
  } catch {
    floors = [];
  }

  let pdfTextByIndex = [];
  try {
    pdfTextByIndex = req.body?.pdfTextByIndex
      ? JSON.parse(req.body.pdfTextByIndex)
      : [];
  } catch {
    pdfTextByIndex = [];
  }

  try {
    const results = [];
    for (let i = 0; i < files.length; i += 1) {
      const floorNumber = Number(floors[i] ?? i + 1);
      const pdfTextItems = Array.isArray(pdfTextByIndex[i]) ? pdfTextByIndex[i] : [];
      const analyzed = await analyzeFloorplanImage(files[i].buffer, {
        floor: Number.isFinite(floorNumber) ? floorNumber : i + 1,
        pdfTextItems,
      });
      results.push(analyzed);
    }
    return res.json({ floors: results });
  } catch (error) {
    return res.status(500).json({
      error: error.message || "Failed to analyze floor plan.",
    });
  }
}

export async function commitFloorplanRooms(req, res) {
  const items = Array.isArray(req.body?.rooms) ? req.body.rooms : [];
  if (items.length === 0) {
    return res.status(400).json({ error: "No rooms to save." });
  }

  try {
    const { buildingId = "main" } = req.body;
    if (!await buildingExists(buildingId)) return res.status(400).json({ error: "Unknown building." });
    const scope = buildingFilter(buildingId);
    const ids = [...new Set(items.map(r => r?.linkedRoomId || r?._id).filter(Boolean))];
    if (ids.some(id => !mongoose.isObjectIdOrHexString(id)) ||
        (ids.length && await Room.countDocuments({ _id: { $in: ids }, ...scope }) !== ids.length)) {
      return res.status(409).json({ error: "A linked room is missing or belongs to another building. Reload the layout." });
    }
    const savedRooms = [];

    for (const item of items) {
      const name = typeof item?.name === "string" ? item.name.trim() : "";
      const floor = Number(item?.floor ?? 1);
      const kind = item?.kind === "corridor" ? "corridor" : "room";
      const wallHeight = Number(item?.wallHeight) > 0 ? Number(item.wallHeight) : 3;
      const points = Array.isArray(item?.points)
        ? item.points.map((pt) => ({ x: Number(pt.x), y: Number(pt.y) }))
        : [];
      const walls = Array.isArray(item?.walls)
        ? item.walls.map((w) => ({
            fromIndex: Number(w.fromIndex),
            toIndex: Number(w.toIndex),
            length: Number(w.length),
            type: w.type || "plain",
          }))
        : [];

      if (!name || points.length < 3) {
        return res.status(400).json({
          error: `Room "${name || "unnamed"}" must have a name and at least 3 points.`,
        });
      }

      const payload = {
        name,
        floor: Number.isFinite(floor) ? floor : 1,
        kind,
        wallHeight,
        points,
        walls,
        uncertain: Boolean(item?.uncertain),
        uncertaintyReason: typeof item?.uncertaintyReason === "string" ? item.uncertaintyReason : "",
      };

      let saved;
      const targetId = item?.linkedRoomId || item?._id;
      if (targetId && mongoose.isValidObjectId(targetId)) {
        const filter = { _id: targetId, ...scope };
        // Only the floor editor moves furniture with its room. Never overwrite live
        // condition reports or apply coordinates to a changed list of amenities.
        if (req.body.updateAmenityPositions === true && Array.isArray(item.amenities)) {
          filter.amenities = { $size: item.amenities.length };
          item.amenities.forEach(({ type, x, y }, index) => {
            filter[`amenities.${index}.type`] = type;
            payload[`amenities.${index}.x`] = x;
            payload[`amenities.${index}.y`] = y;
          });
        }
        saved = await Room.findOneAndUpdate(filter, payload, {
          new: true,
          runValidators: true,
        });
        if (!saved) {
          return res.status(409).json({ error: `"${name}" changed. Reload the floor before saving again.` });
        }
      }

      if (!saved) {
        saved = await Room.create({
          ...payload,
          buildingId,
          amenities: Array.isArray(item?.amenities) ? item.amenities : [],
          status: item?.status || "ready",
        });
      }

      savedRooms.push(saved);
    }

    const floorsTouched = Array.from(
      new Set(savedRooms.map((r) => Number(r.floor ?? 1))),
    );
    for (const floorNum of floorsTouched) {
      await FloorPlanLayout.findOneAndUpdate(
        { floorNumber: floorNum },
        { [buildingId === "main" ? "$set" : "$setOnInsert"]: {
          floorNumber: floorNum,
          label: `Floor ${floorNum}`,
          published: true,
          publishedAt: new Date(),
          publishedBy: req.user?.name || "Super Admin",
          sourceType: "ai_hybrid",
        } },
        { upsert: true, new: true },
      );
    }

    await recordAudit({
      req,
      actionType: "LAYOUT_PUBLISHED",
      resourceType: "FloorPlanLayout",
      resourceId: floorsTouched.join(","),
      summary: `Published ${savedRooms.length} structures across Floor(s) ${floorsTouched.join(", ")}`,
    });

    const io = req.app.get("io");
    if (io) {
      io.to("management").emit("floorplan:updated", { count: savedRooms.length });
    }
    recordActivity(io, {
      type: "floorplan_imported",
      message: `Hotel map published (${savedRooms.length} structures saved)`,
    });

    return res.status(201).json({ rooms: savedRooms });
  } catch (error) {
    return res.status(400).json({
      error: error.message || "Failed to save floor plan layout.",
    });
  }
}
