import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import ConnectionStatus from "./components/ConnectionStatus.jsx";
import PortalLayout from "./components/PortalLayout.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { ToastProvider } from "./components/ToastProvider.jsx";
import { AuthProvider } from "./utils/auth.jsx";
import "@fontsource-variable/manrope";
import "./styles.css";
import "./admin.css";

const AdminStaff = lazy(() => import("./pages/AdminStaff.jsx"));
const AdminTickets = lazy(() => import("./pages/AdminTickets.jsx"));
const Dashboard = lazy(() => import("./pages/Dashboard.jsx"));
const FloorPlanImport = lazy(() => import("./pages/FloorPlanImport.jsx"));
const FrontDesk = lazy(() => import("./pages/FrontDesk.jsx"));
const HotelBuilder = lazy(() => import("./pages/HotelBuilder.jsx"));
const IssueCatalogAdmin = lazy(() => import("./pages/IssueCatalogAdmin.jsx"));
const Kitchen = lazy(() => import("./pages/Kitchen.jsx"));
const Login = lazy(() => import("./pages/Login.jsx"));
const Room3D = lazy(() => import("./pages/Room3D.jsx"));
const Rooms = lazy(() => import("./pages/Rooms.jsx"));
const SuperAdmin = lazy(() => import("./pages/SuperAdmin.jsx"));
const SuperAdminAdmins = lazy(() => import("./pages/SuperAdminAdmins.jsx"));
const SuperAdminAnalytics = lazy(() => import("./pages/SuperAdminAnalytics.jsx"));
const SuperAdminAuditLogs = lazy(() => import("./pages/SuperAdminAuditLogs.jsx"));
const SuperAdminDashboard = lazy(() => import("./pages/SuperAdminDashboard.jsx"));
const SuperAdminFloors = lazy(() => import("./pages/SuperAdminFloors.jsx"));
const SuperAdminPermissions = lazy(() => import("./pages/SuperAdminPermissions.jsx"));
const SuperAdminRooms = lazy(() => import("./pages/SuperAdminRooms.jsx"));
const SuperAdminSettings = lazy(() => import("./pages/SuperAdminSettings.jsx"));

const GuestPanel = lazy(() => import("./components/guest/GuestPanel.jsx"));
const SuperAdminGuestMap = lazy(() => import("./pages/SuperAdminGuestMap.jsx"));

function LegacyRoomLink({ editor }) {
  const { id } = useParams();
  const page = editor ? "/super-admin/hotel-builder" : "/admin/map";
  return <Navigate to={page + "?roomId=" + encodeURIComponent(id)} replace />;
}

function InPortal({ panel, title, subtitle, children }) {
  return (
    <PortalLayout panel={panel} title={title} subtitle={subtitle}>
      {children}
    </PortalLayout>
  );
}

createRoot(document.getElementById("root")).render(
  <ToastProvider>
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="room-3d-state" role="status">Loading…</div>}>
          <Routes>
            <Route path="/" element={<ConnectionStatus />} />
            <Route path="/login" element={<Login />} />

            {/* USER PANEL — HOTEL GUEST */}
            <Route
              path="/guest/*"
              element={
                <Suspense
                  fallback={
                    <div style={{ background: "#071710", height: "100%" }} role="status">
                      Opening the resort…
                    </div>
                  }
                >
                  <GuestPanel />
                </Suspense>
              }
            />

            {/* ADMIN PANEL — HOTEL MANAGER & OPERATIONAL SUBROLES */}
            <Route
              path="/admin"
              element={<Navigate to="/admin/dashboard" replace />}
            />
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk"]}>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/map"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk", "housekeeping", "maintenance"]}>
                  <InPortal panel="admin">
                    <Room3D adminView />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/tickets"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk", "housekeeping", "maintenance"]}>
                  <AdminTickets portal="admin" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/staff"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk", "housekeeping", "maintenance"]}>
                  <AdminStaff portal="admin" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/guests"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk"]}>
                  <InPortal panel="admin" title="Guests">
                    <FrontDesk />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/rooms"
              element={
                <ProtectedRoute allowedRoles={["admin", "frontdesk", "housekeeping", "maintenance"]}>
                  <Rooms />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/dining"
              element={
                <ProtectedRoute allowedRoles={["admin", "chef"]}>
                  <InPortal panel="admin" title="Dining">
                    <Kitchen />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/catalog"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <InPortal panel="admin" title="Issue catalog">
                    <IssueCatalogAdmin />
                  </InPortal>
                </ProtectedRoute>
              }
            />

            {/* SUPER ADMIN PANEL — HOTEL OWNER */}
            <Route
              path="/super-admin"
              element={<Navigate to="/super-admin/dashboard" replace />}
            />
            <Route
              path="/super-admin/dashboard"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/map"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <InPortal panel="super_admin" title="Live Hotel Digital Twin" subtitle="Multi-floor 3D map with ticket inspection and timers">
                    <Room3D />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/hotel-builder"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <HotelBuilder />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/ai-floorplan"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <InPortal panel="super_admin" title="AI Floor Plan Generator" subtitle="Upload architectural plans, detect rooms, verify, and publish">
                    <FloorPlanImport />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/floors"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminFloors />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/rooms"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminRooms />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/tickets"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <InPortal panel="super_admin" title="Ticket Command Center" subtitle="Persistent SLA timers, history, and owner overrides">
                    <SuperAdmin />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/staff"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <AdminStaff portal="super_admin" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/guests"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <InPortal panel="super_admin" title="Guest Management" subtitle="All active stays, room allotments, and guest access codes">
                    <FrontDesk />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/dining"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <InPortal panel="super_admin" title="Dining Management" subtitle="Hotel-wide buffet menus and live preorder queue">
                    <Kitchen />
                  </InPortal>
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/analytics"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminAnalytics />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/admins"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminAdmins />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/permissions"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminPermissions />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/audit-logs"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminAuditLogs />
                </ProtectedRoute>
              }
            />
            <Route
              path="/super-admin/settings"
              element={
                <ProtectedRoute allowedRoles={["super_admin"]}>
                  <SuperAdminSettings />
                </ProtectedRoute>
              }
            />

            <Route path="/super-admin/guest-map" element={
              <ProtectedRoute allowedRoles={["super_admin"]}>
                <Suspense fallback={<p role="status">Loading map editor…</p>}><SuperAdminGuestMap /></Suspense>
              </ProtectedRoute>
            } />

            {/* SECURE LEGACY ROUTE REDIRECTS */}
            <Route path="/dashboard" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/rooms" element={<Navigate to="/admin/rooms" replace />} />
            <Route path="/room-3d" element={<Navigate to="/admin/map" replace />} />
            <Route path="/room-3d/:id" element={<LegacyRoomLink />} />
            <Route path="/room-editor" element={<Navigate to="/super-admin/hotel-builder?tab=room" replace />} />
            <Route path="/room-editor/:id" element={<LegacyRoomLink editor />} />
            <Route path="/map-editor" element={<Navigate to="/super-admin/hotel-builder" replace />} />
            <Route path="/import" element={<Navigate to="/super-admin/ai-floorplan" replace />} />
            <Route path="/catalog" element={<Navigate to="/admin/catalog" replace />} />
            <Route path="/tasks" element={<Navigate to="/admin/staff" replace />} />
            <Route path="/frontdesk" element={<Navigate to="/admin/guests" replace />} />
            <Route path="/kitchen" element={<Navigate to="/admin/dining" replace />} />
            <Route path="/dining" element={<Navigate to="/guest/dining" replace />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  </ToastProvider>,
);
