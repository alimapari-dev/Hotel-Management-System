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
  optionalAuth,
  requireAuth,
  requireRole,
} from "../middleware/authMiddleware.js";

const router = Router();

// Menus
router.get("/menus", optionalAuth, listMenus);
router.put("/menus", requireAuth, requireRole("chef", "admin"), upsertMenu);
router.patch(
  "/menus/:id/publish",
  requireAuth,
  requireRole("chef", "admin"),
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
  listKitchenPreorders,
);
router.get("/preorders/:id", requireAuth, getPreorderById);
router.patch(
  "/preorders/:id",
  requireAuth,
  requireRole("chef", "admin"),
  chefActionOnPreorder,
);

export default router;
