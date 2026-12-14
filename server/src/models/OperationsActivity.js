import mongoose from "mongoose";

const schema = new mongoose.Schema({
  type: { type: String, required: true },
  message: { type: String, required: true },
  roomId: String,
  severity: String,
  ticketId: String,
  orderId: String,
  createdAt: { type: Date, default: Date.now },
});
schema.index({ createdAt: -1 });

export default mongoose.model("OperationsActivity", schema);
