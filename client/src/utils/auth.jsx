import { createContext, useContext, useState } from "react";
import { api, readStoredAuth, writeStoredAuth } from "./api.js";

const AuthContext = createContext(null);

export const DEMO_ACCOUNTS = [
  { role: "admin", email: "admin@hotel3d.local", password: "password123" },
  { role: "chef", email: "chef@hotel3d.local", password: "password123" },
  { role: "frontdesk", email: "frontdesk@hotel3d.local", password: "password123" },
  { role: "housekeeping", email: "housekeeping@hotel3d.local", password: "password123" },
  { role: "maintenance", email: "maintenance@hotel3d.local", password: "password123" },
  { role: "guest", email: "guest@hotel3d.local", password: "password123" },
];

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);

  async function login(email, password) {
    const { data } = await api.post("/api/auth/login", { email, password });
    const next = { token: data.token, user: data.user };
    writeStoredAuth(next);
    setAuth(next);
    return data.user;
  }

  async function guestLogin(accessCode) {
    const { data } = await api.post("/api/auth/guest-login", { accessCode });
    const next = { token: data.token, user: data.user };
    writeStoredAuth(next);
    setAuth(next);
    return data.user;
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
    isAdmin: role === "admin",
    isChef: role === "chef",
    canManageKitchen: role === "chef" || role === "admin",
    isGuestStay: role === "guest_stay",
    canUpdateStatus: ["admin", "frontdesk", "housekeeping", "maintenance"].includes(role),
    login,
    guestLogin,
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
