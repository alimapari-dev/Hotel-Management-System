import mongoose from "mongoose";
import { DINING_SERVICES } from "./BuffetMenu.js";

export const PREORDER_STATUSES = [
  "pending",
  "suggested",
  "confirmed",
  "preparing",
  "ready",
  "served",
  "declined",
];

const mealPreorderSchema = new mongoose.Schema(
  {
    submissionKey: String,
    guestEvents: [{
      status: { type: String, enum: PREORDER_STATUSES, required: true },
      timestamp: { type: Date, required: true },
      time: String,
      reason: String,
      actorRole: String,
      response: { type: String, enum: ["accepted", "declined"] },
    }],
    menu: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BuffetMenu",
      required: true,
    },
    stay: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Stay",
      required: true,
    },
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
    service: {
      type: String,
      enum: DINING_SERVICES,
      required: true,
    },
    roomName: {
      type: String,
      required: true,
      trim: true,
    },
    guestName: {
      type: String,
      required: true,
      trim: true,
    },
    requestType: {
      type: String,
      enum: ["dish", "custom"],
      required: true,
    },
    dishId: {
      type: String,
      default: "",
    },
    dishName: {
      type: String,
      required: true,
      trim: true,
    },
    dishDietary: {
      type: String,
      enum: ["veg", "non_veg", "custom"],
      default: "custom",
    },
    dishDescription: {
      type: String,
      default: "",
      trim: true,
    },
    dishAllergens: {
      type: String,
      default: "",
      trim: true,
    },
    customRequestText: {
      type: String,
      default: "",
      trim: true,
    },
    servings: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
    },
    dietaryNotes: {
      type: String,
      default: "",
      trim: true,
    },
    allergyInfo: {
      type: String,
      default: "",
      trim: true,
    },
    allergyConfirmed: {
      type: Boolean,
      default: false,
    },
    requestedTime: {
      type: String,
      required: true,
      trim: true,
    },
    suggestedTime: {
      type: String,
      default: null,
      trim: true,
    },
    confirmedTime: {
      type: String,
      default: null,
      trim: true,
    },
    status: {
      type: String,
      enum: PREORDER_STATUSES,
      default: "pending",
    },
    declineReason: {
      type: String,
      default: "",
      trim: true,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    suggestedAt: {
      type: Date,
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    preparingAt: {
      type: Date,
      default: null,
    },
    readyAt: {
      type: Date,
      default: null,
    },
    servedAt: {
      type: Date,
      default: null,
    },
    declinedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);

mealPreorderSchema.index({ stay: 1, createdAt: -1 });
mealPreorderSchema.index({ stay: 1, submissionKey: 1 }, { unique: true, partialFilterExpression: { submissionKey: { $type: "string" } } });
mealPreorderSchema.index({ date: 1, service: 1, requestedTime: 1 });

const MealPreorder = mongoose.model("MealPreorder", mealPreorderSchema);

export default MealPreorder;
