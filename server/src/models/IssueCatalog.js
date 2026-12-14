import mongoose from "mongoose";

export const ISSUE_SEVERITIES = ["low", "medium", "high", "critical"];
export const RESPONSIBLE_TEAMS = [
  "electrician",
  "housekeeping",
  "it",
  "plumber",
  "maintenance",
  "frontdesk",
];

const issueCatalogSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      required: true,
      trim: true,
    },
    issue: {
      type: String,
      required: true,
      trim: true,
    },
    severity: {
      type: String,
      enum: ISSUE_SEVERITIES,
      required: true,
      default: "medium",
    },
    responsibleTeam: {
      type: String,
      enum: RESPONSIBLE_TEAMS,
      required: true,
    },
    timeLimitMinutes: {
      type: Number,
      required: true,
      min: 1,
      default: 30,
    },
    allowsCustomTitle: { type: Boolean, default: false },
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

issueCatalogSchema.index({ category: 1, issue: 1 }, { unique: true });

const IssueCatalog = mongoose.model("IssueCatalog", issueCatalogSchema);

export default IssueCatalog;
