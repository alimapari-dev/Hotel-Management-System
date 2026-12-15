import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import Stay from "./models/Stay.js";
import User from "./models/User.js";
import Issue from "./models/Issue.js";
import GuestNotificationRead from "./models/GuestNotificationRead.js";
import { GuestMap } from "./models/GuestMap.js";
import BuffetMenu from "./models/BuffetMenu.js";
import MealPreorder from "./models/MealPreorder.js";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { escalateOverdueIssues } from "./controllers/issueController.js";
import { setupGuestRequestCatalog } from "./services/guestRequestRouting.js";
import { operationsPermissions } from "./utils/permissions.js";
import { issueWorkers, workerTeams, managesIssues } from "./utils/issueOperations.js";
import { getJwtSecret, resolveUserFromToken } from "./middleware/authMiddleware.js";
import authRoutes from "./routes/authRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import diningRoutes from "./routes/diningRoutes.js";
import floorplanRoutes from "./routes/floorplanRoutes.js";
import guestRoutes from "./routes/guestRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import issueRoutes from "./routes/issueRoutes.js";
import roomRoutes from "./routes/roomRoutes.js";
import staffRoutes from "./routes/staffRoutes.js";
import stayRoutes from "./routes/stayRoutes.js";
import superAdminRoutes from "./routes/superAdminRoutes.js";

const port = Number(process.env.PORT || 5000);
const origin = process.env.CLIENT_ORIGIN || "http://localhost:3000";
const allowedOrigins = Array.from(
  new Set([origin, "http://localhost:3000", "http://localhost:5173"]),
);

const app = express();
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: "15mb" }));
app.use("/api", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/issues", issueRoutes);
app.use("/api/stays", stayRoutes);
app.use("/api/guest", guestRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/floorplans", floorplanRoutes);
app.use("/api/dining", diningRoutes);
app.use("/api/admin/staff", staffRoutes);
app.use("/api/super-admin", superAdminRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "API endpoint not found." }));
app.use((error, req, res, next) => {
  if (res.headersSent || !req.originalUrl.startsWith("/api")) return next(error);
  if (error.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON request." });
  if (error.status === 413) return res.status(413).json({ error: "Request body is too large." });
  console.error("API request failed:", error.name);
  return res.status(500).json({ error: "Could not complete this request." });
});

const httpServer = createServer(app);
// Socket.IO and Express use the same port.
const io = new Server(httpServer, { cors: { origin: allowedOrigins } });
app.set("io", io);

io.on("connection", (socket) => {
  let version = 0;
  let expiry;
  async function authorize(token) {
    const attempt = ++version;
    clearTimeout(expiry);
    for (const room of socket.rooms) {
      if (room !== socket.id) socket.leave(room);
    }
    if (!token) return;

    try {
      const { user } = await resolveUserFromToken(token);
      if (attempt !== version || !socket.connected) return;
      const expiresAt = jwt.decode(token)?.exp * 1000;
      if (!user || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        socket.emit("guest:session_ended");
        return;
      }

      const end = () => {
        socket.emit("guest:session_ended");
        socket.disconnect(true);
      };
      expiry = setTimeout(end, expiresAt - Date.now());
      if (user.role === "guest_stay") {
        socket.join("stay:" + user.stayId);
        // Close the gap between REST checkout and a subscription already being authorized.
        if (!(await Stay.exists({ _id: user.stayId, active: true }))) {
          if (attempt === version && socket.connected) end();
          return;
        }
        if (attempt !== version || !socket.connected) return;
        socket.join("active-guests");
      } else if (managesIssues(user) || issueWorkers.includes(user.role) || user.role === "chef") {
        const permissions = await operationsPermissions(user);
        if (attempt !== version || !socket.connected) return;
        socket.join(["ops-role:" + user.role, "ops-user:" + user.id]);
        if (permissions.has("ops.map.read")) socket.join(["management", "operations-map"]);
        if (permissions.has("ops.dashboard.read") && (managesIssues(user) || user.role === "frontdesk")) socket.join("operations-dashboard");
        if (permissions.has("ops.dining.manage") && (managesIssues(user) || user.role === "chef")) socket.join("kitchen");
        if (["super_admin", "admin", "frontdesk"].includes(user.role)) socket.join("frontdesk");
        if (permissions.has("ops.tickets.read")) {
          if (user.role === "frontdesk" && permissions.has("ops.tickets.assign")) socket.join("ticket-dispatch");
          if (managesIssues(user)) socket.join("ticket-managers");
          else socket.join(workerTeams(user).flatMap((team) => ["ticket-team:" + team, "ticket-user:" + user.id + ":" + team]));
        }
      }
      socket.emit("session:ready");
    } catch {
      if (attempt === version && socket.connected) socket.emit("guest:session_ended");
    }
  }

  socket.on("auth:refresh", (payload) => authorize(payload?.token));
  socket.on("disconnect", () => {
    version += 1;
    clearTimeout(expiry);
  });
  authorize(socket.handshake.auth?.token);
});

let escalationTimer = null;

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI in server/.env.");
  }

  getJwtSecret();
  // Start listening only after MongoDB is reachable.
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all([Stay.init(), User.init(), Issue.init(), BuffetMenu.init(), MealPreorder.init(), GuestNotificationRead.init(), GuestMap.init()]);
  await setupGuestRequestCatalog();
  console.log("MongoDB connected");

  escalationTimer = setInterval(() => {
    escalateOverdueIssues(io);
  }, 30000);

  httpServer.listen(port, "127.0.0.1", () => {
    console.log("API listening on http://localhost:" + port);
  });

  httpServer.on("error", async (error) => {
    console.error("Could not start the API:", error.code || error.name);
    if (escalationTimer) clearInterval(escalationTimer);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
}

start().catch((error) => {
  if (error.code === 11000) {
    console.error("Could not start the API because existing records violate a unique index. Check active stays and guest login IDs.");
    process.exitCode = 1;
    return mongoose.disconnect();
  }
  console.error("Could not start the API. Check MongoDB and the required server configuration.");
  console.error(error.name === "Error" ? error.message : error.name);
  process.exitCode = 1;
  return mongoose.disconnect();
});
