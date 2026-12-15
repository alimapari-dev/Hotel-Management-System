import { Router } from "express";
import { listStaff, updateStaffAvailability } from "../controllers/staffController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

import { requireOperationsPermission } from "../utils/permissions.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin"), requireOperationsPermission("ops.staff.read"), listStaff);
router.patch("/:id/availability", requireAuth, requireRole("admin"), requireOperationsPermission("ops.staff.manage"), updateStaffAvailability);

export default router;
