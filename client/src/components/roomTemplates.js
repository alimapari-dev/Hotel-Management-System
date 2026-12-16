// These are design references, never sources for operational amenities or dimensions.
const styles = {
  superior: { label: "Superior", wood: "#c99361", fabric: "#847550", seats: 1, yaw: 0.48 },
  deluxe: { label: "Deluxe", wood: "#cdab86", fabric: "#3f6757", seats: 2, yaw: -0.47, bath: true },
  junior: { label: "Junior Suite", wood: "#9b6644", fabric: "#9b5737", seats: 2, yaw: 0.7, lounge: true },
  suite: {
    label: "One Bedroom Suite",
    wood: "#936542",
    fabric: "#556969",
    seats: 3,
    yaw: -0.65,
    lounge: true,
    bath: true,
  },
  samrat: {
    label: "Samrat Presidential",
    wood: "#764b35",
    fabric: "#ab834d",
    seats: 4,
    yaw: 0.34,
    lounge: true,
    bath: true,
    deck: true,
  },
  villa: {
    label: "Four Bedroom Villa",
    wood: "#bc8658",
    fabric: "#527456",
    seats: 5,
    yaw: -0.32,
    lounge: true,
    multi: true,
  },
  mapped: { label: "Mapped room", wood: "#ae7951", fabric: "#806140", seats: 0, yaw: 0.52 },
};

export function templateFor(room) {
  // A named category can be supplied by an explicit HMS room label. Never infer one from room number or area.
  const label = (room.name || "").toLowerCase();
  const named =
    /\b(superior|deluxe|junior suite|samrat|presidential|one[- ]bedroom suite|four[- ]bedroom villa)\b/.test(
      label,
    );
  const type = (room.category || (named ? label : room.roomType) || "").toLowerCase().replace(/[-_]/g, " ");
  const style =
    type.includes("presidential") || type.includes("samrat")
      ? "samrat"
      : type.includes("villa")
        ? "villa"
        : type.includes("one bedroom")
          ? "suite"
          : type.includes("deluxe")
            ? "deluxe"
            : type === "suite" || type.includes("junior")
              ? "junior"
              : type === "standard" || type.includes("superior")
                ? "superior"
                : "mapped";
  const beds = room.amenities?.filter((a) => a.type === "bed").length || 0;
  const twin =
    /twin/i.test(room.bedConfiguration || type + " " + label) || (!styles[style].multi && beds > 1);
  return { ...styles[style], style, twin };
}

