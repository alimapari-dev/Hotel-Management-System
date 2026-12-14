import { Router } from "express";
import {
  createOrUpdateIssue,
  listIssues,
  updateIssueDetails,
  updateIssueStatus,
} from "../controllers/issueController.js";
import {
  requireAuth,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireAuth, listIssues);
router.post(
  "/",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance", "guest_stay"),
  createOrUpdateIssue,
);
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin"),
  updateIssueDetails,
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "frontdesk", "housekeeping", "maintenance"),
  updateIssueStatus,
);

export default router;
