const MAX_ACTIVITIES = 40;
const recentActivities = [];

export function recordActivity(io, { type, message, roomId = null, severity = null }) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    message,
    roomId: roomId ? String(roomId) : null,
    severity,
    createdAt: new Date().toISOString(),
  };

  recentActivities.unshift(entry);
  if (recentActivities.length > MAX_ACTIVITIES) {
    recentActivities.length = MAX_ACTIVITIES;
  }

  if (io) {
    io.to("management").emit("activity:new", entry);
  }

  return entry;
}

export function getRecentActivities() {
  return [...recentActivities];
}
