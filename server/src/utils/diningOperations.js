import { isValidDateYYYYMMDD, isValidTimeHHMM } from "./hotelTime.js";

export function diningTiming(order, offset, now = Date.now()) {
  const slot = order.confirmedTime || order.requestedTime;
  const valid = isValidDateYYYYMMDD(order.date) && isValidTimeHHMM(slot);
  const utc = valid ? Date.parse(order.date + "T" + slot + ":00Z") - offset * 60000 : NaN;
  const dueAt = Number.isFinite(utc) ? new Date(utc) : null;
  const end = order.status === "served" ? new Date(order.servedAt || now).getTime() : now;
  const delayMs = dueAt && order.status !== "declined" ? Math.max(0, end - utc) : 0;
  return { dueAt, delayMs, timeBasis: order.confirmedTime ? "confirmed" : "requested" };
}

export const orderReference = (order) => "ORD-" + String(order._id).slice(-12).toUpperCase();

export function kitchenOrder(order, offset) {
  const {
    _id, __v, room, roomName, guestName, date, service, requestType, dishName, customRequestText, servings,
    dishDietary, dishAllergens, dietaryNotes, allergyInfo, allergyConfirmed, status, declineReason,
    requestedTime, suggestedTime, confirmedTime, requestedAt, suggestedAt, confirmedAt, preparingAt, readyAt,
    servedAt, declinedAt, guestEvents,
  } = order;
  const responses = (guestEvents || []).map((event, index, events) => {
    const previous = events[index - 1];
    const response = event.response || (previous?.status === "suggested" && event.status === "confirmed" ? "accepted" :
      (["Guest declined suggested arrival time.", "Guest declined the proposed arrival time."].includes(event.reason) ? "declined" : undefined));
    return { status: event.status, time: event.time, timestamp: event.timestamp, actorRole: event.actorRole, response, reason: event.reason };
  });
  return {
    _id, __v, reference: orderReference(order), room, roomName, guestName, date, service, requestType, dishName,
    customRequestText, servings, dishDietary, dishAllergens, dietaryNotes, allergyInfo, allergyConfirmed,
    status, declineReason, requestedTime, suggestedTime, confirmedTime, requestedAt, suggestedAt, confirmedAt,
    preparingAt, readyAt, servedAt, declinedAt, timeline: responses, ...diningTiming(order, offset),
  };
}
