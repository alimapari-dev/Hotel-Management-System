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

import { requireOperationsPermission } from "../utils/permissions.js";
import { listAssignees } from "../controllers/staffController.js";

const router = Router();

router.get("/assignees", requireAuth, requireRole("admin", "frontdesk"),
  requireOperationsPermission("ops.tickets.read"), requireOperationsPermission("ops.tickets.assign"), listAssignees);

router.get("/", requireAuth, requireRole("admin", "frontdesk", "housekeeping", "maintenance", "guest_stay"),
  (req, res, next) => req.user.role === "guest_stay" ? next() :
    requireOperationsPermission(req.query.view === "map" ? "ops.map.read" : "ops.tickets.read")(req, res, next), listIssues);
router.post(
  "/",
  requireAuth,
  requireRole("super_admin", "frontdesk", "housekeeping", "maintenance", "guest_stay"),
  (req, res, next) => req.user.role === "guest_stay" ? next() : requireOperationsPermission("ops.tickets.update")(req, res, next),
  createOrUpdateIssue,
);
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin", "frontdesk"),
  requireOperationsPermission("ops.tickets.read"),
  (req, res, next) => requireOperationsPermission(req.body?.assignedTo !== undefined || req.body?.assignedTeam !== undefined
    ? "ops.tickets.assign" : "ops.tickets.update")(req, res, next),
  updateIssueDetails,
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("super_admin", "frontdesk", "housekeeping", "maintenance"),
  requireOperationsPermission("ops.tickets.update"),
  updateIssueStatus,
);

export default router;
