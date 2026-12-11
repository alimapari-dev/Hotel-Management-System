import { Router } from "express";
import {
  getDashboardSummary,
  getSimulationStatus,
  startSimulation,
  stopSimulation,
} from "../controllers/dashboardController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/summary", getDashboardSummary);
router.get("/simulation/status", getSimulationStatus);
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
