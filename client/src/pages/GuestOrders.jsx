import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const ORDER_STATUS_LABELS = {
  pending: "Requested",
  suggested: "Time Suggested",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  served: "Completed",
  declined: "Unavailable",
};

export default function GuestOrders() {
  const { showSuccess, showError } = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get("/api/dining/my-preorders");
      setOrders(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load food orders."));
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const { reconnecting } = useRoomSocket({
    onDiningPreorderCreated: loadOrders,
    onDiningPreorderUpdated: loadOrders,
    onReconnectSync: loadOrders,
  });

  async function respondToSuggestion(orderId, decision) {
    try {
      await api.post(`/api/dining/preorders/${orderId}/respond`, { decision });
      showSuccess(decision === "accept" ? "Confirmed suggested time." : "Order declined.");
      loadOrders();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not respond to suggestion."));
    }
  }

  return (
    <PortalLayout
      panel="guest"
      title="My Food Orders"
      subtitle="Track your buffet preorders and custom dietary requests"
      reconnecting={reconnecting}
      actions={
        <Link to="/guest/dining" className="btn-primary-sm">
          Browse Menu
        </Link>
      }
    >
      {loading ? (
        <div className="skeleton-card">Loading your food orders…</div>
      ) : orders.length === 0 ? (
        <div className="glass-card empty-state">
          <p>No food preorders yet.</p>
          <Link to="/guest/dining" className="btn-primary-sm">
            Explore Today&apos;s Buffet
          </Link>
        </div>
      ) : (
        <div className="card-stack">
          {orders.map((order) => (
            <article key={order._id} className="glass-card ticket-card-guest">
              <div className="card-header-row">
                <div>
                  <span className="ticket-code">{order.service.toUpperCase()}</span>
                  <h3>
                    {order.dishName} ({order.servings} serving{order.servings > 1 ? "s" : ""})
                  </h3>
                  <small className="muted-text">
                    Requested: {order.requestedTime}
                    {order.confirmedTime ? ` · Confirmed: ${order.confirmedTime}` : ""}
                  </small>
                </div>
                <span className={`pill pill-${order.status}`}>
                  {ORDER_STATUS_LABELS[order.status] || order.status}
                </span>
              </div>

              {order.dietaryNotes && (
                <p className="ticket-note">Notes: {order.dietaryNotes}</p>
              )}
              {order.allergyInfo && (
                <p className="ticket-note">
                  Allergies: {order.allergyInfo}{" "}
                  {!order.allergyConfirmed && "(Pending kitchen confirmation)"}
                </p>
              )}
              {order.declineReason && (
                <p className="ticket-error">Reason: {order.declineReason}</p>
              )}
              {order.status === "suggested" && order.suggestedTime && (
                <div className="suggested-box">
                  <span>Chef suggested arrival time: <strong>{order.suggestedTime}</strong></span>
                  <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                    <button
                      type="button"
                      className="btn-primary-sm"
                      onClick={() => respondToSuggestion(order._id, "accept")}
                    >
                      Accept {order.suggestedTime}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => respondToSuggestion(order._id, "decline")}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </PortalLayout>
  );
}
