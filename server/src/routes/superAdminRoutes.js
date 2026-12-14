import { Router } from "express";
import {
  createAdminOrStaffAccount,
  deleteFloor,
  getHotelSettings,
  getOwnerAnalytics,
  listAdminAccounts,
  listAuditLogs,
  listFloors,
  listRolePermissions,
  updateAdminOrStaffAccount,
  updateHotelSettings,
  updateRolePermissions,
  upsertFloor,
} from "../controllers/superAdminController.js";
import { requireAuth, requireSuperAdmin } from "../middleware/authMiddleware.js";

const router = Router();

router.use(requireAuth, requireSuperAdmin);

router.get("/analytics", getOwnerAnalytics);
router.get("/admins", listAdminAccounts);
router.post("/admins", createAdminOrStaffAccount);
router.patch("/admins/:id", updateAdminOrStaffAccount);
router.get("/permissions", listRolePermissions);
router.put("/permissions/:role", updateRolePermissions);
router.get("/audit-logs", listAuditLogs);
router.get("/settings", getHotelSettings);
router.put("/settings", updateHotelSettings);
router.get("/floors", listFloors);
router.post("/floors", upsertFloor);
router.delete("/floors/:floorNumber", deleteFloor);

export default router;
