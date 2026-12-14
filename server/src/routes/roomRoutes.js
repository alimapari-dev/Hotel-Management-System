import { Router } from "express";
import {
  archiveRoom,
  createRoom,
  deleteRoom,
  duplicateRoom,
  getRoomById,
  listRooms,
  updateAmenityStatus,
  updateRoom,
  updateRoomStatus,
} from "../controllers/roomController.js";
import {
  requireAuth,
  requireRole,
  requireSuperAdmin,
} from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireAuth, listRooms);
router.get("/:id", requireAuth, getRoomById);

// Architectural creation/editing/deletion is restricted exclusively to Super Admin.
router.post("/", requireAuth, requireSuperAdmin, createRoom);
router.put("/:id", requireAuth, requireSuperAdmin, updateRoom);
router.post("/:id/duplicate", requireAuth, requireSuperAdmin, duplicateRoom);
router.patch("/:id/archive", requireAuth, requireSuperAdmin, archiveRoom);
router.delete("/:id", requireAuth, requireSuperAdmin, deleteRoom);

// Operational room & amenity condition updates allowed for Admin & operational staff.
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance"),
  updateRoomStatus,
);
router.patch(
  "/:id/amenities-status",
  requireAuth,
  requireRole("admin", "housekeeping", "maintenance"),
  updateAmenityStatus,
);

export default router;
