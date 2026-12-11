import mongoose from "mongoose";

export const USER_ROLES = [
  "admin",
  "chef",
  "frontdesk",
  "housekeeping",
  "maintenance",
  "guest",
];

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
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);

export default User;
