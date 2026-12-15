export function demoGuestEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.ENABLE_GUEST_DEMO === "true";
}

export function normalizeRoomNumber(value) {
  return value.trim().replace(/^room\s+/i, "").toLowerCase();
}
