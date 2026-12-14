import { templateFor } from "./templates.js";
import { roomCamera } from "./walkSet.js";

export const endFrame = 320,
  branchFrame = 181;
export const chapters = [
  [0, "Resort arrival"],
  [0.15, "The entrance"],
  [0.25, "The courtyard"],
  [0.4, "Your private space"],
  [0.55, "The threshold"],
  [0.7, "Inside your room"],
  [0.85, "Concierge"],
];
export const frameAt = (progress) => Math.max(0, Math.min(endFrame, Math.round(progress * endFrame)));
export const chapterAt = (progress) => chapters.findLastIndex(([start]) => progress >= start);
const base = "/assets/hotel/walk/";

export function assignment(room) {
  const style = templateFor(room);
  const generic = style.style === "mapped";
  const bed = style.twin ? "twin" : "king";
  const family = generic ? "superior" : style.style;
  const reel = ["superior", "deluxe"].includes(family) ? family + "-" + bed : family;
  return {
    roomId: room._id,
    reel,
    bed,
    style,
    generic,
    model: {
      points: room.points,
      walls: room.walls,
      height: room.wallHeight,
      amenities: room.amenities,
      furniture: "/assets/hotel/furniture.glb",
      floor: "/assets/hotel/oak-diff.jpg",
      orbitYaw: style.yaw,
    },
    material: base + "materials/" + reel + ".webp",
    camera: roomCamera(1),
  };
}
export function source(reel, index, compact) {
  return (
    base +
    (index < branchFrame ? "shared" : reel) +
    "/" +
    (compact ? "compact" : "wide") +
    "/" +
    String(index).padStart(4, "0") +
    ".webp"
  );
}
// Shift the portrait crop toward the bed after the camera clears the jamb.
// The live perspective camera uses the same fraction of the horizontal overscan.
export function cropCenter(index, ratio) {
  const t = Math.max(0, Math.min(1, (index / endFrame - 0.76) / 0.24));
  return 0.5 + 0.18 * Math.max(0, Math.min(1, (1.25 - ratio) * 1.5)) * t * t * (3 - 2 * t);
}
export function neighborhood(center, direction, limit) {
  limit = Math.min(limit, endFrame + 1);
  const order = [center];
  for (let i = 1; order.length < limit; i++) {
    const ahead = center + direction * i,
      behind = center - (direction * i) / 2;
    if (ahead >= 0 && ahead <= endFrame) order.push(ahead);
    if (i % 2 === 0 && behind >= 0 && behind <= endFrame) order.push(behind);
  }
  return order.slice(0, limit);
}
