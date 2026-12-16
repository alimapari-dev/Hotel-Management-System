// Illustrative demo layouts in metres. A room number alone never selects a plan.
const designs = [
  {
    number: "201",
    title: "King room",
    key: "king",
    roomType: "standard",
    offset: 0,
    perimeter: [
      [0, 0],
      [5, 0],
      [5, 7.6],
      [4, 7.6],
      [2.76, 7.6],
      [0, 7.6],
    ],
    assets: [
      ["bed", 1.12, 2.79, 90],
      ["TV", 4.91, 2.65, -90],
      ["wardrobe", 4.67, 6.3, -90],
      ["washroom unit", 0.62, 6.96, 180],
      ["minibar", 4.63, 4.87, -90],
      ["AC", 2.97, 4.96, 180],
      ["WiFi router", 0.29, 4.25, 90],
    ],
  },
  {
    number: "202",
    title: "Courtyard twin",
    key: "twin",
    roomType: "deluxe",
    offset: 6,
    perimeter: [
      [0, 0],
      [5.4, 0],
      [5.4, 6.4],
      [3.44, 6.4],
      [3.44, 7.4],
      [2.37, 7.4],
      [1.13, 7.4],
      [0, 7.4],
    ],
    assets: [
      ["bed", 4.28, 1.21, -90],
      ["bed", 4.28, 3, -90],
      ["TV", 0.1, 2.23, 90],
      ["wardrobe", 0.35, 6.42, 90],
      ["washroom unit", 4.79, 5.81, 180],
      ["minibar", 0.37, 4.8, 90],
      ["AC", 1.81, 4.03, 0],
      ["WiFi router", 5.13, 2.07, -90],
    ],
  },
  {
    number: "203",
    title: "Grand Executive Suite",
    key: "suite",
    roomType: "suite",
    offset: 12.4,
    perimeter: [
      [0, 0],
      [10, 0],
      [10, 8.4],
      [6.8, 8.4],
      [5.56, 8.4],
      [3, 8.4],
      [3, 6.4],
      [0, 6.4],
    ],
    assets: [
      ["bed", 1.11, 2.16, 90],
      ["TV", 4.52, 1.67, -90],
      ["wardrobe", 4.84, 7.3, -90],
      ["washroom unit", 0.82, 5.96, 180],
      ["minibar", 9.58, 7.6, -90],
      ["AC", 5.97, 5.91, 180],
      ["WiFi router", 4.38, 0.71, -90],
    ],
  },
];
export const demoPlans = designs.map(({ number, title, key, roomType, perimeter, assets, offset }, index) => {
  const points = perimeter.map(([x, y]) => ({ x: x + offset, y }));
  const walls = points.map((a, i) => {
    const toIndex = (i + 1) % points.length,
      b = points[toIndex];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const type =
      i === 0 || (key === "suite" && i === 1) ? "window" : Math.abs(length - 1.24) < 0.001 ? "door" : "plain";
    return { fromIndex: i, toIndex, length, type };
  });
  const amenities = assets.map(([type, x, y, rotation]) => ({ type, x: x + offset, y, rotation }));
  return {
    number,
    id: number.padStart(24, "0"),
    loginId: "user" + (index + 1),
    title,
    key,
    room: { name: "Room " + number, floor: 2, published: false, points, walls, roomType, amenities },
  };
});

export function arrivalFor(room) {
  const plan = demoPlans.find((p) => p.id === String(room._id));
  if (
    !plan ||
    room.points.length !== plan.room.points.length ||
    !room.points.every(({ x, y }, i) => x === plan.room.points[i].x && y === plan.room.points[i].y)
  )
    return;
  return { key: plan.key, title: plan.title };
}
