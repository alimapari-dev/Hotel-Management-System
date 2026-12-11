import { Router } from "express";
import { getMyRoom } from "../controllers/guestController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/my-room", requireAuth, requireRole("guest_stay"), getMyRoom);

export default router;
