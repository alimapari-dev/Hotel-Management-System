import { Router } from "express";
import { getMe, guestLogin, login } from "../controllers/authController.js";
import { requireAuth } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/login", login);
router.post("/guest-login", guestLogin);
router.get("/me", requireAuth, getMe);

export default router;
