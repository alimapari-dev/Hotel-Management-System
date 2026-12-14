import { createContext, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../utils/auth.jsx";
import { ReconnectingBanner } from "./AuthBar.jsx";

export const PortalContext = createContext(false);

const GUEST_NAV = [
  { to: "/guest/dashboard", label: "Home" },
  { to: "/guest/report-issue", label: "Report an Issue" },
  { to: "/guest/tickets", label: "My Tickets" },
  { to: "/guest/dining", label: "Dining Menu" },
  { to: "/guest/orders", label: "My Food Orders" },
];

const ADMIN_NAV = [
  { to: "/admin/dashboard", label: "Operations Dashboard", roles: ["admin", "frontdesk"] },
  { to: "/admin/map", label: "Live 3D Hotel Map", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/tickets", label: "Ticket Management", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/staff", label: "Staff & Team Tasks", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/guests", label: "Guest Management", roles: ["admin", "frontdesk"] },
  { to: "/admin/rooms", label: "Room Management", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/dining", label: "Dining Management", roles: ["admin", "chef"] },
  { to: "/admin/catalog", label: "Issue Catalog", roles: ["admin"] },
];

const SUPER_ADMIN_NAV = [
  { to: "/super-admin/dashboard", label: "Executive Dashboard" },
  { to: "/super-admin/map", label: "Live Hotel Digital Twin" },
  { to: "/super-admin/hotel-builder", label: "Hotel Builder" },
  { to: "/super-admin/guest-map", label: "Guest Hotel Map" },
  { to: "/super-admin/ai-floorplan", label: "AI Floor Plan Generator" },
  { to: "/super-admin/floors", label: "Floor Management" },
  { to: "/super-admin/rooms", label: "Room Configuration" },
  { to: "/super-admin/tickets", label: "Ticket Command Center" },
  { to: "/super-admin/staff", label: "Staff Management" },
  { to: "/super-admin/guests", label: "Guest Management" },
  { to: "/super-admin/dining", label: "Dining Management" },
  { to: "/super-admin/analytics", label: "Performance Analytics" },
  { to: "/super-admin/admins", label: "Admin Management" },
  { to: "/super-admin/permissions", label: "Roles & Permissions" },
  { to: "/super-admin/audit-logs", label: "Audit Logs" },
  { to: "/super-admin/settings", label: "System Settings" },
];

export default function PortalLayout({
  panel,
  title,
  subtitle,
  reconnecting = false,
  actions = null,
  children,
}) {
  const { user, role, logout, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activePanel =
    panel || (role === "super_admin" ? "super_admin" : role === "guest_stay" || role === "guest" ? "guest" : "admin");

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  if (activePanel === "guest") {
    return (
      <PortalContext.Provider value={true}>
      <div className="portal-shell portal-guest">
        <ReconnectingBanner isReconnecting={reconnecting} force />
        <header className="guest-topbar">
          <div className="guest-brand">
            <span className="portal-kicker">Guest Concierge</span>
            <strong>{user?.roomName ? `${user.roomName} · ${user.name}` : user?.name || "Hotel Guest"}</strong>
          </div>
          <div className="guest-topbar-actions">
            {actions}
            <button type="button" className="btn-ghost-sm" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </header>

        <nav className="guest-nav-bar" aria-label="Guest navigation">
          {GUEST_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `guest-nav-pill ${isActive ? "is-active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <main className="guest-main">
          {title && (
            <div className="portal-page-head">
              <h1>{title}</h1>
              {subtitle && <p className="portal-subtitle">{subtitle}</p>}
            </div>
          )}
          {children}
        </main>
      </div>
      </PortalContext.Provider>
    );
  }

  const navItems =
    activePanel === "super_admin"
      ? SUPER_ADMIN_NAV
      : ADMIN_NAV.filter((item) => role === "super_admin" || item.roles.includes(role));

  return (
    <PortalContext.Provider value={true}>
    <div className={`portal-shell portal-${activePanel}`}>
      <ReconnectingBanner isReconnecting={reconnecting} force />
      <aside className={`portal-sidebar ${mobileMenuOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="portal-kicker">
            {activePanel === "super_admin" ? "Owner Command Center" : "Hotel Operations"}
          </span>
          <strong>Grand Horizon 3D</strong>
          <span className="role-chip">{role}</span>
        </div>

        <nav className="sidebar-nav" aria-label="Portal navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) => `sidebar-link ${isActive ? "is-active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          {isSuperAdmin && activePanel === "admin" && (
            <Link className="btn-switch-portal" to="/super-admin/dashboard">
              Super Admin Center
            </Link>
          )}
          {isSuperAdmin && activePanel === "super_admin" && (
            <Link className="btn-switch-portal" to="/admin/dashboard">
              Admin Ops View
            </Link>
          )}
          <div className="sidebar-user">
            <span>{user?.name || "Staff"}</span>
            <small>{user?.email || ""}</small>
          </div>
          <button type="button" className="btn-logout-full" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </aside>

      <div className="portal-workspace">
        <header className="workspace-topbar">
          <div className="workspace-title-row">
            <button
              type="button"
              className="btn-mobile-menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <div>
              {title && <h1>{title}</h1>}
              {subtitle && <p className="portal-subtitle">{subtitle}</p>}
            </div>
          </div>
          <div className="workspace-actions">{actions}</div>
        </header>

        <div className="workspace-content">{children}</div>
      </div>
    </div>
    </PortalContext.Provider>
  );
}
