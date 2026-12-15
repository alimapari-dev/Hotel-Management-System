import mongoose from "mongoose";

const floorPlanLayoutSchema = new mongoose.Schema(
  {
    floorNumber: {
      type: Number,
      required: true,
      unique: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    published: {
      type: Boolean,
      default: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
    publishedBy: {
      type: String,
      default: "System",
      trim: true,
    },
    scalePixelsPerMeter: {
      type: Number,
      default: 50,
    },
    sourceType: {
      type: String,
      enum: ["manual", "sample", "image", "pdf", "ai_hybrid"],
      default: "manual",
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true },
);

const FloorPlanLayout = mongoose.model("FloorPlanLayout", floorPlanLayoutSchema);

export default FloorPlanLayout;
