import mongoose from "mongoose";

export const DINING_SERVICES = ["breakfast", "lunch", "dinner", "outside"];
export const DISH_DIETARY_LABELS = ["veg", "non_veg"];

const dishSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  dietary: {
    type: String,
    enum: DISH_DIETARY_LABELS,
    required: true,
    default: "veg",
  },
  description: {
    type: String,
    default: "",
    trim: true,
  },
  allergens: {
    type: String,
    default: "",
    trim: true,
  },
  imageUrl: {
    type: String,
    default: "",
    trim: true,
  },
  available: {
    type: Boolean,
    default: true,
  },
  dietaryTags: {
    type: [String],
    default: [],
  },
});

const serviceFields = {
  serviceStartTime: { type: String, required: true },
  serviceEndTime: { type: String, required: true },
  preorderCutoffTime: { type: String, required: true },
  orderingStartTime: { type: String, default: "" },
  orderingWindows: { type: [new mongoose.Schema({ start: String, end: String }, { _id: false })], default: [] },
  availableSlots: { type: [String], default: [] },
  dishes: { type: [dishSchema], default: [] },
  allowCustom: { type: Boolean, default: true },
};

const buffetMenuSchema = new mongoose.Schema({
  date: { type: String, required: true },
  service: { type: String, enum: DINING_SERVICES, required: true },
  ...serviceFields,
  draft: { type: new mongoose.Schema(serviceFields, { _id: false }), default: undefined },
  published: { type: Boolean, default: false },
  publishedAt: { type: Date, default: null },
  publications: [{
    timestamp: { type: Date, required: true },
    kind: { type: String, enum: ["published", "updated"], required: true },
  }],
  updatedBy: { type: String, default: "" },
}, { timestamps: true, optimisticConcurrency: true });

buffetMenuSchema.index({ date: 1, service: 1 }, { unique: true });

export default mongoose.model("BuffetMenu", buffetMenuSchema);
