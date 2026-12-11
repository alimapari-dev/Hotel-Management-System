import { Router } from "express";
import {
  createRoom,
  deleteRoom,
  getRoomById,
  listRooms,
  updateRoom,
  updateRoomStatus,
} from "../controllers/roomController.js";
import {
  optionalAuth,
  requireAuth,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", optionalAuth, listRooms);
router.get("/:id", optionalAuth, getRoomById);
router.post("/", requireAuth, requireRole("admin"), createRoom);
router.put("/:id", requireAuth, requireRole("admin"), updateRoom);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance"),
  updateRoomStatus,
);
router.delete("/:id", requireAuth, requireRole("admin"), deleteRoom);

export default router;
