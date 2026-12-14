import IssueCatalog from "../models/IssueCatalog.js";

const routes = [
  { category: "Room service", issue: "Room service request", responsibleTeam: "frontdesk",
    terms: /\b(?:room service|in room dining|meal delivery|food delivery)\b/ },
  { category: "Wi-Fi", issue: "no signal", responsibleTeam: "it",
    terms: /\b(?:wi fi|wifi|wireless internet|internet|wireless network)\b/ },
  { category: "Cleaning", issue: "Room cleaning", responsibleTeam: "housekeeping",
    terms: /\b(?:clean|cleaning|housekeeping|dirty|fresh towels|fresh linen|bed sheets)\b/ },
  { category: "TV", issue: "TV not working", responsibleTeam: "maintenance",
    terms: /\b(?:tv|television|smart tv)\b/ },
  { category: "AC", issue: "not cooling", responsibleTeam: "maintenance",
    terms: /\b(?:air condition(?:er|ing)|ac|a c|aircon|air con)\b/ },
  { category: "Water", issue: "no hot water", responsibleTeam: "plumber",
    terms: /\b(?:hot water|geyser|water heater|cold shower)\b/ },
];
const general = { category: "Other issue", issue: "Other issue", responsibleTeam: "frontdesk" };

export async function setupGuestRequestCatalog({ reactivate = false } = {}) {
  await IssueCatalog.init();
  for (const { category, issue, responsibleTeam } of [...routes, general]) {
    const custom = category === general.category ? { allowsCustomTitle: true } : {};
    const defaults = { category, issue, responsibleTeam, severity: "medium", timeLimitMinutes: 30 };
    const now = new Date();
    const update = reactivate
      ? { $setOnInsert: defaults, $set: { active: true, ...custom } }
      : { $setOnInsert: { ...defaults, active: true, ...custom, createdAt: now, updatedAt: now } };
    await IssueCatalog.updateOne({ category, issue }, update, { upsert: true, timestamps: reactivate });
  }
}

export async function routeWrittenRequest(title, description) {
  const words = (title + " " + description).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  const matches = routes.filter(({ terms }) => terms.test(words));
  if (matches.length === 1) {
    const { category, issue } = matches[0];
    const entry = await IssueCatalog.findOne({ category, issue, active: true });
    if (entry) return entry;
  }
  return IssueCatalog.findOne({ category: general.category, issue: general.issue, active: true });
}
