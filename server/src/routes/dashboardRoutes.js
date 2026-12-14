import { Router } from "express";
import {
  getDashboardSummary,
  getSimulationStatus,
  startSimulation,
  stopSimulation,
} from "../controllers/dashboardController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

import { requireOperationsPermission } from "../utils/permissions.js";

const router = Router();

router.get(
  "/summary",
  requireAuth,
  requireRole("admin", "frontdesk"),
  requireOperationsPermission("ops.dashboard.read"),
  getDashboardSummary,
);
router.get(
  "/simulation/status",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance", "chef"),
  getSimulationStatus,
);
router.post(
  "/simulation/start",
  requireAuth,
  requireRole("admin"),
  startSimulation,
);
router.post(
  "/simulation/stop",
  requireAuth,
  requireRole("admin"),
  stopSimulation,
);

export default router;
