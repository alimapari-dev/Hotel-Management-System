import { useCallback, useEffect, useRef, useState } from "react";
import { useRoomSocket } from "../../utils/useRoomSocket.js";
import { api, getApiErrorMessage, readStoredAuth } from "../../utils/api.js";
import { useAuth } from "../../utils/auth.jsx";
import { useToast } from "../ToastProvider.jsx";

import { matchesStay, ownTickets } from "./scope.js";

export function useStay() {
  const { user, logout, token } = useAuth();
  const { showToast, showError } = useToast();
  const [home, setHome] = useState(null);
  const [food, setFood] = useState(null);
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

  const refresh = useCallback(
    async (section) => {
      if (!current()) return;
      pending.current[section]?.abort();
      const controller = new AbortController();
      pending.current[section] = controller;
      try {
        const { data } = await api.get(section === "home" ? "/api/guest/my-room" : "/api/dining/today", {
          signal: controller.signal,
        });
        if (!current() || controller.signal.aborted) return;
        if (!matchesStay(data, user)) return expire();
        if (section === "home") {
          const { guestName, checkIn, accessCode } = data.stay;
          const tickets = ownTickets(data, user);
          setHome({
            guestName,
            checkIn,
            accessCode,
            tickets,
            room: data.room,
            hotelName: data.hotelName || "Your hotel",
            catalog: data.catalog.filter((c) => c.active),
          });
        } else {
          setFood({
            menus: data.menus,
            orders: data.preorders.filter((o) => o.stay === user.stayId),
            now: data.hotelNow,
          });
        }
        setErrors((prev) => ({ ...prev, [section]: "" }));
      } catch (err) {
        if (!current() || controller.signal.aborted) return;
        if ([401, 403].includes(err.response?.status)) return expire();
        setErrors((prev) => ({
          ...prev,
          [section]: getApiErrorMessage(
            err,
            "Could not refresh " + (section === "home" ? "your stay." : "dining."),
          ),
        }));
      }
    },
    [current, user, expire],
  );
  const sync = useCallback(() => {
    refresh("home");
    refresh("food");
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
      Object.values(pending.current).forEach((c) => c.abort());
      clearInterval(id);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", lost);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [sync]);
  function ticketChange(t) {
    if (t.stay !== user.stayId || !current()) return;
    refresh("home");
    showToast("Request · " + t.status.replaceAll("_", " "));
  }
  function orderChange(o) {
    if (o.stay !== user.stayId || !current()) return;
    refresh("food");
    showToast("Meal · " + o.status);
  }
  const { isReconnecting } = useRoomSocket({
    onReconnect: sync,
    onStatusChanged: (e) => {
      if (e.roomId === user.roomId) refresh("home");
    },
    onIssueCreated: ticketChange,
    onIssueUpdated: ticketChange,
    onIssueEscalated: ticketChange,
    onPreorderCreated: orderChange,
    onPreorderUpdated: orderChange,
    onDiningMenuUpdated: () => {
      refresh("food");
      showToast("The kitchen updated today’s menu.");
    },
  });

  async function post(path, body, section) {
    if (!current()) return;
    try {
      const res = await api.post(path, body);
      if (!current()) return;
      refresh(section);
      return res;
    } catch (err) {
      if (err.response?.status === 401) expire();
      else throw new Error(getApiErrorMessage(err, "Unable to send. Check your connection and try again."));
    }
  }
  return { home, food, post, sync, errors, offline, isReconnecting };
}
