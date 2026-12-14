import { createServer } from "node:http";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { escalateOverdueIssues } from "./controllers/issueController.js";
import { resolveUserFromToken } from "./middleware/authMiddleware.js";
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

const httpServer = createServer(app);
// Socket.IO and Express use the same port.
const io = new Server(httpServer, { cors: { origin: allowedOrigins } });
app.set("io", io);

async function joinAuthorizedRooms(socket, token) {
  for (const roomName of socket.rooms) {
    if (roomName !== socket.id) {
      socket.leave(roomName);
    }
  }
  if (!token) return;
  try {
    const { expiredStay, user } = await resolveUserFromToken(token);
    if (expiredStay || !user) return;
    if (user.role === "guest_stay" && user.stayId) {
      socket.join(`stay:${user.stayId}`);
    } else if (
      ["super_admin", "admin", "frontdesk", "housekeeping", "maintenance", "chef"].includes(
        user.role,
      )
    ) {
      socket.join("management");
      if (["chef", "admin", "super_admin"].includes(user.role)) {
        socket.join("kitchen");
      }
    }
  } catch {
    // Ignore invalid socket auth tokens.
  }
}

io.on("connection", async (socket) => {
  console.log("Socket connected:", socket.id);
  const initialToken = socket.handshake.auth?.token;
  await joinAuthorizedRooms(socket, initialToken);

  socket.on("auth:refresh", async (payload) => {
    await joinAuthorizedRooms(socket, payload?.token);
  });
});

let escalationTimer = null;

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI in server/.env.");
  }

  // Start listening only after MongoDB is reachable.
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
  });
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
  console.error("Could not start the API. Check MONGODB_URI and make sure MongoDB is running.");
  console.error(error.name === "Error" && !process.env.MONGODB_URI ? error.message : error.name);
  process.exitCode = 1;
});
