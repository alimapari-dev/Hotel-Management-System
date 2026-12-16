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
import { demoPlans } from "./utils/arrivalPlans.js";

export async function setupDemoGuest() {
  if (!demoGuestEnabled()) {
    throw new Error("Demo setup requires ENABLE_GUEST_DEMO=true outside production.");
  }
  await Promise.all([Stay.init(), User.init()]);
  const pending = [];
  for (const plan of demoPlans) pending.push(await checkPlan(plan));
  const stays = [];
  for (const item of pending) stays.push(await installPlan(item));
  return stays;
}

async function checkPlan(plan) {
  const { number, loginId, id } = plan;
  const rooms = await Room.find({
    $or: [
      { _id: id },
      { name: new RegExp("^\\s*(?:Room\\s+)?" + number + "\\s*$", "i"), archived: { $ne: true } },
    ],
  });
  if (
    rooms.length > 1 ||
    rooms.some(
      (r) => r.kind !== "room" || r.id !== id || r.archived || r.published || r.name !== plan.room.name,
    )
  ) {
    throw new Error("Room " + number + " conflicts with the example. Use an isolated demo database.");
  }
  const password = "12345678";
  let account = await User.findOne({ guestLoginId: loginId });
  if (
    account &&
    (!account.demoGuest ||
      !account.active ||
      account.role !== "guest" ||
      !(await bcrypt.compare(password, account.passwordHash)))
  ) {
    throw new Error("Login ID " + loginId + " conflicts with an existing account.");
  }
  let room = rooms[0];
  const active = room && (await Stay.findOne({ room: room._id, active: true }));
  if (active) {
    if (active.demoGuest && account && active.guestAccount?.equals(account._id)) {
      return { active, room, plan, account };
    }
    throw new Error("Room " + number + " already has a conflicting active stay.");
  }
  if (room && room.status !== "ready") {
    throw new Error("Room " + number + " must be ready before creating a demo stay.");
  }
  return { room, account, plan };
}

async function installPlan({ active, room, plan, account }) {
  const { id, loginId, number } = plan;
  const password = "12345678";
  if (!room) {
    room = await Room.create({ _id: id, ...plan.room });
  } else if (
    active &&
    number === "201" &&
    room.floor === 2 &&
    !room.walls.length &&
    !room.amenities.length &&
    JSON.stringify(room.points.map((p) => [p.x, p.y])) === "[[0,0],[5,0],[5,4],[0,4]]"
  ) {
    // Upgrade only the exact earlier demo footprint. Leave edited maps alone.
    await Room.updateOne({ _id: id, updatedAt: room.updatedAt }, { $set: plan.room });
  }
  if (active) {
    await Room.updateOne({ _id: id, status: "ready" }, { $set: { status: "occupied" } });
    return active;
  }
  if (!account) {
    account = await User.findOneAndUpdate(
      { guestLoginId: loginId, demoGuest: true },
      {
        $setOnInsert: {
          name: "Demo Guest " + number,
          email: loginId + "-guest-demo@hotel3d.local",
          guestLoginId: loginId,
          passwordHash: await bcrypt.hash(password, 12),
          demoGuest: true,
          role: "guest",
        },
      },
      { upsert: true, new: true },
    );
  }
  const reservation = await createRoomStay(room._id, {
    guestName: account.name,
    guestAccount: account._id,
    demoGuest: true,
    accessCode: randomBytes(4).toString("hex").slice(0, 6).toUpperCase(),
  });
  if (!reservation) throw new Error("Room " + number + " is no longer available for the demo stay.");
  return reservation.stay;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv.includes("--demo");
  try {
    if (demo && !demoGuestEnabled())
      throw new Error("Demo setup requires ENABLE_GUEST_DEMO=true outside production.");
    if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI before running guest setup.");
    await mongoose.connect(process.env.MONGODB_URI);
    if (demo) await setupDemoGuest();
    await setupGuestRequestCatalog({ reactivate: true });
    console.log(demo ? "Guest catalog and demo rooms 201–203 are ready." : "Guest catalog is ready.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
