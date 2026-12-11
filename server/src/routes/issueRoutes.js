import { Router } from "express";
import {
  createOrUpdateIssue,
  listIssues,
  updateIssueStatus,
} from "../controllers/issueController.js";
import {
  optionalAuth,
  requireAuth,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", optionalAuth, listIssues);
router.post(
  "/",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance", "guest_stay"),
  createOrUpdateIssue,
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance"),
  updateIssueStatus,
);

export default router;
