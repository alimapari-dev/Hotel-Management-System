import Room from "../models/Room.js";
import Stay from "../models/Stay.js";

export async function createRoomStay(roomId, fields) {
  const room = await Room.findOneAndUpdate(
    { _id: roomId, status: "ready", archived: { $ne: true } },
    { $set: { status: "occupied" } },
    { new: true },
  );
  if (!room) return null;
  try {
    const stay = await Stay.create({ ...fields, room: room._id });
    return { stay, room };
  } catch (error) {
    if (!(await Stay.exists({ room: room._id, active: true }))) {
      await Room.updateOne({ _id: room._id, status: "occupied" }, { $set: { status: "ready" } });
    }
    throw error;
  }
}
