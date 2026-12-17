import { createContext, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ArrowLeftRight, ChevronDown, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { useAuth } from "../utils/auth.jsx";

export const AdminOverviewContext = createContext(null);

const labels = {
  dashboard: "Dashboard", map: "Live map", tickets: "Tickets", staff: "Staff",
  guests: "Guests", rooms: "Rooms", dining: "Dining", catalog: "Catalog",
};

export default function AdminShell({ navItems, onLogout, title, subtitle, actions, children }) {
  const { user, role, isSuperAdmin, homeRoute } = useAuth();
  const [menu, setMenu] = useState("");
  const [overviewNode, setOverviewNode] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("hotel3d.adminTheme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("hotel3d.adminTheme", next);
    } catch {
      // The selected theme still works when browser storage is unavailable.
    }
  }
  const toggle = (name) => setMenu(menu === name ? "" : name);
  const initials = user.name?.split(/\s+/).slice(0, 2).map(word => word[0]).join("") || "GH";

  return <AdminOverviewContext.Provider value={overviewNode}>
  <div className="portal-shell portal-admin" data-theme={theme}>
    <header className="admin-bar" onKeyDown={e => e.key === "Escape" && setMenu("")}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(""); }}>
      <button className="admin-menu" onClick={() => toggle("nav")} aria-label="Navigation" aria-expanded={menu === "nav"}>
        {menu === "nav" ? <X /> : <Menu />}
      </button>
      <div className="admin-overview-brand">
        <div ref={setOverviewNode} className="admin-overview-summary" />
        <Link className="admin-brand" to={isSuperAdmin ? "/admin/dashboard" : homeRoute}>
          Hotel Overview
        </Link>
      </div>
      <nav aria-label="Admin navigation" className={menu === "nav" ? "open" : ""}>
        {navItems.map(({ to, Icon, label }) => <NavLink key={to} to={to} title={label} onClick={() => setMenu("")}>
          <Icon size={16}/>{labels[to.split("/").pop()]}
        </NavLink>)}
      </nav>
      <div className="admin-header-controls">
        <button type="button" className="admin-theme-toggle" onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button className="admin-account" onClick={() => toggle("account")} aria-label="Account menu" aria-expanded={menu === "account"}>
          <span>{initials.toUpperCase()}</span><ChevronDown size={15}/>
        </button>
      </div>
      {menu === "account" && <div className="admin-popover">
        <strong>{user.name}</strong><small>{role.replaceAll("_", " ")}</small>
        {isSuperAdmin && <Link to="/super-admin/dashboard"><ArrowLeftRight size={16}/>Owner console</Link>}
        <button onClick={onLogout}><LogOut size={16}/>Log out</button>
      </div>}
    </header>
    <div className={title ? "portal-workspace admin-management" : "portal-workspace"}>
      {title && <header className="workspace-topbar">
        <div className="workspace-title-row"><div>
          <h1>{title}</h1>{subtitle && <p className="portal-subtitle">{subtitle}</p>}
        </div></div>
        <div className="workspace-actions">{actions}</div>
      </header>}
      <div className="workspace-content">{children}</div>
    </div>
  </div>
  </AdminOverviewContext.Provider>;
}
