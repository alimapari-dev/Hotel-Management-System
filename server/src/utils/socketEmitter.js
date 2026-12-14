import Stay from "../models/Stay.js";

export async function emitRoomScopedEvent(io, roomId, eventName, payload) {
  if (!io) return;
  io.to("management").emit(eventName, payload);
  if (roomId) {
    try {
      const activeStay = await Stay.findOne({ room: roomId, active: true })
        .select("_id")
        .lean();
      if (activeStay) {
        io.to(`stay:${activeStay._id}`).emit(eventName, payload);
      }
    } catch {
      // Ignore stay lookup failure during socket emit.
    }
  }
}

export function emitManagementEvent(io, eventName, payload) {
  if (!io) return;
  io.to("management").emit(eventName, payload);
}
