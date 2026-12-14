export const ticketLabels = {
  open: "Reported",
  accepted: "Accepted",
  assigned: "Staff Assigned",
  on_the_way: "On the Way",
  in_progress: "In Progress",
  resolved: "Resolved",
};

export function submissionFor(attempt, payload) {
  const contents = JSON.stringify(payload);
  if (attempt.current?.contents !== contents) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    attempt.current = { contents, key };
  }
  return { ...payload, submissionKey: attempt.current.key };
}
