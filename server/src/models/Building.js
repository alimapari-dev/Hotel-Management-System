import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
  name: { type: String, required: true, trim: true, maxlength: 64 },
}, { timestamps: true });
schema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const Building = mongoose.model("Building", schema);
export default Building;

export async function buildingExists(id) {
  return id === "main" || (typeof id === "string" && Boolean(await Building.exists({ _id: id })));
}

// Legacy rooms have no stored buildingId. Include them in scoped writes too.
export function buildingFilter(id) {
  return { buildingId: id === "main" ? { $in: [null, "main"] } : id };
}
