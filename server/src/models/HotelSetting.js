import mongoose from "mongoose";

const hotelSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "default",
    },
    hotelName: {
      type: String,
      default: "Grand Horizon 3D Hotel",
      trim: true,
    },
    timezoneOffsetMinutes: {
      type: Number,
      default: 330,
    },
    escalationEnabled: {
      type: Boolean,
      default: true,
    },
    escalationCheckIntervalSeconds: {
      type: Number,
      default: 30,
      min: 10,
    },
    defaultSlaMinutes: {
      type: Number,
      default: 30,
      min: 5,
    },
    aiFloorplanEnabled: {
      type: Boolean,
      default: Boolean(process.env.GEMINI_API_KEY),
    },
    allowGuestCustomDining: {
      type: Boolean,
      default: true,
    },
    updatedByName: {
      type: String,
      default: "System",
      trim: true,
    },
  },
  { timestamps: true },
);

const HotelSetting = mongoose.model("HotelSetting", hotelSettingSchema);

export default HotelSetting;
