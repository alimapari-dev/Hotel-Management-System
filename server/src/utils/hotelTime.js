export function getHotelNow(nowDate = new Date()) {
  const year = nowDate.getFullYear();
  const month = String(nowDate.getMonth() + 1).padStart(2, "0");
  const day = String(nowDate.getDate()).padStart(2, "0");
  const hours = nowDate.getHours();
  const mins = nowDate.getMinutes();

  return {
    date: `${year}-${month}-${day}`,
    time: `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`,
    minutes: hours * 60 + mins,
  };
}

export function isValidTimeHHMM(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function isValidDateYYYYMMDD(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function timeToMinutes(hhmm) {
  if (!isValidTimeHHMM(hhmm)) return null;
  const [h, m] = hhmm.trim().split(":").map(Number);
  return h * 60 + m;
}

export function formatTime12h(hhmm) {
  if (!isValidTimeHHMM(hhmm)) return hhmm || "";
  const [h, m] = hhmm.trim().split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}
