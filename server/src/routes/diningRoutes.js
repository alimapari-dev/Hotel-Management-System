import { Router } from "express";
import {
  chefActionOnPreorder,
  createPreorder,
  getGuestDiningOverview,
  getPreorderById,
  listKitchenPreorders,
  listMenus,
  listMyPreorders,
  respondToSuggestedTime,
  togglePublishMenu,
  upsertMenu,
} from "../controllers/diningController.js";
import {
  requireAuth,
  requireRole,
} from "../middleware/authMiddleware.js";

import { requireOperationsPermission } from "../utils/permissions.js";

const router = Router();
const kitchenPermission = requireOperationsPermission("ops.dining.manage");

// Menus
router.get("/menus", requireAuth, requireRole("chef", "admin", "guest_stay"),
  (req, res, next) => req.user.role === "guest_stay" ? next() : kitchenPermission(req, res, next), listMenus);
router.put("/menus", requireAuth, requireRole("chef", "super_admin"), kitchenPermission, upsertMenu);
router.patch(
  "/menus/:id/publish",
  requireAuth,
  requireRole("chef", "super_admin"),
  kitchenPermission,
  togglePublishMenu,
);

// Guest dining overview & preorders
router.get("/today", requireAuth, requireRole("guest_stay"), getGuestDiningOverview);
router.get("/my-preorders", requireAuth, requireRole("guest_stay"), listMyPreorders);
router.post("/preorders", requireAuth, requireRole("guest_stay"), createPreorder);
router.post(
  "/preorders/:id/respond",
  requireAuth,
  requireRole("guest_stay"),
  respondToSuggestedTime,
);

// Kitchen queue & single-order access
router.get(
  "/preorders",
  requireAuth,
  requireRole("chef", "admin"),
  kitchenPermission,
  listKitchenPreorders,
);
router.get("/preorders/:id", requireAuth, requireRole("chef", "admin", "guest_stay"),
  (req, res, next) => req.user.role === "guest_stay" ? next() : kitchenPermission(req, res, next), getPreorderById);
router.patch(
  "/preorders/:id",
  requireAuth,
  requireRole("chef", "super_admin"),
  kitchenPermission,
  chefActionOnPreorder,
);

export default router;
