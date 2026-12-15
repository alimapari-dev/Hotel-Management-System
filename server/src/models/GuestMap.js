import mongoose from "mongoose";

const position = {
  x: { type: Number, min: 0, max: 1, required: true },
  y: { type: Number, min: 0, max: 1, required: true },
};
const asset = mongoose.Schema.Types.ObjectId;
const pointSchema = new mongoose.Schema(position, { _id: false });
const placeSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 120 },
  description: { type: String, maxlength: 2000 },
  location: { type: String, maxlength: 200 },
  hours: { type: String, maxlength: 200 },
  ...position,
  gallery: [asset],
  panorama: asset,
});
const mapContent = new mongoose.Schema({
  label: { type: String, required: true, maxlength: 120 },
  diagram: asset,
  aspectRatio: { type: Number, min: 0.1, max: 10, default: 1.6 },
  geometry: { type: [[pointSchema]], default: [] },
  places: { type: [placeSchema], default: [] },
}, { _id: false });

const schema = new mongoose.Schema({
  floor: { type: Number, unique: true, required: true },
  draft: { type: mapContent, required: true },
  publicMap: { type: mapContent, default: undefined },
  publishedAt: Date,
}, { timestamps: true, optimisticConcurrency: true });

export const GuestMap = mongoose.model("GuestMap", schema);

export const GuestMedia = mongoose.model("GuestMedia", new mongoose.Schema({
  kind: { type: String, required: true, enum: ["diagram", "gallery", "panorama"] },
  data: { type: Buffer, required: true },
  aspectRatio: Number,
}, { timestamps: true }));
