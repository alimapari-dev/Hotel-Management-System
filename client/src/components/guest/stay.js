import { useCallback, useEffect, useRef, useState } from "react";
import { useRoomSocket } from "../../utils/useRoomSocket.js";
import { api, getApiErrorMessage, readStoredAuth } from "../../utils/api.js";
import { useAuth } from "../../utils/auth.jsx";
import { useToast } from "../ToastProvider.jsx";
import { matchesStay, ownTickets } from "./scope.js";

const paths = {
  home: "/api/guest/my-room", food: "/api/dining/today", inbox: "/api/guest/notifications",
};

export function useStay() {
  const { user, logout, token } = useAuth();
  const { showError } = useToast();
  const [home, setHome] = useState(null);
  const [food, setFood] = useState(null);
  const [inbox, setInbox] = useState(null);
  const [mapRevision, setMapRevision] = useState(0);
  const [errors, setErrors] = useState({});
  const [offline, setOffline] = useState(!navigator.onLine);
  const pending = useRef({});
  const session = useRef({ logout, alive: true });
  session.current.logout = logout;
  const current = useCallback(() => session.current.alive && readStoredAuth().token === token, [token]);
  const expire = useCallback(() => {
    if (!current()) return;
    session.current.alive = false;
    session.current.logout();
    showError("Your stay session has ended. Please sign in again.");
  }, [current, showError]);

  const refresh = useCallback(async (section) => {
    if (!current()) return;
    pending.current[section]?.abort();
    const controller = new AbortController();
    pending.current[section] = controller;
    try {
      const { data } = await api.get(paths[section], { signal: controller.signal });
      if (!current() || controller.signal.aborted) return;
      if (section !== "inbox" && !matchesStay(data, user)) return expire();
      if (section === "home") {
        setHome({
          guestName: data.stay.guestName, checkIn: data.stay.checkIn,
          tickets: ownTickets(data, user), room: data.room, catalog: data.catalog,
          hotelName: data.hotelName || "Your hotel",
        });
      } else if (section === "food") {
        setFood({
          menus: data.menus, orders: data.preorders.filter((order) => order.stay === user.stayId), now: data.hotelNow,
        });
      } else {
        setInbox(data);
      }
      setErrors((prev) => ({ ...prev, [section]: "" }));
    } catch (err) {
      if (!current() || controller.signal.aborted) return;
      if (err.response?.status === 401 || (section === "home" && err.response?.status === 403)) return expire();
      setErrors((prev) => ({ ...prev, [section]: getApiErrorMessage(err, "Could not refresh this section.") }));
    }
  }, [current, user, expire]);

  const sync = useCallback(() => {
    refresh("home");
    refresh("food");
    refresh("inbox");
    setMapRevision((version) => version + 1);
  }, [refresh]);

  useEffect(() => {
    session.current.alive = true;
    function online() {
      setOffline(false);
      sync();
    }
    function lost() {
      setOffline(true);
    }
    function visible() {
      if (!document.hidden) sync();
    }
    sync();
    const id = setInterval(visible, 30000);
    window.addEventListener("online", online);
    window.addEventListener("offline", lost);
    document.addEventListener("visibilitychange", visible);
    return () => {
      session.current.alive = false;
      Object.values(pending.current).forEach((controller) => controller.abort());
      clearInterval(id);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", lost);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [sync]);

  function changed(section, payload) {
    if (payload.stay !== user.stayId || !current()) return;
    refresh(section);
    refresh("inbox");
  }

  const { isReconnecting } = useRoomSocket({
    onReconnect: sync,
    onSessionReady: sync,
    onSessionEnded: expire,
    onGuestMenuChanged: () => {
      refresh("food");
      refresh("inbox");
    },
    onGuestMapChanged: () => setMapRevision((version) => version + 1),
    onIssueCreated: (ticket) => changed("home", ticket),
    onIssueUpdated: (ticket) => changed("home", ticket),
    onPreorderCreated: (order) => changed("food", order),
    onPreorderUpdated: (order) => changed("food", order),
  });

  async function mutate(method, path, body, section) {
    if (!current()) return;
    try {
      const result = await api[method](path, body);
      if (!current()) return;
      await refresh(section);
      if (section !== "inbox") refresh("inbox");
      return result;
    } catch (err) {
      if (err.response?.status === 401) expire();
      else if (err.response?.status === 403) {
        await refresh("home");
        if (current()) throw new Error(getApiErrorMessage(err, "This service is unavailable for your stay."));
      }
      else throw new Error(getApiErrorMessage(err, "Unable to send. Check your connection and try again."));
    }
  }

  return {
    home, food, inbox, sync, errors, offline, isReconnecting, mapRevision,
    post: (path, body, section) => mutate("post", path, body, section),
    markRead: (id) => mutate("patch", "/api/guest/notifications/" + encodeURIComponent(id) + "/read", {}, "inbox"),
  };
}
