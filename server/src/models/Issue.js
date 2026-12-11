import mongoose from "mongoose";
import { ISSUE_SEVERITIES, RESPONSIBLE_TEAMS } from "./IssueCatalog.js";

export const ISSUE_STATUSES = ["open", "accepted", "in_progress", "resolved"];

const issueSchema = new mongoose.Schema(
  {
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    amenity: {
      type: String,
      default: "",
      trim: true,
    },
    catalogEntry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "IssueCatalog",
      required: true,
    },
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
    escalated: {
      type: Boolean,
      default: false,
    },
    escalatedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ISSUE_STATUSES,
      default: "open",
    },
    reportedBy: {
      type: String,
      required: true,
      trim: true,
    },
    assignedTeam: {
      type: String,
      enum: RESPONSIBLE_TEAMS,
      required: true,
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolutionDurationMs: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true },
);

const Issue = mongoose.model("Issue", issueSchema);

export default Issue;
