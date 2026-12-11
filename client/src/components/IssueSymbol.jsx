export const SEVERITY_RANK = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const SEVERITY_COLORS = {
  low: "#eab308",
  medium: "#f97316",
  high: "#ef4444",
  critical: "#dc2626",
};

export function getHighestSeverity(issues) {
  if (!Array.isArray(issues) || issues.length === 0) return null;
  let best = "low";
  for (const item of issues) {
    if ((SEVERITY_RANK[item.severity] || 0) > (SEVERITY_RANK[best] || 0)) {
      best = item.severity;
    }
  }
  return best;
}

export function getIssueIconKind(issue) {
  const category = String(issue?.category || "").toLowerCase();
  const title = String(issue?.issue || "").toLowerCase();

  if (category === "power" || title.includes("electricity")) return "power";
  if (category.includes("wi-fi") || category === "wifi" || title.includes("wi-fi") || title.includes("signal")) {
    return "wifi";
  }
  if (category === "cleaning") return "cleaning";
  if (category === "wardrobe") return "wardrobe";
  if (category === "ac") return "ac";
  if (category === "water") return "water";
  return "power";
}

export function IssueSymbolIcon({ kind, size = 16 }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  if (kind === "power") {
    return (
      <svg {...props}>
        <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        <line x1="3" y1="3" x2="21" y2="21" stroke="#ef4444" strokeWidth={2.4} />
      </svg>
    );
  }

  if (kind === "wifi") {
    return (
      <svg {...props}>
        <path d="M5 12.55a11 11 0 0 1 14.08 0" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <circle cx="12" cy="20" r="1" fill="currentColor" />
        <line x1="2" y1="2" x2="22" y2="22" stroke="#ef4444" strokeWidth={2.4} />
      </svg>
    );
  }

  if (kind === "cleaning") {
    return (
      <svg {...props}>
        <path d="M14 4l6 6" />
        <path d="M17 7L7 17" />
        <path d="M4 20l3-3 4 4-3 3z" />
        <path d="M3 16l5 5" />
      </svg>
    );
  }

  if (kind === "wardrobe") {
    return (
      <svg {...props}>
        <rect x="4" y="3" width="16" height="18" rx="1.5" />
        <line x1="12" y1="3" x2="12" y2="21" />
        <line x1="9.5" y1="10" x2="9.5" y2="13" />
        <line x1="14.5" y1="10" x2="14.5" y2="13" />
      </svg>
    );
  }

  if (kind === "ac") {
    return (
      <svg {...props}>
        <line x1="12" y1="2" x2="12" y2="22" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
        <line x1="19.07" y1="4.93" x2="4.93" y2="19.07" />
        <line x1="3" y1="3" x2="21" y2="21" stroke="#ef4444" strokeWidth={2.4} />
      </svg>
    );
  }

  // water drop
  return (
    <svg {...props}>
      <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill="#38bdf8" stroke="#0284c7" />
    </svg>
  );
}
