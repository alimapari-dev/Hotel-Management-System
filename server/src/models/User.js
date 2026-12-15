import mongoose from "mongoose";

export const USER_ROLES = [
  "super_admin",
  "admin",
  "chef",
  "frontdesk",
  "housekeeping",
  "maintenance",
  "guest",
];

export const STAFF_DEPARTMENTS = [
  "management",
  "frontdesk",
  "housekeeping",
  "maintenance",
  "electrician",
  "plumber",
  "it",
  "kitchen",
];

export const STAFF_AVAILABILITY = ["available", "busy", "off_duty"];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    guestLoginId: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
    demoGuest: { type: Boolean, default: false },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      default: "guest",
    },
    department: {
      type: String,
      enum: STAFF_DEPARTMENTS,
      default: "management",
      trim: true,
    },
    availability: {
      type: String,
      enum: STAFF_AVAILABILITY,
      default: "available",
      trim: true,
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);

const User = mongoose.model("User", userSchema);

export default User;
