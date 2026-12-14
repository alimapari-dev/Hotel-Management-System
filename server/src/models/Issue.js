import mongoose from "mongoose";
import { ISSUE_SEVERITIES, RESPONSIBLE_TEAMS } from "./IssueCatalog.js";

export const ISSUE_STATUSES = ["open", "assigned", "accepted", "in_progress", "resolved"];

const ticketHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true, trim: true },
    actorName: { type: String, default: "System", trim: true },
    actorRole: { type: String, default: "system", trim: true },
    note: { type: String, default: "", trim: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const issueSchema = new mongoose.Schema(
  {
    ticketCode: {
      type: String,
      trim: true,
      index: true,
    },
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    stay: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Stay",
      default: null,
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
    priority: {
      type: String,
      enum: ISSUE_SEVERITIES,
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
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedToName: {
      type: String,
      default: "",
      trim: true,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    internalNotes: {
      type: String,
      default: "",
      trim: true,
    },
    resolutionNotes: {
      type: String,
      default: "",
      trim: true,
    },
    imageUrl: {
      type: String,
      default: "",
    },
    history: {
      type: [ticketHistorySchema],
      default: [],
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
