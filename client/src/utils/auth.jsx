import { createContext, useContext, useState } from "react";
import { api, readStoredAuth, writeStoredAuth } from "./api.js";

const AuthContext = createContext(null);

export const DEMO_ACCOUNTS = [
  { role: "super_admin", label: "Owner (Super Admin)", email: "owner@hotel3d.local", password: "password123" },
  { role: "admin", label: "Manager (Admin)", email: "admin@hotel3d.local", password: "password123" },
  { role: "chef", label: "Chef (Kitchen)", email: "chef@hotel3d.local", password: "password123" },
  { role: "frontdesk", label: "Front Desk", email: "frontdesk@hotel3d.local", password: "password123" },
  { role: "housekeeping", label: "Housekeeping", email: "housekeeping@hotel3d.local", password: "password123" },
  { role: "maintenance", label: "Maintenance", email: "maintenance@hotel3d.local", password: "password123" },
];

export function getHomeRouteForRole(role) {
  switch (role) {
    case "super_admin":
      return "/super-admin/dashboard";
    case "admin":
      return "/admin/dashboard";
    case "frontdesk":
      return "/admin/guests";
    case "housekeeping":
    case "maintenance":
      return "/admin/staff";
    case "chef":
      return "/admin/dining";
    case "guest_stay":
    case "guest":
      return "/guest/dashboard";
    default:
      return "/login";
  }
}

export function roleMatches(userRole, allowedRoles = []) {
  if (!userRole) return false;
  if (userRole === "super_admin" && allowedRoles.includes("admin")) {
    return true;
  }
  return allowedRoles.includes(userRole);
}

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);

  async function login(email, password) {
    const { data } = await api.post("/api/auth/login", { email, password });
    const next = { token: data.token, user: data.user };
    writeStoredAuth(next);
    setAuth(next);
    return data.user;
  }

  async function guestLogin(credentials) {
    const payload = typeof credentials === "string" ? { accessCode: credentials } : credentials;
    const { data } = await api.post("/api/auth/guest-login", payload);
    const next = { token: data.token, user: data.user };
    writeStoredAuth(next);
    setAuth(next);
    return data.user;
  }

  async function refreshIdentity() {
    const { token } = readStoredAuth();
    if (!token) return;
    try {
      const { data } = await api.get("/api/auth/me");
      if (readStoredAuth().token !== token) return;
      const next = { token, user: data.user };
      writeStoredAuth(next);
      setAuth(next);
    } catch (error) {
      if (error.response?.status === 401 && readStoredAuth().token === token) logout();
    }
  }

  function logout() {
    writeStoredAuth(null);
    setAuth({ token: null, user: null });
  }

  const role = auth.user?.role || null;
  const value = {
    user: auth.user,
    token: auth.token,
    role,
    isAuthenticated: Boolean(auth.token && auth.user),
    isSuperAdmin: role === "super_admin",
    isAdmin: role === "admin" || role === "super_admin",
    isStrictAdmin: role === "admin",
    canBuildStructure: role === "super_admin",
    isChef: role === "chef",
    canManageKitchen: ["chef", "super_admin"].includes(role),
    canObserveKitchen: ["chef", "admin", "super_admin"].includes(role),
    isGuestStay: role === "guest_stay",
    canUpdateStatus: ["super_admin", "admin", "frontdesk", "housekeeping", "maintenance"].includes(role),
    homeRoute: getHomeRouteForRole(role),
    login,
    guestLogin,
    refreshIdentity,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
