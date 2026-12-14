import { Router } from "express";
import { listStaff, updateStaffAvailability } from "../controllers/staffController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin"), listStaff);
router.patch("/:id/availability", requireAuth, requireRole("admin"), updateStaffAvailability);

export default router;
