export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return "—";
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? hours + "h " + (minutes % 60) + "m" : minutes + "m " + (seconds % 60) + "s";
}

export function elapsedFor(ticket, now) {
  if (ticket.status === "resolved") return ticket.resolutionDurationMs ?? ticket.elapsedMs ?? 0;
  return now - Date.parse(ticket.startedAt || ticket.createdAt);
}

export function slaText(ticket, now) {
  const due = Date.parse(ticket.slaDueAt);
  if (!Number.isFinite(due)) return "SLA unavailable";
  const elapsed = ticket.status === "resolved" ? Date.parse(ticket.resolvedAt) : now;
  const remaining = due - elapsed;
  if (ticket.status === "resolved") return remaining >= 0 ? "SLA met" : "SLA missed by " + formatDuration(-remaining);
  return remaining > 0 ? formatDuration(remaining) + " left" : "Overdue by " + formatDuration(-remaining);
}
