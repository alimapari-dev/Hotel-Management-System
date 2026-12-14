import { Router } from "express";
import {
  createCatalogItem,
  listCatalog,
  updateCatalogItem,
} from "../controllers/catalogController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", requireAuth, requireRole("admin", "frontdesk", "housekeeping", "maintenance", "chef"), listCatalog);
router.post("/", requireAuth, requireRole("admin"), createCatalogItem);
router.put("/:id", requireAuth, requireRole("admin"), updateCatalogItem);

export default router;
