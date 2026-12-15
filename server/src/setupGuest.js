import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { setupGuestRequestCatalog } from "./services/guestRequestRouting.js";
import Room from "./models/Room.js";
import Stay from "./models/Stay.js";
import User from "./models/User.js";
import { demoGuestEnabled } from "./utils/guestIdentity.js";
import { createRoomStay } from "./utils/roomStay.js";

export async function setupDemoGuest() {
  if (!demoGuestEnabled()) {
    throw new Error("Demo setup requires ENABLE_GUEST_DEMO=true outside production.");
  }
  await Promise.all([Stay.init(), User.init()]);
  const rooms = await Room.find({ name: /^\s*(?:Room\s+)?201\s*$/i, archived: { $ne: true } });
  if (rooms.length > 1 || rooms.some((room) => room.kind !== "room")) {
    throw new Error("Room 201 is ambiguous. Resolve the room conflict before running demo setup.");
  }
  const loginId = "user1";
  const password = "12345678";
  let account = await User.findOne({ guestLoginId: loginId });
  if (account && (!account.demoGuest || !account.active || account.role !== "guest" ||
    !(await bcrypt.compare(password, account.passwordHash)))) {
    throw new Error("Login ID user1 conflicts with an existing account.");
  }
  let room = rooms[0];
  const active = room && await Stay.findOne({ room: room._id, active: true });
  if (active) {
    if (active.demoGuest && account && active.guestAccount?.equals(account._id)) {
      await Room.updateOne({ _id: room._id, status: "ready" }, { $set: { status: "occupied" } });
      return active;
    }
    throw new Error("Room 201 already has a conflicting active stay.");
  }
  if (room && room.status !== "ready") {
    throw new Error("Room 201 must be ready before creating a demo stay.");
  }
  if (!room) {
    room = await Room.findOneAndUpdate(
      { _id: "000000000000000000000201", name: "Room 201" },
      { $setOnInsert: {
        name: "Room 201", floor: 2, published: false,
        points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }],
      } },
      { upsert: true, new: true },
    );
  }
  if (!account) {
    account = await User.findOneAndUpdate(
      { guestLoginId: loginId, demoGuest: true },
      { $setOnInsert: {
        name: "Demo Guest", email: "user1-guest-demo@hotel3d.local", guestLoginId: loginId,
        passwordHash: await bcrypt.hash(password, 12), demoGuest: true, role: "guest",
      } },
      { upsert: true, new: true },
    );
  }
  const reservation = await createRoomStay(room._id, {
    guestName: account.name, guestAccount: account._id, demoGuest: true,
    accessCode: randomBytes(4).toString("hex").slice(0, 6).toUpperCase(),
  });
  if (!reservation) throw new Error("Room 201 is no longer available for the demo stay.");
  return reservation.stay;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv.includes("--demo");
  try {
    if (demo && !demoGuestEnabled()) throw new Error("Demo setup requires ENABLE_GUEST_DEMO=true outside production.");
    if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI before running guest setup.");
    await mongoose.connect(process.env.MONGODB_URI);
    if (demo) await setupDemoGuest();
    await setupGuestRequestCatalog({ reactivate: true });
    console.log(demo ? "Guest catalog and Room 201 demo stay are ready." : "Guest catalog is ready.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
