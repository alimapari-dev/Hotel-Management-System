import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ArrowLeftRight, ChevronDown, LogOut, Menu, X } from "lucide-react";
import { useAuth } from "../utils/auth.jsx";

const labels = {
  dashboard: "Dashboard", map: "Live map", tickets: "Tickets", staff: "Staff",
  guests: "Guests", rooms: "Rooms", dining: "Dining", catalog: "Catalog",
};

export default function AdminShell({ navItems, onLogout, title, subtitle, actions, children }) {
  const { user, role, isSuperAdmin, homeRoute } = useAuth();
  const [menu, setMenu] = useState("");
  const toggle = (name) => setMenu(menu === name ? "" : name);
  const initials = user.name?.split(/\s+/).slice(0, 2).map(word => word[0]).join("") || "GH";

  return <div className="portal-shell portal-admin">
    <header className="admin-bar" onKeyDown={e => e.key === "Escape" && setMenu("")}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(""); }}>
      <button className="admin-menu" onClick={() => toggle("nav")} aria-label="Navigation" aria-expanded={menu === "nav"}>
        {menu === "nav" ? <X /> : <Menu />}
      </button>
      <Link className="admin-brand" to={isSuperAdmin ? "/admin/dashboard" : homeRoute}>
        <svg width="35" height="35" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
          <path d="M2 30V12L10 8v22zM14 30V6l8-4v28zM26 30V13l8 4v13z"/>
        </svg>
        Hotel Overview
      </Link>
      <nav aria-label="Admin navigation" className={menu === "nav" ? "open" : ""}>
        {navItems.map(({ to, Icon, label }) => <NavLink key={to} to={to} title={label} onClick={() => setMenu("")}>
          <Icon size={16}/>{labels[to.split("/").pop()]}
        </NavLink>)}
      </nav>
      <button className="admin-account" onClick={() => toggle("account")} aria-label="Account menu" aria-expanded={menu === "account"}>
        <span>{initials.toUpperCase()}</span><ChevronDown size={15}/>
      </button>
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
  </div>;
}
