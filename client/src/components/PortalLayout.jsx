import { createContext, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  ConciergeBell,
  DoorOpen,
  Hotel,
  Layers,
  LayoutDashboard,
  LogOut,
  Map,
  MapPinned,
  Menu,
  ScanLine,
  ScrollText,
  Settings,
  ShieldCheck,
  Ticket,
  UserCog,
  Users,
  Utensils,
} from "lucide-react";
import { useAuth } from "../utils/auth.jsx";
import { ReconnectingBanner } from "./AuthBar.jsx";
import AdminShell from "./AdminShell.jsx";

export const PortalContext = createContext(false);

const GUEST_NAV = [
  { to: "/guest/dashboard", label: "Home" },
  { to: "/guest/report-issue", label: "Report an Issue" },
  { to: "/guest/tickets", label: "My Tickets" },
  { to: "/guest/dining", label: "Dining Menu" },
  { to: "/guest/orders", label: "My Food Orders" },
];

const ADMIN_NAV = [
  { to: "/admin/dashboard", Icon: LayoutDashboard, label: "Operations Dashboard", roles: ["admin", "frontdesk"] },
  { to: "/admin/map", Icon: Map, label: "Live 3D Hotel Map", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/tickets", Icon: Ticket, label: "Ticket Management", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/staff", Icon: Users, label: "Staff & Team Tasks", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/guests", Icon: ConciergeBell, label: "Guest Management", roles: ["admin", "frontdesk"] },
  { to: "/admin/rooms", Icon: DoorOpen, label: "Room Management", roles: ["admin", "frontdesk", "housekeeping", "maintenance"] },
  { to: "/admin/dining", Icon: Utensils, label: "Dining Management", roles: ["admin", "chef"] },
  { to: "/admin/catalog", Icon: BookOpen, label: "Issue Catalog", roles: ["admin"] },
];

const SUPER_ADMIN_NAV = [
  { to: "/super-admin/dashboard", Icon: LayoutDashboard, label: "Executive Dashboard" },
  { to: "/super-admin/map", Icon: Map, label: "Live Hotel Digital Twin" },
  { to: "/super-admin/hotel-builder", Icon: Building2, label: "Hotel Builder" },
  { to: "/super-admin/guest-map", Icon: MapPinned, label: "Guest Hotel Map" },
  { to: "/super-admin/ai-floorplan", Icon: ScanLine, label: "AI Floor Plan Generator" },
  { to: "/super-admin/floors", Icon: Layers, label: "Floor Management" },
  { to: "/super-admin/rooms", Icon: DoorOpen, label: "Room Configuration" },
  { to: "/super-admin/tickets", Icon: Ticket, label: "Ticket Command Center" },
  { to: "/super-admin/staff", Icon: Users, label: "Staff Management" },
  { to: "/super-admin/guests", Icon: ConciergeBell, label: "Guest Management" },
  { to: "/super-admin/dining", Icon: Utensils, label: "Dining Management" },
  { to: "/super-admin/analytics", Icon: BarChart3, label: "Performance Analytics" },
  { to: "/super-admin/admins", Icon: UserCog, label: "Admin Management" },
  { to: "/super-admin/permissions", Icon: ShieldCheck, label: "Roles & Permissions" },
  { to: "/super-admin/audit-logs", Icon: ScrollText, label: "Audit Logs" },
  { to: "/super-admin/settings", Icon: Settings, label: "System Settings" },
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

  if (activePanel === "admin") {
    return <PortalContext.Provider value={true}>
      <ReconnectingBanner isReconnecting={reconnecting} force />
      <AdminShell navItems={navItems} onLogout={handleLogout} title={title} subtitle={subtitle} actions={actions}>
        {children}
      </AdminShell>
    </PortalContext.Provider>;
  }

  return (
    <PortalContext.Provider value={true}>
    <div className={`portal-shell portal-${activePanel}`}>
      <ReconnectingBanner isReconnecting={reconnecting} force />
      <aside className={`portal-sidebar ${mobileMenuOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            <Hotel size={18} />
          </span>
          <div>
            <strong>Grand Horizon 3D</strong>
            <small>{activePanel === "super_admin" ? "Owner console" : "Operations"}</small>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Portal navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) => `sidebar-link ${isActive ? "is-active" : ""}`}
            >
              <item.Icon size={18} aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          {isSuperAdmin && activePanel === "admin" && (
            <Link className="btn-switch-portal" to="/super-admin/dashboard">
              <ArrowLeftRight size={16} aria-hidden="true" /> Owner console
            </Link>
          )}
          {isSuperAdmin && activePanel === "super_admin" && (
            <Link className="btn-switch-portal" to="/admin/dashboard">
              <ArrowLeftRight size={16} aria-hidden="true" /> Operations view
            </Link>
          )}
          <div className="sidebar-user">
            <span className="user-avatar" aria-hidden="true">
              {(user?.name || "S").slice(0, 2).toUpperCase()}
            </span>
            <div>
              <span>{user?.name || "Staff"}</span>
              <small>{role?.replaceAll("_", " ")}</small>
            </div>
            <button type="button" className="btn-logout-icon" onClick={handleLogout} aria-label="Log out" title="Log out">
              <LogOut size={18} />
            </button>
          </div>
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
              <Menu size={20} />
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
