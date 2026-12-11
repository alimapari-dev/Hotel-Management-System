import mongoose from "mongoose";
import BuffetMenu, {
  DINING_SERVICES,
  DISH_DIETARY_LABELS,
} from "../models/BuffetMenu.js";
import MealPreorder from "../models/MealPreorder.js";
import Room from "../models/Room.js";
import Stay from "../models/Stay.js";
import { recordActivity } from "../utils/activityFeed.js";
import {
  formatTime12h,
  getHotelNow,
  isValidDateYYYYMMDD,
  isValidTimeHHMM,
  timeToMinutes,
} from "../utils/hotelTime.js";

function emitPreorderEvent(io, eventName, preorder) {
  if (!io || !preorder) return;
  const stayId = String(preorder.stay?._id || preorder.stay);
  io.to("kitchen").emit(eventName, preorder);
  io.to(`stay:${stayId}`).emit(eventName, preorder);
}

function normalizeMenuPayload(body, fallbackUser = "") {
  const hotelNow = getHotelNow();
  const date =
    typeof body?.date === "string" && body.date.trim()
      ? body.date.trim()
      : hotelNow.date;
  if (!isValidDateYYYYMMDD(date)) {
    return { error: "Date must be YYYY-MM-DD." };
  }

  const service =
    typeof body?.service === "string" ? body.service.trim().toLowerCase() : "";
  if (!DINING_SERVICES.includes(service)) {
    return { error: "Service must be breakfast, lunch, or dinner." };
  }

  const serviceStartTime =
    typeof body?.serviceStartTime === "string" ? body.serviceStartTime.trim() : "";
  const serviceEndTime =
    typeof body?.serviceEndTime === "string" ? body.serviceEndTime.trim() : "";
  const preorderCutoffTime =
    typeof body?.preorderCutoffTime === "string"
      ? body.preorderCutoffTime.trim()
      : "";

  if (
    !isValidTimeHHMM(serviceStartTime) ||
    !isValidTimeHHMM(serviceEndTime) ||
    !isValidTimeHHMM(preorderCutoffTime)
  ) {
    return { error: "Times must use HH:MM 24-hour format." };
  }

  const startMin = timeToMinutes(serviceStartTime);
  const endMin = timeToMinutes(serviceEndTime);
  const cutoffMin = timeToMinutes(preorderCutoffTime);
  if (endMin <= startMin) {
    return { error: "Service end time must be after start time." };
  }
  if (cutoffMin > endMin) {
    return { error: "Preorder cutoff cannot be after service end time." };
  }

  const rawSlots = Array.isArray(body?.availableSlots) ? body.availableSlots : [];
  const slotSet = new Set();
  for (const s of rawSlots) {
    const trimmed = typeof s === "string" ? s.trim() : "";
    if (!isValidTimeHHMM(trimmed)) {
      return { error: `Invalid arrival slot "${trimmed}". Use HH:MM.` };
    }
    const slotMin = timeToMinutes(trimmed);
    if (slotMin < startMin || slotMin > endMin) {
      return {
        error: `Arrival slot ${trimmed} must be within service hours (${serviceStartTime}–${serviceEndTime}).`,
      };
    }
    slotSet.add(trimmed);
  }
  const availableSlots = Array.from(slotSet).sort(
    (a, b) => timeToMinutes(a) - timeToMinutes(b),
  );

  if (availableSlots.length === 0) {
    return { error: "Provide at least one arrival slot." };
  }

  const rawDishes = Array.isArray(body?.dishes) ? body.dishes : [];
  const dishes = [];
  for (const item of rawDishes) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (!name) {
      return { error: "Every dish must have a name." };
    }
    const dietary = DISH_DIETARY_LABELS.includes(item?.dietary)
      ? item.dietary
      : "veg";
    const description =
      typeof item?.description === "string" ? item.description.trim() : "";
    const allergens =
      typeof item?.allergens === "string" ? item.allergens.trim() : "";

    dishes.push({
      ...(item?._id && mongoose.isValidObjectId(item._id) ? { _id: item._id } : {}),
      name,
      dietary,
      description,
      allergens,
    });
  }

  const published = body?.published !== undefined ? Boolean(body.published) : false;

  return {
    data: {
      date,
      service,
      serviceStartTime,
      serviceEndTime,
      preorderCutoffTime,
      availableSlots,
      dishes,
      published,
      publishedAt: published ? new Date() : null,
      updatedBy: fallbackUser,
    },
  };
}

export async function listMenus(req, res) {
  try {
    const hotelNow = getHotelNow();
    const date =
      typeof req.query?.date === "string" && isValidDateYYYYMMDD(req.query.date)
        ? req.query.date.trim()
        : hotelNow.date;

    const isKitchenStaff =
      req.user && (req.user.role === "chef" || req.user.role === "admin");

    const filter = { date };
    if (!isKitchenStaff) {
      filter.published = true;
    }

    const menus = await BuffetMenu.find(filter).lean();
    const ordered = DINING_SERVICES.map((svc) =>
      menus.find((m) => m.service === svc) || null,
    ).filter(Boolean);

    return res.json({ hotelNow, date, menus: ordered });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not load buffet menus." });
  }
}

export async function upsertMenu(req, res) {
  const { error, data } = normalizeMenuPayload(req.body, req.user?.name || "Chef");
  if (error) {
    return res.status(400).json({ error });
  }

  try {
    const existing = await BuffetMenu.findOne({
      date: data.date,
      service: data.service,
    });

    const updateDoc = {
      ...data,
      publishedAt: data.published
        ? existing?.publishedAt || new Date()
        : null,
    };

    const menu = await BuffetMenu.findOneAndUpdate(
      { date: data.date, service: data.service },
      updateDoc,
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );

    const io = req.app.get("io");
    if (io) {
      io.emit("dining:menu_updated", menu);
    }
    if (data.published) {
      recordActivity(io, {
        type: "dining_menu",
        message: `${data.service.toUpperCase()} buffet menu published for ${data.date}`,
      });
    }

    return res.json(menu);
  } catch (err) {
    return res
      .status(400)
      .json({ error: err.message || "Could not save buffet menu." });
  }
}

export async function togglePublishMenu(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid menu id." });
  }

  try {
    const menu = await BuffetMenu.findById(id);
    if (!menu) {
      return res.status(404).json({ error: "Menu not found." });
    }

    const nextPublished =
      req.body?.published !== undefined ? Boolean(req.body.published) : !menu.published;
    menu.published = nextPublished;
    menu.publishedAt = nextPublished ? new Date() : null;
    menu.updatedBy = req.user?.name || "Chef";
    await menu.save();

    const io = req.app.get("io");
    if (io) {
      io.emit("dining:menu_updated", menu);
    }
    recordActivity(io, {
      type: "dining_menu",
      message: `${menu.service.toUpperCase()} menu ${nextPublished ? "published" : "unpublished"}`,
    });

    return res.json(menu);
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Failed to update menu publish status." });
  }
}

export async function getGuestDiningOverview(req, res) {
  try {
    const hotelNow = getHotelNow();
    const stay = await Stay.findOne({
      _id: req.user.stayId,
      active: true,
    }).populate("room", "name floor");

    if (!stay || !stay.room) {
      return res.status(401).json({
        error: "Your stay has ended. Access code is no longer active.",
      });
    }

    const [menus, preorders] = await Promise.all([
      BuffetMenu.find({ date: hotelNow.date, published: true }).lean(),
      MealPreorder.find({ stay: stay._id }).sort({ createdAt: -1 }).lean(),
    ]);

    return res.json({
      hotelNow,
      stay: {
        _id: stay._id,
        guestName: stay.guestName,
        roomId: stay.room._id,
        roomName: stay.room.name,
        floor: stay.room.floor,
      },
      menus,
      preorders,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not load guest dining." });
  }
}

export async function listMyPreorders(req, res) {
  try {
    const preorders = await MealPreorder.find({ stay: req.user.stayId })
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ hotelNow: getHotelNow(), preorders });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not load your preorders." });
  }
}

export async function listKitchenPreorders(req, res) {
  try {
    const hotelNow = getHotelNow();
    const date =
      typeof req.query?.date === "string" && isValidDateYYYYMMDD(req.query.date)
        ? req.query.date.trim()
        : hotelNow.date;

    const filter = { date };
    if (req.query?.service && DINING_SERVICES.includes(req.query.service)) {
      filter.service = req.query.service;
    }

    const preorders = await MealPreorder.find(filter)
      .sort({ requestedTime: 1, createdAt: 1 })
      .lean();

    return res.json({ hotelNow, date, preorders });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not load kitchen preorders." });
  }
}

export async function getPreorderById(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid preorder id." });
  }

  try {
    const preorder = await MealPreorder.findById(id).lean();
    if (!preorder) {
      return res.status(404).json({ error: "Preorder not found." });
    }

    if (req.user.role === "guest_stay") {
      if (String(preorder.stay) !== String(req.user.stayId)) {
        return res
          .status(403)
          .json({ error: "Access denied: you can only view your own preorders." });
      }
      return res.json(preorder);
    }

    if (req.user.role === "chef" || req.user.role === "admin") {
      return res.json(preorder);
    }

    return res.status(403).json({ error: "Access denied for your role." });
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not load preorder." });
  }
}

export async function createPreorder(req, res) {
  const hotelNow = getHotelNow();
  const service =
    typeof req.body?.service === "string" ? req.body.service.trim().toLowerCase() : "";
  const date =
    typeof req.body?.date === "string" && req.body.date.trim()
      ? req.body.date.trim()
      : hotelNow.date;
  const requestedTime =
    typeof req.body?.requestedTime === "string" ? req.body.requestedTime.trim() : "";
  const requestType = req.body?.requestType === "custom" ? "custom" : "dish";
  const dishId = typeof req.body?.dishId === "string" ? req.body.dishId.trim() : "";
  const customRequestText =
    typeof req.body?.customRequestText === "string"
      ? req.body.customRequestText.trim()
      : "";
  const dietaryNotes =
    typeof req.body?.dietaryNotes === "string" ? req.body.dietaryNotes.trim() : "";
  const servings = Number(req.body?.servings ?? 1);

  if (!DINING_SERVICES.includes(service)) {
    return res.status(400).json({ error: "Select breakfast, lunch, or dinner." });
  }
  if (!isValidDateYYYYMMDD(date)) {
    return res.status(400).json({ error: "Invalid menu date." });
  }
  if (!Number.isInteger(servings) || servings < 1 || servings > 20) {
    return res.status(400).json({ error: "Servings must be between 1 and 20." });
  }
  if (!isValidTimeHHMM(requestedTime)) {
    return res.status(400).json({ error: "Select a valid arrival time." });
  }

  try {
    const stay = await Stay.findOne({ _id: req.user.stayId, active: true });
    if (!stay) {
      return res.status(401).json({
        error: "Your stay has ended. Access code is no longer active.",
      });
    }

    const room = await Room.findById(stay.room);
    if (!room) {
      return res.status(404).json({ error: "Assigned room not found." });
    }

    const menu = await BuffetMenu.findOne({ date, service });
    if (!menu || !menu.published) {
      return res.status(400).json({
        error: `The ${service} menu is not published yet.`,
      });
    }

    if (menu.date < hotelNow.date) {
      return res.status(400).json({ error: "Preorders for past dates are closed." });
    }

    const cutoffMin = timeToMinutes(menu.preorderCutoffTime);
    const reqMin = timeToMinutes(requestedTime);
    const startMin = timeToMinutes(menu.serviceStartTime);
    const endMin = timeToMinutes(menu.serviceEndTime);

    if (menu.date === hotelNow.date && hotelNow.minutes > cutoffMin) {
      return res.status(400).json({
        error: `Preorders for ${service} closed at ${formatTime12h(menu.preorderCutoffTime)}.`,
      });
    }

    if (!menu.availableSlots.includes(requestedTime)) {
      return res.status(400).json({
        error: "Selected arrival time is not an available slot on this menu.",
      });
    }

    if (reqMin < startMin || reqMin > endMin) {
      return res.status(400).json({
        error: "Requested time is outside service hours.",
      });
    }

    if (menu.date === hotelNow.date && reqMin < hotelNow.minutes) {
      return res.status(400).json({
        error: "Selected arrival time has already passed.",
      });
    }

    let dishSnapshot;
    if (requestType === "custom") {
      if (!customRequestText) {
        return res.status(400).json({ error: "Enter your custom meal request." });
      }
      dishSnapshot = {
        requestType: "custom",
        dishId: "",
        dishName: customRequestText,
        dishDietary: "custom",
        dishDescription: "",
        dishAllergens: "",
        customRequestText,
      };
    } else {
      const dish = menu.dishes.find((d) => String(d._id) === dishId);
      if (!dish) {
        return res.status(400).json({
          error: "Selected dish is not on this menu. Choose a dish or custom request.",
        });
      }
      dishSnapshot = {
        requestType: "dish",
        dishId: String(dish._id),
        dishName: dish.name,
        dishDietary: dish.dietary,
        dishDescription: dish.description || "",
        dishAllergens: dish.allergens || "",
        customRequestText: "",
      };
    }

    const created = await MealPreorder.create({
      menu: menu._id,
      stay: stay._id,
      room: room._id,
      date: menu.date,
      service: menu.service,
      roomName: room.name,
      guestName: stay.guestName,
      ...dishSnapshot,
      servings,
      dietaryNotes,
      requestedTime,
      status: "pending",
      requestedAt: new Date(),
    });

    const io = req.app.get("io");
    emitPreorderEvent(io, "dining:preorder_created", created);
    recordActivity(io, {
      type: "dining_preorder",
      roomId: room._id,
      message: `${room.name}: ${created.servings}x ${created.dishName} (${created.service} @ ${formatTime12h(created.requestedTime)})`,
    });

    return res.status(201).json(created);
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not create meal preorder." });
  }
}

export async function chefActionOnPreorder(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid preorder id." });
  }

  const action = typeof req.body?.action === "string" ? req.body.action.trim() : "";

  try {
    const order = await MealPreorder.findById(id);
    if (!order) {
      return res.status(404).json({ error: "Preorder not found." });
    }

    const now = new Date();

    if (action === "confirm") {
      if (order.status !== "pending" && order.status !== "suggested") {
        return res.status(400).json({
          error: `Cannot confirm an order that is ${order.status}.`,
        });
      }
      order.status = "confirmed";
      order.confirmedTime = order.requestedTime;
      order.confirmedAt = now;
    } else if (action === "suggest") {
      if (order.status !== "pending" && order.status !== "suggested") {
        return res.status(400).json({
          error: `Cannot suggest a new time when order is ${order.status}.`,
        });
      }
      const suggestedTime =
        typeof req.body?.suggestedTime === "string"
          ? req.body.suggestedTime.trim()
          : "";
      if (!isValidTimeHHMM(suggestedTime)) {
        return res.status(400).json({ error: "Select a valid suggested time." });
      }
      const menu = await BuffetMenu.findById(order.menu).lean();
      if (menu && !menu.availableSlots.includes(suggestedTime)) {
        return res.status(400).json({
          error: "Suggested time must be an available slot on the menu.",
        });
      }
      const hotelNow = getHotelNow();
      if (
        order.date === hotelNow.date &&
        timeToMinutes(suggestedTime) < hotelNow.minutes
      ) {
        return res.status(400).json({
          error: "Suggested time cannot be in the past.",
        });
      }
      order.status = "suggested";
      order.suggestedTime = suggestedTime;
      order.suggestedAt = now;
    } else if (action === "decline") {
      if (order.status === "served" || order.status === "declined") {
        return res.status(400).json({
          error: `Cannot decline an order that is already ${order.status}.`,
        });
      }
      const reason =
        typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (!reason) {
        return res.status(400).json({ error: "Provide a reason for declining." });
      }
      order.status = "declined";
      order.declineReason = reason;
      order.declinedAt = now;
    } else if (action === "advance") {
      const nextMap = {
        confirmed: "preparing",
        preparing: "ready",
        ready: "served",
      };
      const nextStatus = nextMap[order.status];
      if (!nextStatus) {
        return res.status(400).json({
          error: `Cannot advance order from "${order.status}". Confirm it first.`,
        });
      }
      order.status = nextStatus;
      if (nextStatus === "preparing") order.preparingAt = now;
      if (nextStatus === "ready") order.readyAt = now;
      if (nextStatus === "served") order.servedAt = now;
    } else {
      return res.status(400).json({ error: "Invalid kitchen action." });
    }

    await order.save();

    const io = req.app.get("io");
    emitPreorderEvent(io, "dining:preorder_updated", order);
    recordActivity(io, {
      type: "dining_status",
      roomId: order.room,
      message: `${order.roomName}: ${order.dishName} is now ${order.status}`,
    });

    return res.json(order);
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not update preorder." });
  }
}

export async function respondToSuggestedTime(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid preorder id." });
  }

  try {
    const order = await MealPreorder.findById(id);
    if (!order) {
      return res.status(404).json({ error: "Preorder not found." });
    }
    if (String(order.stay) !== String(req.user.stayId)) {
      return res
        .status(403)
        .json({ error: "Access denied: you can only respond to your own preorders." });
    }
    if (order.status !== "suggested") {
      return res.status(400).json({
        error: "No suggested time is awaiting your response.",
      });
    }

    const accept = Boolean(req.body?.accept);
    const now = new Date();

    if (accept) {
      order.status = "confirmed";
      order.confirmedTime = order.suggestedTime;
      order.confirmedAt = now;
    } else {
      order.status = "declined";
      order.declineReason = "Guest declined suggested arrival time.";
      order.declinedAt = now;
    }

    await order.save();

    const io = req.app.get("io");
    emitPreorderEvent(io, "dining:preorder_updated", order);
    recordActivity(io, {
      type: "dining_status",
      roomId: order.room,
      message: `${order.roomName}: guest ${accept ? "accepted" : "declined"} suggested time`,
    });

    return res.json(order);
  } catch (error) {
    return res
      .status(500)
      .json({ error: error.message || "Could not update preorder." });
  }
}
