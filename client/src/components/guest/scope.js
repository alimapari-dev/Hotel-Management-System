export function matchesStay(data, user) {
  const { stay, room } = data;
  if (!user.stayId || !user.roomId || stay?._id !== user.stayId) return false;
  return room
    ? stay.active === true && stay.room === user.roomId && room._id === user.roomId
    : stay.roomId === user.roomId;
}

// Whitelist fields rather than retaining the room's full issue history in component state.
export function ownTickets(data, user) {
  if (!matchesStay(data, user)) return [];
  return (data.issues || [])
    .filter((t) => t.stay === user.stayId &&
      (t.room === user.roomId || (t.room === null && t.location?.kind === "facility")))
    .map(
      ({
        _id,
        ticketCode,
        category,
        issue,
        amenity,
        location,
        status,
        createdAt,
        startedAt,
        assignedAt,
        assignedToName,
        acceptedAt,
        resolvedAt,
        resolutionDurationMs,
        history,
        note,
        resolutionNotes,
      }) => ({
        _id,
        ticketCode,
        category,
        issue,
        amenity,
        location,
        status,
        createdAt,
        startedAt,
        assignedAt,
        assignedToName,
        acceptedAt,
        resolvedAt,
        resolutionDurationMs,
        note,
        resolutionNotes,
        history: history?.map(({ status, timestamp }) => ({ status, timestamp })) || [],
      }),
    );
}
