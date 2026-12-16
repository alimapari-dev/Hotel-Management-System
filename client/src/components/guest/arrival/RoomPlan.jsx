import { preparePlan } from "./plan.js";

export default function RoomPlan({ room, report }) {
  const plan = preparePlan(room);
  const scale = Math.max(plan.width, plan.depth) / 20;
  const labels = {
    bed: "Bed",
    "WiFi router": "Wi-Fi",
    "washroom unit": "Bath",
    wardrobe: "Closet",
    minibar: "Bar",
  };
  const padding = scale * 1.55;
  return (
    <div className="mh-plan">
      <svg
        role="group"
        aria-label="Assigned room floor plan"
        viewBox={[
          plan.left - padding,
          plan.back - padding,
          plan.width + padding * 2,
          plan.depth + padding * 2,
        ].join(" ")}
      >
        <polygon
          points={plan.outline.map((p) => p.x + "," + p.z).join(" ")}
          fill="#f9f3df"
          stroke="#e6d6b6"
          strokeWidth={scale * 0.25}
        />
        {plan.edges.map(
          ({ x, z, length, angle, type }, i) =>
            ["window", "door"].includes(type) && (
              <path
                key={i}
                d={"M " + -length / 2 + " 0 h " + length}
                transform={"translate(" + x + " " + z + ") rotate(" + (-angle * 180) / Math.PI + ")"}
                stroke={type === "window" ? "#78a5ab" : "#a96a25"}
                strokeWidth={scale * 0.31}
              />
            ),
        )}
        {plan.items.map(({ x, z, type, status }, i) => (
          <g
            key={i}
            transform={"translate(" + x + " " + z + ") scale(" + scale + ")"}
            role="button"
            tabIndex={0}
            aria-label={"Report " + type + " issue"}
            onClick={() => report(type)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                report(type);
              }
            }}
          >
            <circle
              r="1.28"
              fill={status === "working" ? "#163b32" : "#96472a"}
              stroke="#fff"
              strokeWidth=".09"
            />
            <text textAnchor="middle" y=".21" fill="#fff" fontSize=".63">
              {labels[type] || type}
            </text>
          </g>
        ))}
      </svg>
      <p>Floor plan · Choose an amenity to report an issue</p>
    </div>
  );
}
