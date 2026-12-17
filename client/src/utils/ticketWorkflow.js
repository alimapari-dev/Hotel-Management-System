export function servesTicketTeam(user, team) {
  if (["housekeeping", "frontdesk"].includes(user.role)) return user.role === team;
  return user.role === "maintenance" && (user.department === team ||
    (team === "maintenance" && user.department === "management"));
}

export function ticketAction(ticket, user, isAdmin) {
  if (user.role === "admin") return null;
  const assigned = ticket.assignedTo?._id || ticket.assignedTo;
  const mine = assigned === user.id;
  const team = servesTicketTeam(user, ticket.assignedTeam);
  if (team && !assigned && ticket.status !== "resolved") return ["assigned", "Assign to me"];
  if ((isAdmin || (team && mine)) &&
    (ticket.status === "open" || (ticket.status === "assigned" && !ticket.acceptedAt && assigned))) {
    return ["accepted", "Accept"];
  }
  if (mine && team) {
    if (ticket.status === "assigned" && !ticket.assignmentAcceptedAt) return ["accepted", "Accept assignment"];
    if (ticket.status === "assigned") return ["on_the_way", "On the way"];
    if (ticket.status === "on_the_way") return ["in_progress", "Start work"];
    if (ticket.status === "in_progress") return ["resolved", "Resolve"];
  }
  if (isAdmin && !(ticket.stay || ticket.isGuestReport) && ticket.status !== "resolved") return ["resolved", "Resolve"];
  return null;
}
