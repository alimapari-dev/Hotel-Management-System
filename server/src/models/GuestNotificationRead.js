import mongoose from "mongoose";

const schema = new mongoose.Schema({
  stay: { type: mongoose.Schema.Types.ObjectId, required: true },
  notificationId: { type: String, required: true },
  readAt: { type: Date, required: true },
});
schema.index({ stay: 1, notificationId: 1 }, { unique: true });

export default mongoose.model("GuestNotificationRead", schema);
