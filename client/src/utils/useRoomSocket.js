import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { readStoredAuth, serverUrl } from "./api.js";
import { useAuth } from "./auth.jsx";

export function useRoomSocket({
  onStatusChanged,
  onIssueCreated,
  onIssueUpdated,
  onIssueEscalated,
  onFloorplanUpdated,
  onActivityNew,
  onDiningMenuUpdated,
  onPreorderCreated,
  onPreorderUpdated,
  onReconnect,
} = {}) {
  const { token } = useAuth();
  const [isConnected, setIsConnected] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);

  const socketRef = useRef(null);
  const wasDisconnectedRef = useRef(false);
  const hasConnectedOnceRef = useRef(false);

  const handlersRef = useRef({});
  handlersRef.current = {
    onStatusChanged,
    onIssueCreated,
    onIssueUpdated,
    onIssueEscalated,
    onFloorplanUpdated,
    onActivityNew,
    onDiningMenuUpdated,
    onPreorderCreated,
    onPreorderUpdated,
    onReconnect,
  };

  useEffect(() => {
    const initialToken = readStoredAuth().token;
    const socket = io(serverUrl, {
      auth: { token: initialToken || "" },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setIsConnected(true);
      setIsReconnecting(false);

      if (wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;
        handlersRef.current.onReconnect?.();
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
      wasDisconnectedRef.current = true;
      setIsReconnecting(true);
    });

    socket.on("connect_error", () => {
      setIsConnected(false);
      if (hasConnectedOnceRef.current) {
        wasDisconnectedRef.current = true;
      }
      setIsReconnecting(true);
    });

    socket.on("room:status_changed", (payload) => {
      handlersRef.current.onStatusChanged?.(payload);
    });

    socket.on("issue:created", (payload) => {
      handlersRef.current.onIssueCreated?.(payload);
    });

    socket.on("issue:updated", (payload) => {
      handlersRef.current.onIssueUpdated?.(payload);
    });

    socket.on("issue:escalated", (payload) => {
      handlersRef.current.onIssueEscalated?.(payload);
    });

    socket.on("floorplan:updated", (payload) => {
      handlersRef.current.onFloorplanUpdated?.(payload);
    });

    socket.on("activity:new", (payload) => {
      handlersRef.current.onActivityNew?.(payload);
    });

    socket.on("dining:menu_updated", (payload) => {
      handlersRef.current.onDiningMenuUpdated?.(payload);
    });

    socket.on("dining:preorder_created", (payload) => {
      handlersRef.current.onPreorderCreated?.(payload);
    });

    socket.on("dining:preorder_updated", (payload) => {
      handlersRef.current.onPreorderUpdated?.(payload);
    });

    return () => {
      socketRef.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (socketRef.current) {
      socketRef.current.auth = { token: token || "" };
      if (socketRef.current.connected) {
        socketRef.current.emit("auth:refresh", { token: token || "" });
      }
    }
  }, [token]);

  return { isConnected, isReconnecting };
}
