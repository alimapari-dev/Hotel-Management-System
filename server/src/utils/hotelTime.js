import HotelSetting from "../models/HotelSetting.js";

export const DEFAULT_TIMEZONE_OFFSET = 330;

export function getHotelNow(nowDate = new Date(), offset = DEFAULT_TIMEZONE_OFFSET) {
  const local = new Date(nowDate.getTime() + offset * 60000);
  const iso = local.toISOString();
  return {
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
    timezoneOffsetMinutes: offset,
  };
}

export async function getHotelDiningContext() {
  const settings = await HotelSetting.findOne({ key: "default" })
    .select("timezoneOffsetMinutes allowGuestCustomDining").lean();
  return {
    hotelNow: getHotelNow(new Date(), settings?.timezoneOffsetMinutes ?? DEFAULT_TIMEZONE_OFFSET),
    allowCustom: settings?.allowGuestCustomDining !== false,
  };
}

export function isValidTimeHHMM(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isValidDateYYYYMMDD(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function timeToMinutes(hhmm) {
  if (!isValidTimeHHMM(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function formatTime12h(hhmm) {
  if (!isValidTimeHHMM(hhmm)) return hhmm || "";
  const [h, m] = hhmm.split(":").map(Number);
  return (h % 12 || 12) + ":" + String(m).padStart(2, "0") + (h >= 12 ? " PM" : " AM");
}
