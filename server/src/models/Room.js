import mongoose from "mongoose";

export const WALL_TYPES = [
  "window",
  "door",
  "washroom side",
  "back side",
  "balcony side",
  "plain",
];

export const AMENITY_TYPES = [
  "bed",
  "AC",
  "TV",
  "wardrobe",
  "minibar",
  "WiFi router",
  "socket",
  "washroom unit",
];

export const AMENITY_STATUSES = [
  "working",
  "needs_attention",
  "not_working",
];

export const ROOM_STATUSES = [
  "ready",
  "occupied",
  "cleaning_requested",
  "cleaning_in_progress",
  "maintenance",
  "do_not_disturb",
];

const pointSchema = new mongoose.Schema(
  {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
  },
  { _id: false },
);

const wallSchema = new mongoose.Schema(
  {
    fromIndex: { type: Number, required: true },
    toIndex: { type: Number, required: true },
    length: { type: Number, required: true, min: 0 },
    type: {
      type: String,
      enum: WALL_TYPES,
      default: "plain",
      trim: true,
    },
  },
  { _id: false },
);

const amenitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: AMENITY_TYPES,
      required: true,
      trim: true,
    },
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    rotation: { type: Number, default: 0 },
    status: {
      type: String,
      enum: AMENITY_STATUSES,
      default: "working",
    },
  },
  { _id: false },
);

const roomSchema = new mongoose.Schema(
  {
    buildingId: { type: String, default: "main", index: true },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    floor: {
      type: Number,
      required: true,
      default: 1,
    },
    points: {
      type: [pointSchema],
      required: true,
      validate: {
        validator: (value) => Array.isArray(value) && value.length >= 3,
        message: "A room must have at least 3 points.",
      },
    },
    walls: {
      type: [wallSchema],
      default: [],
    },
    wallHeight: {
      type: Number,
      default: 3,
      min: 0.1,
    },
    amenities: {
      type: [amenitySchema],
      default: [],
    },
    status: {
      type: String,
      enum: ROOM_STATUSES,
      default: "ready",
      trim: true,
    },
    kind: {
      type: String,
      enum: ["room", "corridor"],
      default: "room",
    },
    roomType: {
      type: String,
      enum: ["standard", "deluxe", "suite", "corridor", "common"],
      default: "standard",
      trim: true,
    },
    archived: {
      type: Boolean,
      default: false,
    },
    published: {
      type: Boolean,
      default: true,
    },
    uncertain: {
      type: Boolean,
      default: false,
    },
    uncertaintyReason: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true },
);

const Room = mongoose.model("Room", roomSchema);

export default Room;
