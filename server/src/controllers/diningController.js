import mongoose from "mongoose";
import BuffetMenu, { DINING_SERVICES, DISH_DIETARY_LABELS } from "../models/BuffetMenu.js";
import MealPreorder from "../models/MealPreorder.js";
import Room from "../models/Room.js";
import { kitchenOrder, orderReference } from "../utils/diningOperations.js";
import { recordAudit } from "../utils/permissions.js";
import { recordActivity } from "../utils/activityFeed.js";
import { guestMenu, guestOrder } from "../utils/guestResponses.js";
import { emitStayEvent } from "../utils/socketEmitter.js";
import { getHotelDiningContext, isValidDateYYYYMMDD, isValidTimeHHMM } from "../utils/hotelTime.js";

const kitchenRole = (user) => ["chef", "admin", "super_admin"].includes(user?.role);
const trimmed = (value) => typeof value === "string" ? value.trim() : "";

function conflict(res, error) {
  if (error.name === "VersionError" || error.code === 11000) {
    return res.status(409).json({ error: "This record changed. Refresh and try again." });
  }
  return res.status(500).json({ error: "Could not complete the dining request." });
}

function safeDishImage(value) {
  if (!value) return true;
  if (value.startsWith("/assets/") && !value.includes("\\")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function menuFields(menu) {
  const { serviceStartTime, serviceEndTime, preorderCutoffTime, orderingStartTime = "", orderingWindows = [],
    availableSlots, dishes, allowCustom = true } = menu;
  return { serviceStartTime, serviceEndTime, preorderCutoffTime, orderingStartTime,
    orderingWindows: orderingWindows.map(({ start, end }) => ({ start, end })), availableSlots, dishes, allowCustom };
}

function comparable(menu) {
  const fields = menuFields(menu);
  fields.dishes = fields.dishes.map((dish) => ({
    name: dish.name, dietary: dish.dietary, description: dish.description || "",
    allergens: dish.allergens || "", imageUrl: dish.imageUrl || "", available: dish.available !== false,
    dietaryTags: Array.from(dish.dietaryTags || []),
  }));
  return JSON.stringify(fields);
}

function normalizeMenu(body, hotelNow) {
  const date = trimmed(body?.date) || hotelNow.date;
  const service = trimmed(body?.service).toLowerCase();
  if (!isValidDateYYYYMMDD(date) || !DINING_SERVICES.includes(service)) {
    return { error: "Select a valid menu date and service." };
  }
  const serviceStartTime = trimmed(body.serviceStartTime);
  const serviceEndTime = trimmed(body.serviceEndTime);
  const preorderCutoffTime = trimmed(body.preorderCutoffTime);
  let orderingStartTime = trimmed(body.orderingStartTime);
  const orderingWindows = [];
  if (![serviceStartTime, serviceEndTime, preorderCutoffTime].every(isValidTimeHHMM) ||
    serviceEndTime <= serviceStartTime || preorderCutoffTime > serviceEndTime) {
    return { error: "Enter valid service hours and an ordering cutoff at or before service ends." };
  }
  if (service === "outside" && body.orderingWindows !== undefined) {
    if (!Array.isArray(body.orderingWindows) || body.orderingWindows.length > 12) {
      return { error: "Use up to 12 outside-service ordering windows per day." };
    }
    for (const window of body.orderingWindows) {
      const { start, end } = window || {};
      if (!isValidTimeHHMM(start) || !isValidTimeHHMM(end) || end <= start || end > preorderCutoffTime) {
        return { error: "Set each outside-service window before or at the ordering cutoff." };
      }
      orderingWindows.push({ start, end });
    }
    orderingWindows.sort((left, right) => left.start.localeCompare(right.start));
    if (orderingWindows.some((window, index) => index > 0 && window.start < orderingWindows[index - 1].end)) {
      return { error: "Outside-service ordering windows cannot overlap." };
    }
    if (orderingWindows.length) orderingStartTime = orderingWindows[0].start;
  }
  if ((service === "outside" || orderingStartTime) &&
    (!isValidTimeHHMM(orderingStartTime) || orderingStartTime >= preorderCutoffTime)) {
    return { error: "Ordering must open before the cutoff. Outside-service ordering requires an opening time." };
  }

  const slots = body.availableSlots;
  if (!Array.isArray(slots) || !slots.length || slots.some((slot) =>
    !isValidTimeHHMM(slot) || slot < serviceStartTime || slot > serviceEndTime)) {
    return { error: "Enter at least one valid arrival slot within service hours." };
  }
  const dishes = [];
  const seen = new Set();
  if (!Array.isArray(body.dishes) || body.dishes.length > 100) {
    return { error: "A menu can contain up to 100 dishes." };
  }
  for (const item of body.dishes) {
    const name = trimmed(item?.name);
    const imageUrl = trimmed(item?.imageUrl);
    const description = trimmed(item?.description);
    const allergens = trimmed(item?.allergens);
    if (!name || name.length > 120 || description.length > 1200 || allergens.length > 500 ||
      imageUrl.length > 2048 || !safeDishImage(imageUrl)) {
      return { error: "Check dish names, descriptions, allergen information, and HTTPS image links." };
    }
    const id = mongoose.isValidObjectId(item._id) && !seen.has(String(item._id)) ? item._id : null;
    if (id) seen.add(String(id));
    dishes.push({
      ...(id ? { _id: id } : {}), name, imageUrl, description, allergens,
      dietary: DISH_DIETARY_LABELS.includes(item.dietary) ? item.dietary : "veg",
      available: item.available !== false,
      dietaryTags: Array.isArray(item.dietaryTags)
        ? [...new Set(item.dietaryTags.map(trimmed).filter(Boolean))].slice(0, 20).map((tag) => tag.slice(0, 60))
        : [],
    });
  }

  return { date, service, fields: {
    serviceStartTime, serviceEndTime, preorderCutoffTime, orderingStartTime, orderingWindows,
    availableSlots: [...new Set(slots)].sort(), dishes, allowCustom: body.allowCustom !== false,
  } };
}

function kitchenMenu(menu) {
  const data = typeof menu.toObject === "function" ? menu.toObject() : menu;
  return { ...data, ...(data.draft || {}), hasDraft: Boolean(data.draft) || !data.published,
    publishedSlots: data.published ? data.availableSlots : [] };
}

function publish(menu, fields) {
  const alreadyPublished = menu.published;
  const changed = !alreadyPublished || comparable(menu) !== comparable(fields);
  if (changed) {
    menu.set(fields);
    menu.publications.push({ kind: alreadyPublished ? "updated" : "published", timestamp: new Date() });
  }
  if (!alreadyPublished) menu.publishedAt = new Date();
  menu.published = true;
  menu.draft = undefined;
  return changed;
}

function menuEvent(req, menu, publicChange, hotelNow) {
  const io = req.app.get("io");
  io?.to("kitchen").emit("dining:menu_updated", kitchenMenu(menu));
  if (publicChange && menu.date === hotelNow.date) {
    io?.to("active-guests").emit("guest:menu_changed");
  }
}

export async function listMenus(req, res) {
  try {
    const { hotelNow, allowCustom } = await getHotelDiningContext();
    const date = req.query.date || hotelNow.date;
    if (!isValidDateYYYYMMDD(date)) return res.status(400).json({ error: "Invalid menu date." });
    const staff = kitchenRole(req.user);
    const menus = await BuffetMenu.find(staff ? { date } : { date, published: true }).lean();
    const ordered = DINING_SERVICES.map((service) => menus.find((menu) => menu.service === service)).filter(Boolean);
    return res.json({ hotelNow, date, menus: ordered.map((menu) =>
      staff ? kitchenMenu(menu) : { ...guestMenu(menu), allowCustom: allowCustom && menu.allowCustom !== false }) });
  } catch (error) {
    return conflict(res, error);
  }
}

export async function upsertMenu(req, res) {
  try {
    const { hotelNow } = await getHotelDiningContext();
    const { date, service, fields, error } = normalizeMenu(req.body, hotelNow);
    if (error) return res.status(400).json({ error });
    let menu = await BuffetMenu.findOne({ date, service });
    if (req.body.version !== undefined && req.body.version !== (menu ? menu.__v ?? 0 : null)) {
      return res.status(409).json({ error: "The menu changed. Reload it before saving." });
    }
    if (!menu) menu = new BuffetMenu({ date, service, ...fields });
    let publicChange = false;
    if (req.body.published === true) publicChange = publish(menu, fields);
    else if (menu.published) menu.draft = fields;
    else menu.set(fields);
    menu.updatedBy = req.user.name;

    await menu.save();
    menuEvent(req, menu, publicChange, hotelNow);
    return res.json(kitchenMenu(menu));
  } catch (error) {
    return conflict(res, error);
  }
}

export async function togglePublishMenu(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid menu id." });
  try {
    const menu = await BuffetMenu.findById(req.params.id);
    if (!menu) return res.status(404).json({ error: "Menu not found." });
    if (req.body?.version !== undefined && req.body.version !== menu.__v) {
      return res.status(409).json({ error: "The menu changed. Reload it before publishing." });
    }
    const next = typeof req.body?.published === "boolean" ? req.body.published : !menu.published;
    let publicChange;
    if (next) {
      publicChange = publish(menu, menuFields(menu.draft || menu));
    } else {
      publicChange = menu.published;
      menu.published = false;
      menu.publishedAt = null;
      if (menu.draft) {
        menu.set(menuFields(menu.draft));
        menu.draft = undefined;
      }
    }
    menu.updatedBy = req.user.name;
    await menu.save();
    const { hotelNow } = await getHotelDiningContext();
    menuEvent(req, menu, publicChange, hotelNow);
    return res.json(kitchenMenu(menu));
  } catch (error) {
    return conflict(res, error);
  }
}

const ownOrders = (stay) => MealPreorder.find({ stay }).sort({ createdAt: -1 }).lean();

export async function getGuestDiningOverview(req, res) {
  try {
    const { hotelNow, allowCustom } = await getHotelDiningContext();
    const [room, menus, preorders] = await Promise.all([
      Room.findById(req.user.roomId).select("name floor").lean(),
      BuffetMenu.find({ date: hotelNow.date, published: true }).lean(),
      ownOrders(req.user.stayId),
    ]);
    if (!room) return res.status(404).json({ error: "Assigned room not found." });
    return res.json({
      hotelNow,
      stay: { _id: req.user.stayId, guestName: req.user.name, roomId: room._id, roomName: room.name, floor: room.floor },
      menus: menus.map((menu) => ({ ...guestMenu(menu), allowCustom: allowCustom && menu.allowCustom !== false })),
      preorders: preorders.map(guestOrder),
    });
  } catch (error) {
    return conflict(res, error);
  }
}

export async function listMyPreorders(req, res) {
  try {
    const [{ hotelNow }, preorders] = await Promise.all([getHotelDiningContext(), ownOrders(req.user.stayId)]);
    return res.json({ hotelNow, preorders: preorders.map(guestOrder) });
  } catch (error) {
    return conflict(res, error);
  }
}

export async function listKitchenPreorders(req, res) {
  try {
    const { hotelNow } = await getHotelDiningContext();
    const date = req.query.date || hotelNow.date;
    if (!isValidDateYYYYMMDD(date)) return res.status(400).json({ error: "Invalid menu date." });
    const filter = { date };
    if (DINING_SERVICES.includes(req.query.service)) filter.service = req.query.service;
    const preorders = await MealPreorder.find(filter).sort({ requestedTime: 1, createdAt: 1 }).lean();
    return res.json({ hotelNow, date, preorders: preorders.map((order) => kitchenOrder(order, hotelNow.timezoneOffsetMinutes)) });
  } catch (error) {
    return conflict(res, error);
  }
}

export async function getPreorderById(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid preorder id." });
  try {
    const guest = req.user.role === "guest_stay";
    if (!guest && !kitchenRole(req.user)) return res.status(403).json({ error: "Access denied." });
    const order = await MealPreorder.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ error: "Preorder not found." });
    if (guest && String(order.stay) !== req.user.stayId) return res.status(403).json({ error: "Access denied." });
    if (guest) return res.json(guestOrder(order));
    const { hotelNow } = await getHotelDiningContext();
    return res.json(kitchenOrder(order, hotelNow.timezoneOffsetMinutes));
  } catch (error) {
    return conflict(res, error);
  }
}

function slotError(menu, slot, now, submission = false) {
  if (!menu?.published) return "The menu is currently unpublished.";
  if (menu.date < now.date || (menu.date === now.date && slot < now.time)) {
    return "The selected time has already passed.";
  }
  if (!menu.availableSlots.includes(slot) || slot < menu.serviceStartTime || slot > menu.serviceEndTime) {
    return "Choose an available time within service hours.";
  }
  const activeWindow = !menu.orderingWindows?.length || menu.orderingWindows.some(({ start, end }) =>
    now.time >= start && now.time <= end);
  if (submission && menu.service === "outside" && (menu.date !== now.date ||
    !isValidTimeHHMM(menu.orderingStartTime) || now.time < menu.orderingStartTime || !activeWindow)) {
    return "Outside-service ordering is available only during the published ordering window.";
  }
  if (submission && menu.date === now.date && (now.time < (menu.orderingStartTime || "") || now.time > menu.preorderCutoffTime)) {
    return "Ordering is closed. Check the hours for this service.";
  }
  return "";
}

async function emitOrder(req, order, offset, created = false) {
  const io = req.app.get("io");
  const event = created ? "dining:preorder_created" : "dining:preorder_updated";
  const kitchen = kitchenOrder(order, offset);
  io?.to("kitchen").emit(event, kitchen);
  emitStayEvent(io, order.stay, event, guestOrder(order));
  await recordActivity(io, {
    type: created ? "dining_preorder" : "dining_status", roomId: order.room, orderId: order.id,
    message: orderReference(order) + " · " + order.status,
  });
  return kitchen;
}

export async function createPreorder(req, res) {
  const body = req.body || {};
  const service = trimmed(body.service).toLowerCase();
  const requestedTime = trimmed(body.requestedTime);
  const requestType = body.requestType ?? "dish";
  const customRequestText = trimmed(body.customRequestText);
  const dietaryNotes = trimmed(body.dietaryNotes);
  const allergyInfo = trimmed(body.allergyInfo);
  const servings = Number(body.servings ?? 1);
  const submissionKey = body.submissionKey;
  if ((body.stayId && body.stayId !== req.user.stayId) || (body.roomId && body.roomId !== req.user.roomId)) {
    return res.status(403).json({ error: "You can only order for your own stay." });
  }
  if (!DINING_SERVICES.includes(service) || !isValidTimeHHMM(requestedTime) ||
    !["dish", "custom"].includes(requestType) || !Number.isInteger(servings) || servings < 1 || servings > 20 ||
    [customRequestText, dietaryNotes, allergyInfo].some((value) => value.length > 1000) ||
    (submissionKey !== undefined && (typeof submissionKey !== "string" || !/^[a-zA-Z0-9-]{16,100}$/.test(submissionKey)))) {
    return res.status(400).json({ error: "Check your meal, arrival time, servings (1–20), and instructions." });
  }

  const stay = req.user.stayId;
  try {
    if (submissionKey) {
      const retry = await MealPreorder.findOne({ stay, submissionKey });
      if (retry) return res.json(guestOrder(retry));
    }
    const { hotelNow, allowCustom } = await getHotelDiningContext();
    const date = trimmed(body.date) || hotelNow.date;
    if (!isValidDateYYYYMMDD(date)) return res.status(400).json({ error: "Invalid menu date." });
    const [room, menu] = await Promise.all([
      Room.findById(req.user.roomId).select("name").lean(), BuffetMenu.findOne({ date, service }).lean(),
    ]);
    if (!room) return res.status(404).json({ error: "Assigned room not found." });
    const error = slotError(menu, requestedTime, hotelNow, true);
    if (error) return res.status(400).json({ error });

    const custom = requestType === "custom";
    if (custom && (!allowCustom || menu.allowCustom === false || !customRequestText)) {
      return res.status(400).json({ error: "Custom requests are unavailable for this menu or missing instructions." });
    }
    const dish = custom ? null : menu.dishes.find((item) => String(item._id) === body.dishId);
    if (!custom && (!dish || dish.available === false)) {
      return res.status(400).json({ error: "This dish is no longer available. Choose another dish." });
    }

    const created = await MealPreorder.create({
      menu: menu._id, stay, room: room._id, date, service, roomName: room.name, guestName: req.user.name,
      requestType, dishId: dish ? String(dish._id) : "", dishName: dish?.name || customRequestText,
      dishDietary: dish?.dietary || "custom", dishDescription: dish?.description, dishAllergens: dish?.allergens,
      customRequestText, servings, dietaryNotes, allergyInfo, requestedTime, submissionKey,
    });

    await emitOrder(req, created, hotelNow.timezoneOffsetMinutes, true);
    return res.status(201).json(guestOrder(created));
  } catch (error) {
    if (submissionKey && error.code === 11000) {
      const retry = await MealPreorder.findOne({ stay, submissionKey });
      if (retry) return res.json(guestOrder(retry));
    }
    return conflict(res, error);
  }
}

const progression = { confirmed: "preparing", preparing: "ready", ready: "served" };

async function saveProgress(req, order, status, { time, reason, response } = {}) {
  const timestamp = new Date();
  order.status = status;
  order[status + "At"] = timestamp;
  if (status === "suggested") order.suggestedTime = time;
  if (status === "confirmed") order.confirmedTime = time;
  if (status === "declined") order.declineReason = reason;
  order.guestEvents.push({ status, timestamp, time, reason, response, actorRole: req.user.role });
  await order.save();
  const { hotelNow } = await getHotelDiningContext();
  const [view] = await Promise.all([
    emitOrder(req, order, hotelNow.timezoneOffsetMinutes),
    recordAudit({ req, actionType: "DINING_" + status.toUpperCase(), resourceType: "MealPreorder", resourceId: order._id,
      summary: orderReference(order) + " · " + status, details: { status, time, response } }),
  ]);
  return view;
}

async function validateFulfillment(order, time) {
  const [{ hotelNow }, menu] = await Promise.all([getHotelDiningContext(), BuffetMenu.findById(order.menu).lean()]);
  return slotError(menu, time, hotelNow);
}

export async function chefActionOnPreorder(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid preorder id." });
  const body = req.body || {};
  try {
    const order = await MealPreorder.findById(req.params.id);
    if (!order) return res.status(404).json({ error: "Preorder not found." });
    if ((body.version !== undefined && body.version !== order.__v) ||
      (body.expectedStatus && body.expectedStatus !== order.status)) {
      return res.status(409).json({ error: "This order has changed. Refresh the queue." });
    }
    let view;
    if (body.action === "advance" && progression[order.status]) {
      view = await saveProgress(req, order, progression[order.status]);
    } else if (body.action === "decline" && !["served", "declined"].includes(order.status)) {
      const reason = trimmed(body.reason);
      if (!reason || reason.length > 1000) return res.status(400).json({ error: "Enter a reason for declining." });
      view = await saveProgress(req, order, "declined", { reason });
    } else if ((body.action === "confirm" && order.status === "pending") ||
      (body.action === "suggest" && ["pending", "suggested"].includes(order.status))) {
      const time = body.action === "confirm" ? order.requestedTime : trimmed(body.suggestedTime);
      if (!isValidTimeHHMM(time)) return res.status(400).json({ error: "Select a valid arrival time." });
      const error = await validateFulfillment(order, time);
      if (error) return res.status(400).json({ error });
      if (order.allergyInfo && !order.allergyConfirmed && body.allergyConfirmed !== true) {
        return res.status(400).json({ error: "Review and acknowledge the guest’s allergy information first." });
      }
      if (order.allergyInfo) order.allergyConfirmed = true;
      if (body.action !== "suggest" || order.status !== "suggested" || order.suggestedTime !== time) {
        view = await saveProgress(req, order, body.action === "confirm" ? "confirmed" : "suggested", { time });
      }
    } else {
      return res.status(409).json({ error: "That action is unavailable for the current order status." });
    }
    if (!view) {
      const { hotelNow } = await getHotelDiningContext();
      view = kitchenOrder(order, hotelNow.timezoneOffsetMinutes);
    }
    return res.json(view);
  } catch (error) {
    return conflict(res, error);
  }
}

export async function respondToSuggestedTime(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid preorder id." });
  const { accept, suggestedTime, suggestedAt } = req.body || {};
  if (typeof accept !== "boolean") return res.status(400).json({ error: "Accept or decline the proposed time." });
  try {
    const order = await MealPreorder.findById(req.params.id);
    if (!order) return res.status(404).json({ error: "Preorder not found." });
    if (String(order.stay) !== req.user.stayId) return res.status(403).json({ error: "Access denied." });
    if (order.status !== "suggested" || (suggestedTime !== undefined && order.suggestedTime !== suggestedTime) ||
      (suggestedAt !== undefined && order.suggestedAt?.toISOString() !== suggestedAt)) {
      return res.status(409).json({ error: "The proposed time has changed. Refresh your orders." });
    }
    if (accept) {
      const error = await validateFulfillment(order, order.suggestedTime);
      if (error) return res.status(400).json({ error });
      await saveProgress(req, order, "confirmed", { time: order.suggestedTime, response: "accepted" });
    } else {
      await saveProgress(req, order, "declined", { time: order.suggestedTime, reason: "Guest declined the proposed arrival time.", response: "declined" });
    }
    return res.json(guestOrder(order));
  } catch (error) {
    return conflict(res, error);
  }
}
