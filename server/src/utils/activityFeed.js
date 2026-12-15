import OperationsActivity from "../models/OperationsActivity.js";

function publicActivity(entry) {
  const { _id, type, message, roomId, severity, ticketId, orderId, createdAt } = entry;
  return { id: String(_id), type, message, roomId, severity, ticketId, orderId, createdAt };
}

export async function recordActivity(io, data) {
  try {
    const entry = await OperationsActivity.create(data);
    io?.to("operations-dashboard").emit("activity:new", publicActivity(entry));
  } catch (error) {
    console.error("Could not record operations activity:", error.name);
  }
}

export async function getRecentActivities() {
  const entries = await OperationsActivity.find({ type: { $ne: "simulation" } })
    .sort({ createdAt: -1, _id: -1 }).limit(40).lean();
  return entries.map(publicActivity);
}
