import { Router } from "express";
import { listPublicMaps, getMapMedia } from "../controllers/guestMapController.js";
import { getMyRoom } from "../controllers/guestController.js";
import { createWrittenRequest } from "../controllers/issueController.js";
import { listNotifications, markNotificationRead } from "../controllers/guestNotificationController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.use(requireAuth, requireRole("guest_stay"));
router.get("/my-room", getMyRoom);
router.post("/requests", createWrittenRequest);
router.get("/map", listPublicMaps);
router.get("/map/media/:id", getMapMedia);
router.get("/notifications", listNotifications);
router.patch("/notifications/:id/read", markNotificationRead);

export default router;
