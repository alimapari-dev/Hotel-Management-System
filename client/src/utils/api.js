import axios from "axios";

export const serverUrl = import.meta.env.VITE_SERVER_URL || "http://localhost:5000";

const AUTH_STORAGE_KEY = "hotel3d.auth";

export function readStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw);
    return {
      token: typeof parsed?.token === "string" ? parsed.token : null,
      user: parsed?.user && typeof parsed.user === "object" ? parsed.user : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export function writeStoredAuth(authData) {
  try {
    if (!authData?.token) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authData));
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export const api = axios.create({
  baseURL: serverUrl,
  timeout: 8000,
});

api.interceptors.request.use((config) => {
  const { token } = readStoredAuth();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getApiErrorMessage(err, fallback = "Request failed.") {
  const serverMsg = err?.response?.data?.error;
  if (typeof serverMsg === "string" && serverMsg.trim()) {
    return serverMsg.trim();
  }
  if (err?.code === "ERR_NETWORK") {
    return "Cannot reach server.";
  }
  return fallback;
}
