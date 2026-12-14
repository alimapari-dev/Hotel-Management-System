import mongoose from "mongoose";
import IssueCatalog, {
  ISSUE_SEVERITIES,
  RESPONSIBLE_TEAMS,
} from "../models/IssueCatalog.js";

export async function listCatalog(req, res) {
  try {
    const filter = {};
    if (req.query.activeOnly === "true") {
      filter.active = true;
    }
    const items = await IssueCatalog.find(filter).sort({
      category: 1,
      issue: 1,
    });
    return res.json(items);
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to load catalog." });
  }
}

export async function createCatalogItem(req, res) {
  const category = typeof req.body?.category === "string" ? req.body.category.trim() : "";
  const issue = typeof req.body?.issue === "string" ? req.body.issue.trim() : "";
  const severity = typeof req.body?.severity === "string" ? req.body.severity.trim() : "medium";
  const responsibleTeam =
    typeof req.body?.responsibleTeam === "string" ? req.body.responsibleTeam.trim() : "";
  const timeLimitMinutes = Number(req.body?.timeLimitMinutes ?? 30);
  const active = req.body?.active !== undefined ? Boolean(req.body.active) : true;

  if (!category || !issue) {
    return res.status(400).json({ error: "Category and issue name are required." });
  }
  if (!ISSUE_SEVERITIES.includes(severity)) {
    return res.status(400).json({ error: "Invalid severity level." });
  }
  if (!RESPONSIBLE_TEAMS.includes(responsibleTeam)) {
    return res.status(400).json({ error: "Invalid responsible team." });
  }
  if (!Number.isFinite(timeLimitMinutes) || timeLimitMinutes < 1) {
    return res.status(400).json({ error: "Time limit must be at least 1 minute." });
  }

  try {
    const created = await IssueCatalog.create({
      category,
      issue,
      severity,
      responsibleTeam,
      timeLimitMinutes,
      active,
      allowsCustomTitle: req.body?.allowsCustomTitle === true,
    });
    return res.status(201).json(created);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "This issue already exists in that category." });
    }
    return res.status(400).json({ error: error.message || "Failed to create catalog entry." });
  }
}

export async function updateCatalogItem(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid catalog entry id." });
  }

  const updates = {};
  if (typeof req.body?.category === "string" && req.body.category.trim()) {
    updates.category = req.body.category.trim();
  }
  if (typeof req.body?.issue === "string" && req.body.issue.trim()) {
    updates.issue = req.body.issue.trim();
  }
  if (req.body?.severity !== undefined) {
    if (!ISSUE_SEVERITIES.includes(req.body.severity)) {
      return res.status(400).json({ error: "Invalid severity level." });
    }
    updates.severity = req.body.severity;
  }
  if (req.body?.responsibleTeam !== undefined) {
    if (!RESPONSIBLE_TEAMS.includes(req.body.responsibleTeam)) {
      return res.status(400).json({ error: "Invalid responsible team." });
    }
    updates.responsibleTeam = req.body.responsibleTeam;
  }
  if (req.body?.timeLimitMinutes !== undefined) {
    const minutes = Number(req.body.timeLimitMinutes);
    if (!Number.isFinite(minutes) || minutes < 1) {
      return res.status(400).json({ error: "Time limit must be at least 1 minute." });
    }
    updates.timeLimitMinutes = minutes;
  }
  if (typeof req.body?.allowsCustomTitle === "boolean") updates.allowsCustomTitle = req.body.allowsCustomTitle;
  if (req.body?.active !== undefined) {
    updates.active = Boolean(req.body.active);
  }

  try {
    const updated = await IssueCatalog.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });
    if (!updated) {
      return res.status(404).json({ error: "Catalog entry not found." });
    }
    return res.json(updated);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: "This issue already exists in that category." });
    }
    return res.status(400).json({ error: error.message || "Failed to update catalog entry." });
  }
}
