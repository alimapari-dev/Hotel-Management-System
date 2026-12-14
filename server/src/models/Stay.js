import mongoose from "mongoose";

const staySchema = new mongoose.Schema(
  {
    guestName: {
      type: String,
      required: true,
      trim: true,
    },
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    guestAccount: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    demoGuest: { type: Boolean, default: false },
    checkIn: {
      type: Date,
      default: Date.now,
    },
    checkOut: {
      type: Date,
      default: null,
    },
    accessCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

staySchema.index({ accessCode: 1 }, { unique: true, partialFilterExpression: { active: true } });
staySchema.index({ room: 1 }, { unique: true, partialFilterExpression: { active: true } });

const Stay = mongoose.model("Stay", staySchema);

export default Stay;
