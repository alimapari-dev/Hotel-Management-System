export function emitManagementEvent(io, eventName, payload) {
  io?.to("management").emit(eventName, payload);
}

export function emitStayEvent(io, stayId, eventName, payload) {
  if (stayId) io?.to("stay:" + stayId).emit(eventName, payload);
}
