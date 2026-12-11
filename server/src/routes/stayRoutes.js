import { Router } from "express";
import {
  checkInGuest,
  checkOutGuest,
  listStays,
} from "../controllers/stayController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin", "frontdesk"), listStays);
router.post(
  "/checkin",
  requireAuth,
  requireRole("admin", "frontdesk"),
  checkInGuest,
);
router.post(
  "/:id/checkout",
  requireAuth,
  requireRole("admin", "frontdesk"),
  checkOutGuest,
);

export default router;
