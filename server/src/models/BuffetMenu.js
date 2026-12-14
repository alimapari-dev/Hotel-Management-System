import mongoose from "mongoose";

export const DINING_SERVICES = ["breakfast", "lunch", "dinner"];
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

const buffetMenuSchema = new mongoose.Schema(
  {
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
    serviceStartTime: {
      type: String,
      required: true,
      trim: true,
    },
    serviceEndTime: {
      type: String,
      required: true,
      trim: true,
    },
    preorderCutoffTime: {
      type: String,
      required: true,
      trim: true,
    },
    availableSlots: {
      type: [String],
      default: [],
    },
    dishes: {
      type: [dishSchema],
      default: [],
    },
    published: {
      type: Boolean,
      default: false,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    updatedBy: {
      type: String,
      default: "",
      trim: true,
    },
  },
  { timestamps: true },
);

buffetMenuSchema.index({ date: 1, service: 1 }, { unique: true });

const BuffetMenu = mongoose.model("BuffetMenu", buffetMenuSchema);

export default BuffetMenu;
