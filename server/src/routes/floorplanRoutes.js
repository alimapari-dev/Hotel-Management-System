import { Router } from "express";
import multer from "multer";
import {
  analyzeFloorplans,
  commitFloorplanRooms,
  getSampleFloorplans,
} from "../controllers/floorplanController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 12 },
});

const router = Router();

router.get("/sample", getSampleFloorplans);
router.post(
  "/analyze",
  requireAuth,
  requireRole("admin"),
  upload.array("files", 12),
  analyzeFloorplans,
);
router.post(
  "/commit",
  requireAuth,
  requireRole("admin"),
  commitFloorplanRooms,
);

export default router;
