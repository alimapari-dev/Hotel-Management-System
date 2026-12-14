import { issueLocation } from "./issueOperations.js";

const roomFields = "name floor points walls wallHeight amenities status kind roomType";
export const guestRoomFields = roomFields;

export function guestIssue(issue) {
  const {
    _id, ticketCode, category, issue: title, amenity, status, note, guestResolution,
    createdAt, startedAt, acceptedAt, assignedAt, resolvedAt, resolutionDurationMs,
  } = issue;
  const history = [];
  for (const event of issue.history || []) {
    if (history.at(-1)?.status !== event.status) {
      history.push({ status: event.status, timestamp: event.timestamp });
    }
  }
  return {
    _id, ticketCode, category, issue: title, amenity, status, note,
    room: issue.room?._id || issue.room || null, stay: issue.stay, location: issueLocation(issue),
    assignedToName: issue.assignedTo?.name || issue.assignedToName,
    resolutionNotes: status === "resolved" ? guestResolution || "" : "",
    createdAt, startedAt, acceptedAt, assignedAt, resolvedAt, resolutionDurationMs, history,
  };
}

export function guestMenu(menu) {
  const { _id, date, service, serviceStartTime, serviceEndTime, preorderCutoffTime,
    availableSlots, dishes, orderingStartTime, orderingWindows, allowCustom, publishedAt } = menu;
  return {
    _id, date, service, serviceStartTime, serviceEndTime, preorderCutoffTime,
    availableSlots, orderingStartTime, orderingWindows, allowCustom, publishedAt,
    dishes: dishes.map(({ _id: id, name, dietary, description, allergens, imageUrl, available, dietaryTags }) => ({
      _id: id, name, dietary, description, allergens, imageUrl, available, dietaryTags,
    })),
  };
}

export function guestOrder(order) {
  const { _id, stay, date, service, requestType, dishName, dishDietary, dishAllergens, servings,
    dietaryNotes, allergyInfo, allergyConfirmed, requestedTime, suggestedTime, confirmedTime,
    status, declineReason, requestedAt, suggestedAt, confirmedAt, preparingAt, readyAt, servedAt,
    declinedAt } = order;
  return { _id, stay, date, service, requestType, dishName, dishDietary, dishAllergens, servings,
    dietaryNotes, allergyInfo, allergyConfirmed, requestedTime, suggestedTime, confirmedTime,
    status, declineReason, requestedAt, suggestedAt, confirmedAt, preparingAt, readyAt, servedAt,
    declinedAt };
}
