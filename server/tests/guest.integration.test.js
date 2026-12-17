import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import sharp from "sharp";
import { io } from "../../client/node_modules/socket.io-client/build/esm-debug/index.js";
import FloorPlanLayout from "../src/models/FloorPlanLayout.js";
import Issue from "../src/models/Issue.js";
import OperationsActivity from "../src/models/OperationsActivity.js";
import { DEFAULT_ROLE_PERMISSIONS } from "../src/utils/permissions.js";
import Room from "../src/models/Room.js";
import Stay from "../src/models/Stay.js";
import User from "../src/models/User.js";
import { getHotelNow } from "../src/utils/hotelTime.js";

const exec = promisify(execFile);
const serverDir = fileURLToPath(new URL("../", import.meta.url));
const secret = randomUUID();
const password = "integration-password";
const demo = { loginId: "user1", password: "12345678", roomNumber: "201" };
const geometry = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }];

function event(socket, name) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(name, handler);
      reject(new Error("Timed out waiting for " + name));
    }, 4000);
    function handler(value) {
      clearTimeout(timer);
      resolve(value);
    }
    socket.once(name, handler);
  });
}

async function freePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function createApi(port) {
  return async (path, { token, method = "GET", data, expect = 200 } = {}) => {
    const form = data instanceof FormData;
    const response = await fetch("http://127.0.0.1:" + port + "/api" + path, {
      method,
      headers: {
        ...(token && { Authorization: "Bearer " + token }),
        ...(data !== undefined && !form && { "Content-Type": "application/json" }),
      },
      body: form ? data : data === undefined ? undefined : JSON.stringify(data),
    });
    const type = response.headers.get("content-type");
    const result = type?.includes("json") ? await response.json() :
      type?.startsWith("image/") ? Buffer.from(await response.arrayBuffer()) : await response.text();
    const expected = Array.isArray(expect) ? expect : [expect];
    assert.ok(expected.includes(response.status), method + " " + path + " got " + response.status +
      " (" + JSON.stringify(result) + "), expected " + expected.join(" or "));
    return result;
  };
}

test("guest workflows across the real API, MongoDB and Socket.IO", { timeout: 60000 }, async (t) => {
  const mongo = new URL(process.env.GUEST_TEST_MONGODB_URI || "mongodb://127.0.0.1:27017");
  const dbName = "guest_integration_" + randomUUID().replaceAll("-", "");
  mongo.pathname = "/" + dbName;
  const port = await freePort();
  const env = {
    ...process.env, MONGODB_URI: mongo.href, ENABLE_GUEST_DEMO: "true",
    JWT_SECRET: secret, PORT: String(port), NODE_ENV: "test", TZ: "UTC",
  };
  const api = createApi(port);
  const sockets = [];
  let processHandle;
  await mongoose.connect(mongo.href, { serverSelectionTimeoutMS: 4000 });
  t.after(async () => {
    sockets.forEach((socket) => socket.disconnect());
    if (processHandle && processHandle.exitCode === null && processHandle.signalCode === null) {
      const done = once(processHandle, "exit");
      processHandle.kill();
      await done;
    }
    assert.equal(mongoose.connection.name, dbName);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const setup = (environment = env) => exec(process.execPath, ["src/setupGuest.js", "--demo"], { cwd: serverDir, env: environment });
  await assert.rejects(setup({ ...env, NODE_ENV: "production" }), /outside production/);
  await setup();
  await setup();
  assert.equal(await User.countDocuments({ guestLoginId: "user1" }), 1);
  assert.equal(await Stay.countDocuments({ demoGuest: true }), 3);
  const passwordHash = await bcrypt.hash(password, 4);
  const actors = [
    ["owner", "super_admin", "management"], ["admin", "admin", "management"], ["chef", "chef", "kitchen"],
    ["desk", "frontdesk", "frontdesk"], ["desk2", "frontdesk", "frontdesk"], ["cleaner", "housekeeping", "housekeeping"], ["tech", "maintenance", "it"],
    ["othertech", "maintenance", "it"], ["repair", "maintenance", "maintenance"], ["plumber", "maintenance", "plumber"],
  ];
  await User.create(actors.map(([name, role, department]) => ({
    name, email: name + "@integration.local", role, department, passwordHash,
  })));
  const otherRoom = await Room.create({ name: "Room 204", floor: 2, points: geometry });
  await FloorPlanLayout.create({ floorNumber: 2, label: "Second floor" });

  processHandle = spawn(process.execPath, ["src/index.js"], { cwd: serverDir, env, windowsHide: true });
  let output = "";
  processHandle.stdout.on("data", (chunk) => { output += chunk; });
  processHandle.stderr.on("data", (chunk) => { output += chunk; });
  for (let attempt = 0; attempt < 100 && !output.includes("API listening"); attempt += 1) {
    if (processHandle.exitCode !== null) break;
    await delay(50);
  }
  assert.match(output, /API listening/);

  async function signIn(data, expect = 200) {
    return api("/auth/guest-login", { method: "POST", data, expect });
  }
  async function connect(token) {
    const socket = io("http://127.0.0.1:" + port, { auth: { token }, autoConnect: false, reconnection: false, transports: ["websocket"] });
    sockets.push(socket);
    const ready = event(socket, token ? "session:ready" : "connect");
    socket.connect();
    await ready;
    return socket;
  }
  const staff = Object.fromEntries(await Promise.all(actors.map(async ([name]) => {
    const response = await api("/auth/login", { method: "POST", data: { email: name + "@integration.local", password } });
    return [name, response];
  })));
  const token = (name) => staff[name].token;
  const write = (name, path, method, data, expect = 200) => api(path, { token: token(name), method, data, expect });
  const guest = await signIn(demo);
  const guestApi = (path, options = {}) => api(path, { token: guest.token, ...options });
  const guestSocket = await connect(guest.token);
  const adminSocket = await connect(token("admin"));
  const anonymous = await connect();
  const anonymouslySeen = [];
  anonymous.onAny((name) => anonymouslySeen.push(name));
  const otherStay = await write("desk", "/stays/checkin", "POST",
    { roomId: otherRoom.id, guestName: "Guest next door" }, 201);
  const other = await signIn({ accessCode: otherStay.stay.accessCode });
  const otherSocket = await connect(other.token);
  const otherEvents = [];
  otherSocket.onAny((name) => otherEvents.push(name));

  await t.test("only the owner can move a room with its furniture while preserving live status", async () => {
    const original = await Room.create({
      name: "Builder test", floor: 3, points: geometry,
      amenities: [{ type: "bed", x: 1, y: 1, status: "needs_attention" }],
    });
    const payload = { updateAmenityPositions: true, rooms: [{
      _id: original.id, name: original.name, floor: 3,
      points: geometry.map(p => ({ ...p, x: p.x+6 })),
      amenities: [{ type: "bed", x: 7, y: 1, status: "working" }],
    }] };
    await write("admin", "/floorplans/commit", "POST", payload, 403);
    await Promise.all([
      event(adminSocket, "floorplan:updated"),
      write("owner", "/floorplans/commit", "POST", payload, 201),
    ]);
    const moved = await Room.findById(original.id);
    assert.equal(moved.points[0].x,6);
    assert.equal(moved.amenities[0].x,7);
    assert.equal(moved.amenities[0].status,"needs_attention");
  });

  await t.test("credentials, room ownership and provisioned guest accounts", async () => {
    assert.equal(guest.user.roomName, "Room 201");
    await signIn({ ...demo, password: "incorrect" }, 401);
    await signIn({ ...demo, roomNumber: "202" }, 401);
    await signIn({ roomNumber: "201" }, 400);
    await write("desk", "/stays/" + other.user.stayId + "/guest-login", "POST",
      { loginId: "second-guest", password }, 201);
    assert.equal((await signIn({ loginId: "second-guest", password, roomNumber: "204" })).user.stayId, other.user.stayId);
    for (const [i, type] of ["king","twin","suite"].entries()) {
      const credentials={...demo,loginId:"user"+(i+1),roomNumber:String(201+i)};
      for(const n of ["201","202","203"]) if(n!==credentials.roomNumber) await signIn({...credentials,roomNumber:n},401);
      const session=await signIn(credentials);
      const mine=await api("/guest/my-room",{token:session.token});
      assert.equal(mine.room.name,"Room "+credentials.roomNumber);
      assert.equal(mine.room.arrival.key,type);
      assert.equal(mine.room.amenities.filter(a=>a.type==="bed").length,i===1?2:1);
      assert.equal(mine.room.walls.filter(w=>w.type==="door").length,1);
    }
    await write("desk", "/stays/" + other.user.stayId + "/guest-login", "POST",
      { loginId: "second-guest", password: "different-password" }, 409);
    const home = await guestApi("/guest/my-room");
    assert.equal(home.stay.accessCode, undefined);
    assert.equal(home.stay.guestAccount, undefined);
    await guestApi("/rooms/" + otherRoom.id, { expect: 403 });
    await guestApi("/stays", { expect: 403 });
    await guestApi("/super-admin/guest-map", { expect: 403 });
    assert.ok(Array.isArray(await write("admin", "/admin/staff", "GET")));
    await write("admin", "/dashboard/summary", "GET");
    await write("owner", "/super-admin/analytics", "GET");
    await write("desk", "/stays", "GET");
  });

  let oldTicket;
  await t.test("every catalog category routes to its team and completes the ticket lifecycle", async () => {
    const home = await guestApi("/guest/my-room");
    const teams = [
      ["Room service", "desk"], ["Wi-Fi", "tech"], ["Cleaning", "cleaner"],
      ["TV", "repair"], ["AC", "repair"], ["Water", "plumber"], ["Other issue", "desk"],
    ];
    for (const [category, actor] of teams) {
      const entry = home.catalog.find((item) => item.category === category);
      assert.ok(entry, category);
      const fields = { catalogEntryId: entry._id, note: "A specific problem", submissionKey: randomUUID() };
      if (category === "Other issue") {
        await guestApi("/issues", { method: "POST", data: fields, expect: 400 });
        fields.title = "Lost property";
      }
      if (category === "Wi-Fi") {
        const photo = await sharp({ create: { width: 24, height: 24, channels: 3, background: "red" } }).png().toBuffer();
        fields.imageUrl = "data:image/png;base64," + photo.toString("base64");
      }
      await guestApi("/issues", { method: "POST", data: { ...fields, roomId: otherRoom.id }, expect: 403 });
      const newEvent = event(adminSocket, "issue:created");
      const [ticket, retry] = await Promise.all([
        guestApi("/issues", { method: "POST", data: fields, expect: [200, 201] }),
        guestApi("/issues", { method: "POST", data: fields, expect: [200, 201] }),
      ]);
      const managementTicket = await newEvent;
      assert.equal(ticket._id, retry._id);
      assert.equal(ticket.category, category);
      if (fields.title) {
        assert.equal(ticket.issue, fields.title);
        assert.equal(managementTicket.assignedTeam, "frontdesk");
      }
      if (fields.imageUrl) assert.match(managementTicket.imageUrl, /^data:image\/webp/);
      const path = "/issues/" + ticket._id;
      await guestApi(path + "/status", { method: "PATCH", data: { status: "accepted" }, expect: 403 });
      const wrongTeam = actor === "cleaner" ? "repair" : "cleaner";
      await write(wrongTeam, path + "/status", "PATCH", { status: "accepted" }, 403);
      await write("admin", path, "PATCH", { assignedTo: staff[actor].user.id }, 409);
      const stage = event(guestSocket, "issue:updated");
      await write("owner", path + "/status", "PATCH", { status: "accepted" });
      assert.equal((await stage).status, "accepted");
      await write("admin", path, "PATCH", { assignedTo: staff[wrongTeam].user.id }, 400);
      await write("admin", path, "PATCH", { assignedTo: staff[actor].user.id, internalNotes: "private notes" });
      await write(actor, path + "/status", "PATCH", { status: "in_progress" }, 409);
      if (actor === "tech") await write("othertech", path + "/status", "PATCH", { status: "on_the_way" }, 403);
      const travel = event(guestSocket, "issue:updated");
      const concurrent = await Promise.all([
        write(actor, path + "/status", "PATCH", { status: "on_the_way" }, [200, 409]),
        write(actor, path + "/status", "PATCH", { status: "on_the_way" }, [200, 409]),
      ]);
      assert.equal(concurrent.filter((item) => item.status === "on_the_way").length, 1);
      const live = await travel;
      assert.equal(live.status, "on_the_way");
      assert.equal(live.assignedToName, actor);
      assert.equal(live.assignedTo, undefined);
      assert.equal(live.history[0].actorName, undefined);
      await write(actor, path + "/status", "PATCH", { status: "in_progress" });
      await write(actor, path + "/status", "PATCH", {
        status: "resolved", resolutionNotes: "private resolution", guestResolution: "Service restored.",
      });
      const stored = (await guestApi("/issues")).find((issue) => issue._id === ticket._id);
      assert.deepEqual(stored.history.map((item) => item.status),
        ["open", "accepted", "assigned", "on_the_way", "in_progress", "resolved"]);
      assert.ok(stored.history.every((item) => Number.isFinite(Date.parse(item.timestamp))));
      assert.equal(stored.resolutionNotes, "Service restored.");
      assert.equal(stored.internalNotes, undefined);
      assert.equal(stored.reportedBy, undefined);
      oldTicket = { fields, ticket };
    }
    const unrelated = await guestApi("/issues", { method: "POST", data: { ...oldTicket.fields, submissionKey: randomUUID() }, expect: 201 });
    assert.notEqual(unrelated._id, oldTicket.ticket._id);
    assert.equal((await api("/issues", { token: other.token })).length, 0);
    assert.equal(otherEvents.some((name) => name.startsWith("issue:") || name.startsWith("stay:")), false);
    const roomAlerts = await write("admin", "/issues?activeOnly=true&room=" + guest.user.roomId, "GET");
    assert.ok(roomAlerts.some((item) => item._id === unrelated._id));
  });

  await t.test("a replacement frontend can create written requests without catalog or room fields", async () => {
    const examples = [
      ["Could you bring room service?", "Room service", "frontdesk"],
      ["Wi-Fi stopped working", "Wi-Fi", "it"],
      ["Please send housekeeping", "Cleaning", "housekeeping"],
      ["The television will not turn on", "TV", "maintenance"],
      ["A/C is making noise", "AC", "maintenance"],
      ["Geyser is broken", "Water", "plumber"],
      ["A package has not arrived", "Other issue", "frontdesk"],
      ["The TV and Wi-Fi both stopped", "Other issue", "frontdesk"],
    ];
    const path = "/guest/requests";
    const submit = (data, expect = 201) => guestApi(path, { method: "POST", data, expect });
    const draft = { title: "Wi-Fi stopped working", description: "It was working this morning.", submissionKey: randomUUID() };
    await api(path, { method: "POST", data: draft, expect: 401 });
    await write("admin", path, "POST", draft, 403);
    await submit({ ...draft, roomId: otherRoom.id }, 400);
    await submit({ ...draft, assignedTeam: "it" }, 400);
    await submit({ ...draft, title: " " }, 400);
    await submit({ ...draft, description: { note: "invalid" } }, 400);
    await submit({ ...draft, imageUrl: "https://illustration.invalid/file" }, 400);
    await submit({ ...draft, submissionKey: undefined }, 400);
    let first;
    for (const [title, category, team] of examples) {
      const incoming = event(adminSocket, "issue:created");
      const request = title === draft.title ? draft : { ...draft, title, submissionKey: randomUUID() };
      const ticket = await submit(request);
      const operational = await incoming;
      assert.equal(ticket.issue, title);
      assert.equal(ticket.note, request.description);
      assert.equal(ticket.category, category);
      assert.equal(operational.assignedTeam, team);
      assert.equal(operational.submissionFingerprint, undefined);
      assert.equal(ticket.room, guest.user.roomId);
      if (title === draft.title) first = ticket;
    }
    assert.equal((await submit(draft, 200))._id, first._id);
    await submit({ ...draft, description: "Edited request." }, 409);
    const concurrent = { ...draft, submissionKey: randomUUID() };
    const [left, right] = await Promise.all([submit(concurrent, [200, 201]), submit(concurrent, [200, 201])]);
    assert.equal(left._id, right._id);

    const catalog = await write("admin", "/catalog", "GET");
    const general = catalog.find((item) => item.category === "Other issue" && item.issue === "Other issue");
    await write("admin", "/catalog/" + general._id, "PUT", { responsibleTeam: "housekeeping" });
    const incoming = event(adminSocket, "issue:created");
    await submit({ ...draft, title: "A package has not arrived", submissionKey: randomUUID() });
    assert.equal((await incoming).assignedTeam, "housekeeping");
    await write("admin", "/catalog/" + general._id, "PUT", { responsibleTeam: "frontdesk" });
  });

  await t.test("configured facilities stay separate from rooms across reports, staff queues and the map", async () => {
    const path = "/super-admin/guest-map/3";
    const names = ["Clubhouse", "Swimming pool", "Garden", "Dining room", "Cafeteria", "Reading room"];
    const draft = await write("owner", path, "PUT", {
      label: "Public facilities", places: names.map((name) => ({ name, x: 0.4, y: 0.5, gallery: [] })),
    });
    const submit = (data, expect = 201) => guestApi("/guest/requests", { method: "POST", data, expect });
    const fields = {
      title: "Fixture problem", description: "Please have the front desk arrange help.",
      facilityFloor: 3, facilityId: draft.draft.places[0]._id, submissionKey: randomUUID(),
    };
    await submit(fields, 404);
    const published = await write("owner", path + "/publish", "PATCH", { published: true, version: draft.__v });
    await submit({ ...fields, facilityFloor: 2 }, 404);
    await submit({ ...fields, amenity: "TV" }, 400);
    const deskSocket = await connect(token("desk"));
    const techSocket = await connect(token("tech"));
    const techEvents = [];
    techSocket.onAny((eventName, payload) => techEvents.push({ eventName, payload }));
    const reportEvent = event(deskSocket, "issue:created");
    const guestEvent = event(guestSocket, "issue:created");
    const original = await submit(fields);
    for (const actual of [await guestEvent, original]) {
      assert.equal(actual.room, null);
      assert.equal(actual.location.kind, "facility");
      assert.equal(actual.location.name, "Clubhouse");
      assert.equal(actual.location.floor, 3);
      assert.equal(actual.location.x, undefined);
    }
    const task = await reportEvent;
    assert.equal(task.location.name, "Clubhouse");
    assert.equal(task.stay, undefined);
    assert.equal(task.internalNotes, undefined);
    assert.equal((await submit(fields, 200))._id, original._id);
    await submit({ ...fields, facilityId: published.publicMap.places[1]._id }, 409);
    for (const facility of published.publicMap.places.slice(1)) {
      const independent = await submit({ ...fields, facilityId: facility._id, submissionKey: randomUUID() });
      assert.notEqual(independent._id, original._id);
      assert.equal(independent.location.name, facility.name);
      assert.equal(independent.room, null);
    }
    const legacy = await guestApi("/issues", { method: "POST", data: {
      facilityId: fields.facilityId, facilityFloor: 3, catalogEntryId: (await guestApi("/guest/my-room")).catalog
        .find((item) => item.category === "Other issue")._id,
      title: "A second independent concern", note: fields.description, submissionKey: randomUUID(),
    }, expect: 201 });
    assert.equal(legacy.location.name, "Clubhouse");
    await Room.updateOne({ _id: guest.user.roomId }, { $set: { amenities: [{ type: "TV", x: 2, y: 2 }] } });
    const roomTicket = await submit({ title: "TV stopped working", description: "Screen is blank.", amenity: "TV", submissionKey: randomUUID() });
    assert.equal(roomTicket.room, guest.user.roomId);
    assert.equal(roomTicket.amenity, "TV");
    assert.equal(roomTicket.location.kind, "room");
    assert.equal((await guestApi("/guest/my-room")).issues.filter((ticket) => ticket.location.kind === "facility").length, 7);
    assert.ok(!(await guestApi("/issues?room=" + guest.user.roomId)).some((item) => item._id === original._id));
    assert.ok(!(await api("/issues", { token: other.token })).some((item) => item._id === original._id));
    const staffMap = await write("tech", "/issues?view=map", "GET");
    assert.equal(staffMap.some((item) => item._id === original._id), false);
    const redacted = staffMap.find((item) => item._id === roomTicket._id);
    assert.equal(redacted.redacted, true);
    assert.equal(redacted.note, undefined);
    assert.equal((await write("chef", "/issues", "GET", undefined, 403)).error.length > 0, true);
    assert.ok(!techEvents.some(({ eventName, payload }) => eventName === "issue:created" && payload?._id === original._id));
    assert.ok(techEvents.some(({ eventName }) => eventName === "issue:map_changed"));

    const summary = await write("admin", "/dashboard/summary", "GET");
    assert.ok(summary.openIssuesByLocation.some((item) => item.kind === "facility" && item.name === "Clubhouse" && item.count === 2));
    assert.ok(summary.openIssuesByLocation.some((item) => item.kind === "room" && item.name === "Room 201"));
    assert.ok(await OperationsActivity.exists({ ticketId: original._id }));
    await write("owner", path + "/publish", "PATCH", { published: false, version: published.__v });
    await submit({ ...fields, submissionKey: randomUUID() }, 404);
    assert.equal((await submit(fields, 200)).location.name, "Clubhouse");
  });

  await t.test("eligibility, stale writes, reassignment, persisted SLA and reopening", async () => {
    const title = "Unattended delivery";
    const started = Date.now() - 60 * 60 * 1000;
    const guestTicket = await guestApi("/guest/requests", { method: "POST", expect: 201,
      data: { title, description: "Parcel assistance needed.", submissionKey: randomUUID() } });
    const path = "/issues/" + guestTicket._id;
    await Issue.collection.updateOne({ _id: new mongoose.Types.ObjectId(guestTicket._id) }, {
      $unset: { startedAt: 1 }, $set: { createdAt: new Date(started), slaTargetMinutes: 10 },
    });
    const read = async () => (await write("admin", "/issues", "GET")).find((item) => item._id === guestTicket._id);
    const current = await read();
    assert.equal(current.escalated, false);
    assert.equal(current.overdue, true);
    assert.equal(Date.parse(current.slaDueAt), started + 600000);
    assert.ok((await write("admin", "/dashboard/summary", "GET")).ticketQueue.some((item) => item.id === current._id && item.overdue));

    const accepted = await write("owner", path + "/status", "PATCH", { status: "accepted", version: current.__v });
    await write("admin", path, "PATCH", { assignedTo: staff.chef.user.id, version: accepted.__v }, 400);
    await write("admin", path, "PATCH", { assignedTo: staff.cleaner.user.id, version: accepted.__v }, 400);
    const staffPath = "/admin/staff/" + staff.desk2.user.id + "/availability";
    for (const availability of ["busy", "off_duty"]) {
      await write("admin", staffPath, "PATCH", { availability });
      await write("admin", path, "PATCH", { assignedTo: staff.desk2.user.id, version: accepted.__v }, 409);
    }
    await write("admin", staffPath, "PATCH", { availability: "available" });

    const firstSocket = await connect(token("desk"));
    const secondSocket = await connect(token("desk2"));
    const firstAssigned = event(firstSocket, "issue:updated");
    const assigned = await write("admin", path, "PATCH", {
      version: accepted.__v, assignedTo: staff.desk.user.id, priority: "critical", internalNotes: "Private dispatch instruction",
    });
    const staffPayload = await firstAssigned;
    assert.equal(staffPayload._id, assigned._id);
    assert.equal(staffPayload.internalNotes, undefined);
    await write("admin", path, "PATCH", { version: accepted.__v, internalNotes: "spurious overwrite" }, 409);
    await write("desk2", path + "/status", "PATCH", { status: "accepted" }, 403);
    const acknowledged = await write("desk", path + "/status", "PATCH", { status: "accepted", expectedStatus: "assigned" });
    assert.equal(acknowledged.status, "assigned");
    assert.ok(acknowledged.assignmentAcceptedAt);
    await write("desk", path + "/status", "PATCH", { status: "on_the_way" });
    const working = await write("desk", path + "/status", "PATCH", { status: "in_progress" });

    const reassignmentEvent = event(secondSocket, "issue:updated");
    const removal = event(firstSocket, "issue:queue_changed");
    const guestUpdate = event(guestSocket, "issue:updated");
    const reassigned = await write("admin", path, "PATCH", { assignedTo: staff.desk2.user.id, version: working.__v });
    await removal;
    assert.equal((await reassignmentEvent).assignedToName, "desk2");
    const guestSafe = await guestUpdate;
    assert.equal(guestSafe.assignedToName, "desk2");
    assert.equal(guestSafe.internalNotes, undefined);
    assert.equal(reassigned.status, "assigned");
    assert.equal(Date.parse(reassigned.startedAt), started);
    assert.equal(reassigned.slaDueAt, current.slaDueAt);
    await write("desk", path + "/status", "PATCH", { status: "resolved" }, 403);
    assert.ok(!(await write("desk", "/issues", "GET")).some((item) => item._id === guestTicket._id));
    const summary = await write("admin", "/dashboard/summary", "GET");
    assert.ok(summary.staffWorkload.some((item) => item.name === "desk2" && item.active > 0 && item.overdue > 0));
    const freshSocket = await connect(token("admin"));
    freshSocket.disconnect();
    assert.ok((await read()).elapsedMs >= 60 * 60 * 1000);

    await write("desk2", path + "/status", "PATCH", { status: "accepted" });
    await write("desk2", path + "/status", "PATCH", { status: "on_the_way" });
    await write("desk2", path + "/status", "PATCH", { status: "in_progress" });
    const closed = await write("desk2", path + "/status", "PATCH", { status: "resolved", guestResolution: "Parcel found." });
    assert.ok(closed.resolutionDurationMs >= 60 * 60 * 1000);
    assert.equal((await read()).resolutionDurationMs, closed.resolutionDurationMs);
    await write("desk2", path + "/status", "PATCH", { status: "open", reason: "Guest called back" }, 403);
    await write("owner", path + "/status", "PATCH", { status: "open" }, 400);
    const reopened = await write("owner", path + "/status", "PATCH", { status: "open", reason: "Follow-up requested" });
    assert.equal(reopened.resolvedAt, null);
    assert.equal(reopened.assignedTo, null);
    assert.equal(reopened.startedAt, reassigned.startedAt);
    assert.equal(reopened.history.find((entry) => entry.status === "resolved").durationMs, closed.resolutionDurationMs);
    assert.equal((await read()).internalNotes, "Private dispatch instruction");
    assert.ok((await guestApi("/guest/notifications")).notifications.some((item) => item.title === "Request reopened"));
    const audits = await write("owner", "/super-admin/audit-logs?actionType=TICKET_REOPENED", "GET");
    assert.ok(audits.some((entry) => entry.resourceId === guestTicket._id));
  });

  let regularOrder;
  await t.test("publishing, draft privacy, persistent notices, and kitchen ordering rules", async () => {
    // Move the configured hotel clock near 08:00 at minute precision, independently of host time.
    const now = new Date();
    const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
    const targetOffset = ((480 - utcMinutes + 2160) % 1440) - 720;
    await write("owner", "/super-admin/settings", "PUT", { timezoneOffsetMinutes: targetOffset });
    const night = getHotelNow(now, targetOffset);
    const overview = await guestApi("/dining/today");
    assert.equal(overview.hotelNow.date, night.date);
    assert.equal(overview.hotelNow.time.slice(0, 2), "08");
    const menu = {
      date: overview.hotelNow.date, service: "breakfast", serviceStartTime: "09:00",
      serviceEndTime: "12:00", preorderCutoffTime: "10:00", availableSlots: ["09:00", "10:00", "11:30"],
      dishes: [{ name: "Fruit bowl", dietary: "veg", allergens: "kiwi", available: true }, { name: "Unavailable cake", available: false }],
    };
    await write("chef", "/dining/menus", "PUT", { ...menu, published: false });
    assert.equal((await guestApi("/dining/today")).menus.length, 0);
    const publication = event(guestSocket, "guest:menu_changed");
    let saved = await write("chef", "/dining/menus", "PUT", { ...menu, published: true });
    await publication;
    const menus = await guestApi("/dining/today");
    assert.equal(menus.menus[0].updatedBy, undefined);
    assert.equal(menus.menus[0].dishes[1].available, false);
    const notices = () => guestApi("/guest/notifications");
    const first = (await notices()).notifications.find((item) => item.type === "menu");
    assert.equal(first.title, "Breakfast menu published");
    assert.equal(first.readAt, null);
    await guestApi("/guest/notifications/" + first.id + "/read", { method: "PATCH", expect: 204 });
    assert.ok((await notices()).notifications.find((item) => item.id === first.id).readAt);
    await write("chef", "/dining/menus", "PUT", { ...menu, published: true });
    assert.equal((await notices()).notifications.filter((item) => item.type === "menu").length, 1);

    const draft = await write("chef", "/dining/menus", "PUT", {
      ...menu, published: false, dishes: [{ name: "Draft dish" }],
    });
    assert.ok(draft.hasDraft);
    assert.equal((await guestApi("/dining/today")).menus[0].dishes[0].name, "Fruit bowl");
    assert.equal((await notices()).notifications.filter((item) => item.type === "menu").length, 1);
    const change = event(guestSocket, "guest:menu_changed");
    saved = await write("chef", "/dining/menus", "PUT", {
      ...menu, published: true, dishes: saved.dishes.map((item, index) => ({ ...item, description: index === 0 ? "Seasonal fruit" : "" })),
    });
    await change;
    assert.equal((await notices()).notifications.filter((item) => item.type === "menu").length, 2);
    const retryGuest = await signIn({ accessCode: otherStay.stay.accessCode });
    const lateNotices = await api("/guest/notifications", { token: retryGuest.token });
    assert.ok(lateNotices.notifications.some((item) => item.type === "menu"));

    const order = (data, expect = 201) => guestApi("/dining/preorders", { method: "POST", data, expect });
    const base = { service: menu.service, date: menu.date, requestedTime: "09:00", servings: 2, dishId: saved.dishes[0]._id };
    await order({ ...base, dishId: saved.dishes[1]._id }, 400);
    await order({ ...base, requestedTime: "08:30" }, 400);
    await order({ ...base, servings: 21 }, 400);
    await order({ ...base, roomId: otherRoom.id }, 403);
    await write("chef", "/dining/menus", "PUT", { ...menu, service: "lunch", preorderCutoffTime: "07:00", published: true });
    await order({ ...base, service: "lunch" }, 400);
    const request = { ...base, allergyInfo: "Peanuts", dietaryNotes: "No dairy", submissionKey: randomUUID() };
    const adminOrderEvent = event(adminSocket, "dining:preorder_created");
    const [posted, repeated] = await Promise.all([order(request, [200, 201]), order(request, [200, 201])]);
    const adminOrder = await adminOrderEvent;
    assert.match(adminOrder.reference, /^ORD-/);
    assert.equal(adminOrder.allergyInfo, "Peanuts");
    assert.equal(posted._id, repeated._id);
    regularOrder = posted;
    assert.equal(regularOrder.allergyInfo, "Peanuts");
    assert.equal(regularOrder.roomName, undefined);
    await api("/dining/preorders/" + regularOrder._id, { token: other.token, expect: 403 });
    const act = (item, payload, expect = 200) => write("chef", "/dining/preorders/" + item._id, "PATCH", payload, expect);
    await act(regularOrder, { action: "confirm" }, 400);
    const confirmation = event(guestSocket, "dining:preorder_updated");
    await act(regularOrder, { action: "confirm", allergyConfirmed: true });
    assert.equal((await confirmation).allergyConfirmed, true);
    await write("desk", "/dining/preorders/" + regularOrder._id, "PATCH", { action: "advance" }, 403);
    for (const [from, to] of [["confirmed", "preparing"], ["preparing", "ready"], ["ready", "served"]]) {
      const [firstAdvance, secondAdvance] = await Promise.all([
        act(regularOrder, { action: "advance", expectedStatus: from }, [200, 409]),
        act(regularOrder, { action: "advance", expectedStatus: from }, [200, 409]),
      ]);
      assert.equal([firstAdvance, secondAdvance].filter((item) => item.status === to).length, 1);
    }

    const custom = { ...base, requestType: "custom", customRequestText: "Rice with vegetables" };
    const a = await order(custom);
    const b = await order(custom);
    const c = await order(custom);
    assert.equal(a.status, "pending");
    const proposed = await act(a, { action: "suggest", suggestedTime: "10:00" });
    await act(b, { action: "suggest", suggestedTime: "11:30" });
    await act(c, { action: "decline", reason: "Ingredients unavailable" });
    const respond = (item, data, expect = 200) => guestApi("/dining/preorders/" + item._id + "/respond", { method: "POST", data, expect });
    await respond(a, { accept: "true" }, 400);
    await respond(a, { accept: true, suggestedTime: "09:00" }, 409);
    assert.equal((await respond(a, { accept: true, suggestedTime: "10:00", suggestedAt: proposed.suggestedAt })).confirmedTime, "10:00");
    assert.equal((await respond(b, { accept: false })).status, "declined");
    const afterReply = await write("admin", "/dining/preorders?date=" + menu.date, "GET");
    assert.ok(afterReply.preorders.find((item) => item._id === a._id).timeline.some((entry) => entry.response === "accepted"));
    assert.ok(afterReply.preorders.find((item) => item._id === b._id).timeline.some((entry) => entry.response === "declined"));
    assert.ok(afterReply.preorders.find((item) => item._id === regularOrder._id).timeline.some((entry) => entry.status === "served"));
    const managerDashboard = await write("admin", "/dashboard/summary", "GET");
    assert.ok(managerDashboard.kitchen.statuses.some((item) => item.label === "served" && item.count > 0));
    assert.ok(managerDashboard.kitchen.orders.length > 0);
    const deskDashboard = await write("desk", "/dashboard/summary", "GET");
    assert.equal(deskDashboard.kitchen.orders.length, 0);
    assert.equal(JSON.stringify(deskDashboard).includes("Peanuts"), false);
    assert.equal((await guestApi("/dining/preorders/" + c._id)).declineReason, "Ingredients unavailable");

    const outside = { ...menu, service: "outside", orderingStartTime: "09:00", preorderCutoffTime: "10:00",
      serviceStartTime: "10:05", serviceEndTime: "12:00", availableSlots: ["11:30"], published: true };
    let available = await write("chef", "/dining/menus", "PUT", outside);
    const offHours = { ...base, service: "outside", requestedTime: "11:30", dishId: available.dishes[0]._id };
    await order(offHours, 400);
    available = await write("chef", "/dining/menus", "PUT", { ...outside, dishes: available.dishes,
      orderingWindows: [{ start: "07:45", end: "07:59" }, { start: "08:30", end: "09:00" }],
    });
    await order(offHours, 400);
    available = await write("chef", "/dining/menus", "PUT", { ...outside, orderingStartTime: "07:45", dishes: available.dishes });
    await order({ ...offHours, dishId: available.dishes[0]._id });
    await write("chef", "/dining/menus", "PUT", { ...outside, orderingStartTime: "07:45", preorderCutoffTime: "07:55", dishes: available.dishes });
    await order(offHours, 400);
    const orderNotices = (await notices()).notifications.filter((item) => item.type === "order");
    assert.ok(["Confirmed", "New time proposed", "Preparing", "Ready", "Served", "Declined"]
      .every((title) => orderNotices.some((item) => item.title === title)));
    assert.ok(!(await api("/guest/notifications", { token: other.token })).notifications.some((item) => item.type === "order"));
    await api("/guest/notifications/" + orderNotices[0].id + "/read", { token: other.token, method: "PATCH", expect: 404 });
    assert.equal(otherEvents.some((name) => name.startsWith("dining:preorder")), false);
  });

  await t.test("guest map publishes only public structure and referenced images", async () => {
    const ownerPath = "/super-admin/guest-map";
    const builder = await write("owner", ownerPath + "/2/builder", "GET");
    assert.ok(builder.geometry.length);
    assert.equal(JSON.stringify(builder).includes("Room 202"), false);
    const upload = async (kind, width, height, expect = 201) => {
      const image = await sharp({ create: { width, height, channels: 3, background: "orange" } }).png().toBuffer();
      const body = new FormData();
      body.append("image", new Blob([image], { type: "image/png" }), "test.png");
      return write("owner", ownerPath + "/media/" + kind, "POST", body, expect);
    };
    await upload("panorama", 512, 512, 400);
    const [panorama, diagram, first, replacement] = await Promise.all([
      upload("panorama", 1024, 512), upload("diagram", 640, 480), upload("gallery", 120, 80), upload("gallery", 120, 80),
    ]);
    const draft = { ...builder, diagram: diagram.id, places: [{
      name: "Swimming pool", description: "Test facility", hours: "08:00–17:00", location: "South wing",
      x: 0.25, y: 0.7, gallery: [first.id], panorama: panorama.id,
    }] };
    let floor = await write("owner", ownerPath + "/2", "PUT", draft);
    assert.deepEqual(await guestApi("/guest/map"), []);
    await guestApi("/guest/map/media/" + panorama.id, { expect: 404 });
    await write("chef", ownerPath + "/2", "PUT", draft, 403);
    floor = await write("owner", ownerPath + "/2/publish", "PATCH", { published: true, version: floor.__v });
    const map = (await guestApi("/guest/map"))[0];
    assert.equal(map.places[0].name, "Swimming pool");
    assert.equal(map.places[0].hours, "08:00–17:00");
    assert.equal(map.places[0].x, 0.25);
    assert.equal(map.draft, undefined);
    const media = await guestApi("/guest/map/media/" + panorama.id);
    const metadata = await sharp(media).metadata();
    assert.equal(metadata.width / metadata.height, 2);

    floor = await write("owner", ownerPath + "/2", "PUT", {
      ...floor.draft, version: floor.__v, places: [{ ...floor.draft.places[0], name: "Garden", gallery: [replacement.id, first.id] }],
    });
    assert.equal((await guestApi("/guest/map"))[0].places[0].name, "Swimming pool");
    await guestApi("/guest/map/media/" + replacement.id, { expect: 404 });
    floor = await write("owner", ownerPath + "/2/publish", "PATCH", { published: true, version: floor.__v });
    const reloaded = (await guestApi("/guest/map"))[0];
    assert.equal(reloaded.places[0].name, "Garden");
    assert.deepEqual(reloaded.places[0].gallery, [replacement.id, first.id]);
    floor = await write("owner", ownerPath + "/2", "PUT", { ...floor.draft, version: floor.__v,
      places: [{ ...floor.draft.places[0], gallery: [replacement.id], panorama: null }],
    });
    floor = await write("owner", ownerPath + "/2/publish", "PATCH", { published: true, version: floor.__v });
    await guestApi("/guest/map/media/" + first.id, { expect: 404 });
    await guestApi("/guest/map/media/" + panorama.id, { expect: 404 });
    floor = await write("owner", ownerPath + "/2/publish", "PATCH", { published: false, version: floor.__v });
    assert.deepEqual(await guestApi("/guest/map"), []);
    await guestApi("/guest/map/media/" + diagram.id, { expect: 404 });
    await write("owner", ownerPath + "/2", "DELETE", { version: floor.__v }, 204);
  });

  await t.test("direct dispatch, limited front desk access and concurrent self-assignment", async () => {
    const entry = (await guestApi("/guest/my-room")).catalog.find(item => item.category === "Wi-Fi");
    const create = () => write("owner", "/issues", "POST", {
      catalogEntryId: entry._id, roomId: otherRoom.id, note: "Weak signal",
    }, 201);
    const roster = await write("desk","/issues/assignees","GET");
    assert.ok(roster.some(person => person._id === staff.tech.user.id));
    assert.ok(roster.every(person => !person.email && !person.passwordHash));
    await write("desk","/admin/staff","GET",undefined,403);
    await write("tech","/issues/assignees","GET",undefined,403);
    for (const actor of ["admin","desk"]) {
      const ticket = await create();
      const path = "/issues/" + ticket._id;
      const current = await write("admin",path,"PATCH",{ internalNotes:"Manager only" });
      const inQueue = (await write("desk","/issues?view=dispatch","GET")).find(t => t._id === ticket._id);
      assert.equal(inQueue.internalNotes,undefined);
      const assignment = { assignedTo: staff.tech.user.id, version:current.__v };
      await write("desk",path,"PATCH",{ ...assignment, priority:"critical" },403);
      await write("desk",path,"PATCH",{ ...assignment, internalNotes:"Unexpected edit" },403);
      await write(actor,path,"PATCH",{ ...assignment, assignedTo:staff.cleaner.user.id },400);
      const assigned = await write(actor,path,"PATCH",assignment);
      assert.equal(assigned.assignedTo.name,"tech");
      assert.equal(assigned.status,"assigned");
      assert.deepEqual(assigned.history.slice(-2).map(e=>e.status),["accepted","assigned"]);
      if (actor === "desk") assert.equal(assigned.internalNotes,undefined);
      await write("othertech",path+"/status","PATCH",{status:"assigned"},403);
      await write("owner",path+"/status","PATCH",{status:"resolved"});
    }
    const ticket = await create();
    const path = "/issues/" + ticket._id;
    const claim = {status:"assigned", version:ticket.__v, expectedStatus:"open"};
    await write("cleaner",path+"/status","PATCH",claim,403);
    const attempts = await Promise.all(["tech","othertech"].map(actor =>
      write(actor,path+"/status","PATCH",claim,[200,403,409])));
    const successful = attempts.filter(t => t.status === "assigned");
    assert.equal(successful.length,1);
    assert.ok(successful[0].assignmentAcceptedAt);
    await write(successful[0].assignedTo.name,path+"/status","PATCH",{status:"on_the_way"});
    const grants = DEFAULT_ROLE_PERMISSIONS.frontdesk.permissions;
    await write("owner","/super-admin/permissions/frontdesk","PUT",{permissions:grants.filter(p=>p!=="ops.tickets.assign")});
    await write("desk","/issues/assignees","GET",undefined,403);
    await write("desk",path,"PATCH",{assignedTo:null,version:successful[0].__v},403);
    assert.ok(!(await write("desk","/issues?view=dispatch","GET")).some(t=>t._id===ticket._id));
    await write("owner","/super-admin/permissions/frontdesk","PUT",{ permissions:grants });
    await write("owner",path+"/status","PATCH",{status:"resolved"});
  });

  await t.test("owner separates buildings, legacy rooms and same-numbered floors without replacing room IDs", async () => {
    const path = "/rooms/buildings";
    await guestApi(path, { expect: 403 });
    await write("admin", path, "POST", { name: "West" }, 403);
    const buildings = await api(path, { token: token("admin") });
    assert.equal(buildings[0]._id, "main");
    const [notice, west] = await Promise.all([
      event(adminSocket, "floorplan:updated"),
      write("owner", path, "POST", { name: "West" }, 201),
    ]);
    assert.equal(notice.buildingId, west._id);
    await write("owner", path, "POST", { name: " west " }, 409);
    await write("owner", path + "/main", "PATCH", { name: "East" });
    const legacy = await Room.create({ name: "101", floor: 1, points: geometry, status: "occupied" });
    await Room.collection.updateOne({ _id: legacy._id }, { $unset: { buildingId: 1 } });
    const target = path + "/" + west._id;
    const move = { roomIds: [legacy.id], sourceId: "main" };
    await write("admin", target+"/rooms", "PATCH", move, 403);
    await write("owner", target+"/rooms", "PATCH", move);
    await write("owner", target+"/rooms", "PATCH", move, 409);
    const moved = await Room.findById(legacy.id);
    assert.equal(moved.buildingId, west._id);
    assert.equal(moved.status, "occupied");
    const room = { name: "101", floor: 1, points: geometry };
    await write("owner", "/floorplans/commit", "POST", {
      buildingId:"main", rooms:[room, { ...room, linkedRoomId: legacy.id }],
    }, 409);
    await write("owner", "/floorplans/commit", "POST", { buildingId:"missing", rooms:[room] }, 400);
    const saved = await write("owner", "/floorplans/commit", "POST", { buildingId:west._id, rooms:[room] }, 201);
    assert.equal(saved.rooms[0].buildingId, west._id);
    await write("owner", target, "DELETE", {}, 409);
    await write("owner", path+"/main/rooms", "PATCH", { roomIds:[legacy.id,saved.rooms[0]._id], sourceId:west._id });
    await write("owner", target, "DELETE", {});
  });

  await t.test("permission revocation disconnects existing staff and protects operations endpoints", async () => {
    const technician = await connect(token("tech"));
    const disconnected = event(technician, "disconnect");
    const defaults = DEFAULT_ROLE_PERMISSIONS.maintenance.permissions;
    await write("owner", "/super-admin/permissions/maintenance", "PUT", {
      permissions: defaults.filter((permission) => permission !== "ops.tickets.read"),
    });
    await disconnected;
    await write("tech", "/issues", "GET", undefined, 403);
    await write("tech", "/dashboard/summary", "GET", undefined, 403);
    await write("tech", "/issues?view=map", "GET");
    await write("owner", "/super-admin/permissions/maintenance", "PUT", { permissions: defaults });
    await write("tech", "/issues", "GET");
    await write("admin", "/dashboard/simulation/start", "POST", {}, 403);
  });

  await t.test("token expiry and checkout revoke subscriptions and sequential stays remain isolated", async () => {
    const shortToken = jwt.sign({ sub: guest.user.stayId, stayId: guest.user.stayId, role: "guest_stay" },
      secret, { expiresIn: 2 });
    const expiring = await connect(shortToken);
    const expired = event(expiring, "disconnect");
    await expired;
    await api("/guest/my-room", { token: shortToken, expect: 401 });
    const disconnected = event(guestSocket, "disconnect");
    const ended = event(guestSocket, "guest:session_ended");
    await write("desk", "/stays/" + guest.user.stayId + "/checkout", "POST");
    await Promise.all([ended, disconnected]);
    assert.equal(guestSocket.connected, false);
    await guestApi("/guest/my-room", { expect: 401 });
    await guestApi("/guest/notifications", { expect: 401 });
    await guestApi("/dining/today", { expect: 401 });
    await guestApi("/guest/map", { expect: 401 });
    await signIn(demo, 401);

    await write("owner", "/rooms/" + guest.user.roomId + "/status", "PATCH", { status: "ready" });
    const nextStay = await write("desk", "/stays/checkin", "POST", { roomId: guest.user.roomId, guestName: "Next guest" }, 201);
    await assert.rejects(setup(), /conflicting active stay/);
    const nextGuest = await signIn({ accessCode: nextStay.stay.accessCode });
    assert.notEqual(nextGuest.user.stayId, guest.user.stayId);
    assert.deepEqual((await api("/guest/my-room", { token: nextGuest.token })).issues, []);
    assert.deepEqual((await api("/dining/today", { token: nextGuest.token })).preorders, []);
    await api("/dining/preorders/" + regularOrder._id, { token: nextGuest.token, expect: 403 });
    const nextIssue = await api("/issues", { token: nextGuest.token, method: "POST", data: oldTicket.fields, expect: 201 });
    assert.notEqual(nextIssue._id, oldTicket.ticket._id);
    const newNotices = (await api("/guest/notifications", { token: nextGuest.token })).notifications;
    assert.equal(newNotices.filter((item) => item.type === "issue").length, 1);
    assert.ok(newNotices.some((item) => item.type === "menu"));
    assert.ok(newNotices.filter((item) => item.type === "menu").every((item) => item.readAt === null));
    assert.deepEqual(anonymouslySeen, []);
  });
});
