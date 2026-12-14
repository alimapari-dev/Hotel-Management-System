import { Router } from "express";
import multer from "multer";
import {
  analyzeFloorplans,
  commitFloorplanRooms,
  getSampleFloorplans,
} from "../controllers/floorplanController.js";
import { requireAuth, requireSuperAdmin } from "../middleware/authMiddleware.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 12 },
});

const router = Router();

router.get("/sample", requireAuth, requireSuperAdmin, getSampleFloorplans);
router.post(
  "/analyze",
  requireAuth,
  requireSuperAdmin,
  upload.array("files", 12),
  analyzeFloorplans,
);
router.post(
  "/commit",
  requireAuth,
  requireSuperAdmin,
  commitFloorplanRooms,
);

export default router;
