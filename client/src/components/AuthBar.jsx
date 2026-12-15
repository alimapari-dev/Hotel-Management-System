import { useContext } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../utils/auth.jsx";
import { PortalContext } from "./PortalLayout.jsx";
import { useToast } from "./ToastProvider.jsx";

export function ReconnectingBanner({ isReconnecting, force = false }) {
  const inPortal = useContext(PortalContext);
  if (!isReconnecting || (inPortal && !force)) return null;

  return (
    <div className="reconnecting-banner" role="alert">
      Reconnecting...
    </div>
  );
}

export function AuthBar() {
  const inPortal = useContext(PortalContext);
  const { user, isAuthenticated, logout } = useAuth();
  const { showToast } = useToast();

  if (inPortal) return null;

  if (!isAuthenticated) {
    return (
      <Link to="/login" className="editor-link">
        Sign in
      </Link>
    );
  }

  return (
    <div className="auth-chip">
      <span className="auth-user-name">{user.name}</span>
      <span className="auth-role-badge">{user.role}</span>
      <button
        type="button"
        className="auth-logout-btn"
        onClick={() => {
          logout();
          showToast("Signed out.", "info");
        }}
      >
        Sign out
      </button>
    </div>
  );
}

export function NavLinks({ dark = false }) {
  const inPortal = useContext(PortalContext);
  const { pathname } = useLocation();
  const { isAdmin, role } = useAuth();

  if (inPortal) return null;

  const links = [
    { to: "/dashboard", label: "Dashboard", show: true },
    { to: "/super-admin", label: "Super Admin", show: isAdmin },
    { to: "/import", label: "Import Plan", show: isAdmin },
    { to: "/map-editor", label: "Map Editor", show: isAdmin },
    { to: "/rooms", label: "Rooms", show: true },
    { to: "/room-3d", label: "3D Map", show: true },
    { to: "/room-editor", label: "Room Editor", show: true },
    {
      to: "/frontdesk",
      label: "Front Desk",
      show: role === "admin" || role === "frontdesk",
    },
    {
      to: "/kitchen",
      label: "Kitchen",
      show: role === "chef" || role === "admin",
    },
    {
      to: "/tasks",
      label: "Tasks",
      show: ["admin", "housekeeping", "maintenance", "frontdesk"].includes(role),
    },
    { to: "/catalog", label: "Catalog", show: isAdmin },
    { to: "/guest", label: "Guest View", show: true },
    { to: "/dining", label: "Dining", show: true },
  ];

  return (
    <nav className={`app-nav-links ${dark ? "is-dark" : ""}`} aria-label="Primary">
      {links
        .filter((item) => item.show)
        .map((item) => {
          const active =
            pathname === item.to ||
            (item.to !== "/" && pathname.startsWith(`${item.to}/`));
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`editor-link ${active ? "is-nav-active" : ""}`}
            >
              {item.label}
            </Link>
          );
        })}
    </nav>
  );
}
