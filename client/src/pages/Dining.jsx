import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const SERVICES = ["breakfast", "lunch", "dinner"];

function formatTime12h(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return hhmm || "";
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function toMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return 0;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export default function Dining() {
  const { user, isGuestStay, guestLogin, logout } = useAuth();
  const { showSuccess, showError } = useToast();

  const [accessCode, setAccessCode] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const [hotelNow, setHotelNow] = useState(null);
  const [stayInfo, setStayInfo] = useState(null);
  const [menus, setMenus] = useState([]);
  const [preorders, setPreorders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [activeService, setActiveService] = useState("dinner");
  const [vegOnly, setVegOnly] = useState(false);

  const [requestType, setRequestType] = useState("dish");
  const [selectedDishId, setSelectedDishId] = useState("");
  const [customRequestText, setCustomRequestText] = useState("");
  const [servings, setServings] = useState("1");
  const [dietaryNotes, setDietaryNotes] = useState("");
  const [requestedTime, setRequestedTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [respondingId, setRespondingId] = useState(null);

  const loadDining = useCallback(
    async ({ silent = false } = {}) => {
      if (!isGuestStay) return;
      try {
        if (!silent) setLoading(true);
        setError("");
        const { data } = await api.get("/api/dining/today");
        setHotelNow(data.hotelNow || null);
        setStayInfo(data.stay || null);
        setMenus(Array.isArray(data.menus) ? data.menus : []);
        setPreorders(Array.isArray(data.preorders) ? data.preorders : []);
      } catch (err) {
        const status = err?.response?.status;
        const msg = getApiErrorMessage(err, "Could not load dining menus.");
        setError(msg);
        if (status === 401) {
          logout();
          showError(msg);
        } else if (silent) {
          showError(msg);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isGuestStay, logout, showError],
  );

  useEffect(() => {
    if (isGuestStay) {
      loadDining();
    }
  }, [isGuestStay, loadDining]);

  const { isReconnecting } = useRoomSocket({
    onDiningMenuUpdated: () => {
      if (isGuestStay) loadDining({ silent: true });
    },
    onPreorderCreated: (order) => {
      setPreorders((prev) => {
        if (prev.some((o) => o._id === order._id)) return prev;
        return [order, ...prev];
      });
    },
    onPreorderUpdated: (order) => {
      setPreorders((prev) => {
        const exists = prev.some((o) => o._id === order._id);
        return exists
          ? prev.map((o) => (o._id === order._id ? order : o))
          : [order, ...prev];
      });
      showSuccess(`Order update: ${order.dishName} is now ${order.status}.`);
    },
    onReconnect: async () => {
      if (isGuestStay) {
        await loadDining({ silent: true });
        showSuccess("Reconnected. Dining synced.");
      }
    },
  });

  const activeMenu = useMemo(
    () => menus.find((m) => m.service === activeService) || null,
    [menus, activeService],
  );

  const visibleDishes = useMemo(() => {
    const all = activeMenu?.dishes || [];
    return vegOnly ? all.filter((d) => d.dietary === "veg") : all;
  }, [activeMenu, vegOnly]);

  const isClosed = useMemo(() => {
    if (!activeMenu || !hotelNow) return false;
    return hotelNow.minutes > toMinutes(activeMenu.preorderCutoffTime);
  }, [activeMenu, hotelNow]);

  useEffect(() => {
    if (!activeMenu) {
      setSelectedDishId("");
      setRequestedTime("");
      return;
    }

    const slots = activeMenu.availableSlots || [];
    setRequestedTime((prev) =>
      prev && slots.includes(prev) ? prev : slots[0] || "",
    );

    if (visibleDishes.length > 0) {
      setSelectedDishId((prev) =>
        prev && visibleDishes.some((d) => String(d._id) === prev)
          ? prev
          : String(visibleDishes[0]._id),
      );
    } else {
      setSelectedDishId("");
      if (activeMenu.dishes?.length > 0 && vegOnly) {
        setRequestType("custom");
      }
    }
  }, [activeMenu, visibleDishes, vegOnly]);

  async function handleGuestLogin(event) {
    event.preventDefault();
    try {
      setSigningIn(true);
      setError("");
      const signedIn = await guestLogin(accessCode);
      showSuccess(`Welcome, ${signedIn.name} (${signedIn.roomName}).`);
      setAccessCode("");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Invalid access code.");
      setError(msg);
      showError(msg);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSubmitPreorder(event) {
    event.preventDefault();
    if (!activeMenu) return;

    try {
      setSubmitting(true);
      const { data } = await api.post("/api/dining/preorders", {
        date: activeMenu.date,
        service: activeService,
        requestType,
        dishId: requestType === "dish" ? selectedDishId : "",
        customRequestText: requestType === "custom" ? customRequestText : "",
        servings: Number(servings),
        dietaryNotes,
        requestedTime,
      });

      setPreorders((prev) => {
        if (prev.some((o) => o._id === data._id)) return prev;
        return [data, ...prev];
      });
      setCustomRequestText("");
      setDietaryNotes("");
      showSuccess("Meal preorder sent to kitchen.");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Could not submit preorder.");
      showError(msg);
      if (err?.response?.status === 401) {
        logout();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRespond(orderId, accept) {
    try {
      setRespondingId(orderId);
      const { data } = await api.post(`/api/dining/preorders/${orderId}/respond`, {
        accept,
      });
      setPreorders((prev) =>
        prev.map((o) => (o._id === orderId ? data : o)),
      );
      showSuccess(
        accept ? "Confirmed suggested arrival time." : "Suggested time declined.",
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not respond to suggestion."));
    } finally {
      setRespondingId(null);
    }
  }

  if (!isGuestStay) {
    return (
      <div className="guest-page">
        <div className="guest-shell">
          <div className="login-card">
            <div className="login-header">
              <h1>Dining & Buffet Preorders</h1>
              <Link to="/guest" className="editor-link">
                Guest Portal
              </Link>
            </div>
            <p className="page-subtitle">
              Sign in with your room&apos;s 6-character stay access code to view today&apos;s buffet and preorder a meal (Demo Room 201 code: <code>201VIP</code>).
            </p>
            {error && (
              <div className="editor-error-banner" role="alert">
                {error}
              </div>
            )}
            <form className="login-form" onSubmit={handleGuestLogin}>
              <label className="login-field">
                <span>Access Code</span>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="e.g. 201VIP"
                  style={{ textTransform: "uppercase", letterSpacing: "0.14em" }}
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                />
              </label>
              <button
                type="submit"
                className="status-nav-link login-submit"
                disabled={signingIn}
              >
                {signingIn ? "Verifying…" : "Open Dining Menu"}
              </button>
            </form>
            <div className="login-footer-links">
              <Link to="/guest">Guest Room</Link>
              <Link to="/login">Staff Login</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="guest-page">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="guest-shell">
        <header className="guest-header">
          <div>
            <h1>Dining — {stayInfo?.roomName || user?.roomName}</h1>
            <p className="page-subtitle">
              {stayInfo?.guestName || user?.name} · Hotel time:{" "}
              {hotelNow ? formatTime12h(hotelNow.time) : "—"}
            </p>
          </div>
          <div className="header-actions">
            <Link to="/guest" className="editor-link">
              Room 3D & Issues
            </Link>
            <button
              type="button"
              className="editor-btn editor-btn-danger"
              onClick={logout}
            >
              Sign out
            </button>
          </div>
        </header>

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        <div className="filter-bar">
          {SERVICES.map((svc) => (
            <button
              key={svc}
              type="button"
              className={`editor-btn ${activeService === svc ? "editor-btn-primary" : ""}`}
              onClick={() => setActiveService(svc)}
            >
              {svc[0].toUpperCase() + svc.slice(1)}
            </button>
          ))}
          <button
            type="button"
            className={`editor-btn ${vegOnly ? "editor-btn-save" : ""}`}
            onClick={() => setVegOnly((prev) => !prev)}
          >
            {vegOnly ? "✓ Vegetarian only" : "Vegetarian only"}
          </button>
        </div>

        {loading && menus.length === 0 ? (
          <p className="rooms-empty">Loading today&apos;s menus…</p>
        ) : !activeMenu ? (
          <div className="panel-card">
            <h2>{activeService[0].toUpperCase() + activeService.slice(1)} Buffet</h2>
            <p className="page-subtitle">
              The {activeService} buffet menu has not been published yet. Please check back soon.
            </p>
          </div>
        ) : (
          <>
            <section className="panel-card guest-section">
              <div className="login-header">
                <h2>
                  {activeService[0].toUpperCase() + activeService.slice(1)} Buffet
                </h2>
                <span className="room-card-meta">
                  {formatTime12h(activeMenu.serviceStartTime)} –{" "}
                  {formatTime12h(activeMenu.serviceEndTime)}
                </span>
              </div>
              <div className="room-card-meta">
                Preorder cutoff: {formatTime12h(activeMenu.preorderCutoffTime)}
              </div>

              {isClosed && (
                <div className="editor-error-banner" role="alert">
                  Preorders for {activeService} closed at{" "}
                  {formatTime12h(activeMenu.preorderCutoffTime)}.
                </div>
              )}

              {visibleDishes.length === 0 ? (
                <div className="custom-empty-callout">
                  <p className="page-subtitle">
                    {vegOnly
                      ? "No vegetarian buffet dishes are listed for this service."
                      : "No dishes listed yet."}
                  </p>
                  <button
                    type="button"
                    className="editor-btn editor-btn-primary"
                    onClick={() => setRequestType("custom")}
                  >
                    Request a Custom Vegetarian Meal
                  </button>
                </div>
              ) : (
                <ul className="guest-request-list">
                  {visibleDishes.map((dish) => (
                    <li key={dish._id} className="guest-request-item">
                      <div>
                        <strong>{dish.name}</strong>{" "}
                        <span
                          className={`diet-badge ${dish.dietary === "veg" ? "is-veg" : "is-nonveg"}`}
                        >
                          {dish.dietary === "veg" ? "Veg" : "Non-Veg"}
                        </span>
                        {dish.description && (
                          <div className="room-card-meta">{dish.description}</div>
                        )}
                        {dish.allergens && (
                          <div className="room-card-meta">
                            Allergens: {dish.allergens}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <form className="panel-card guest-section" onSubmit={handleSubmitPreorder}>
              <h2>Preorder a Meal</h2>

              <div className="unit-toggle" role="group" aria-label="Order type">
                <button
                  type="button"
                  className={`unit-btn ${requestType === "dish" ? "is-active" : ""}`}
                  onClick={() => setRequestType("dish")}
                  disabled={visibleDishes.length === 0}
                >
                  Buffet Dish
                </button>
                <button
                  type="button"
                  className={`unit-btn ${requestType === "custom" ? "is-active" : ""}`}
                  onClick={() => setRequestType("custom")}
                >
                  Custom Request
                </button>
              </div>

              {requestType === "dish" && visibleDishes.length > 0 ? (
                <label className="form-field">
                  <span>Select Dish</span>
                  <select
                    value={selectedDishId}
                    onChange={(e) => setSelectedDishId(e.target.value)}
                  >
                    {visibleDishes.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name} ({d.dietary === "veg" ? "Veg" : "Non-Veg"})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="form-field">
                  <span>Custom Meal Request</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Paneer and rice"
                    value={customRequestText}
                    onChange={(e) => setCustomRequestText(e.target.value)}
                  />
                </label>
              )}

              <div className="form-fields-row">
                <label className="form-field">
                  <span>Servings</span>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={servings}
                    onChange={(e) => setServings(e.target.value)}
                  />
                </label>

                <label className="form-field">
                  <span>Arrival Time</span>
                  <select
                    value={requestedTime}
                    onChange={(e) => setRequestedTime(e.target.value)}
                  >
                    {(activeMenu.availableSlots || []).map((slot) => (
                      <option key={slot} value={slot}>
                        {formatTime12h(slot)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="form-field">
                <span>Dietary Notes (optional)</span>
                <input
                  type="text"
                  placeholder="e.g. No onion/garlic, mild spice"
                  value={dietaryNotes}
                  onChange={(e) => setDietaryNotes(e.target.value)}
                />
              </label>

              <button
                type="submit"
                className="status-nav-link"
                disabled={submitting || isClosed || !requestedTime}
              >
                {submitting ? "Submitting…" : "Send Preorder"}
              </button>
            </form>
          </>
        )}

        <section className="panel-card guest-section">
          <h2>My Preorders ({preorders.length})</h2>
          {preorders.length === 0 ? (
            <p className="page-subtitle">You have not placed any preorders yet.</p>
          ) : (
            <ul className="guest-request-list">
              {preorders.map((order) => (
                <li key={order._id} className="preorder-card">
                  <div className="login-header">
                    <strong>
                      {order.servings}x {order.dishName}
                    </strong>
                    <span className={`dining-status-pill st-${order.status}`}>
                      {order.status}
                    </span>
                  </div>
                  <div className="room-card-meta">
                    {order.service.toUpperCase()} · Requested:{" "}
                    {formatTime12h(order.requestedTime)}
                    {order.confirmedTime &&
                      ` · Confirmed: ${formatTime12h(order.confirmedTime)}`}
                  </div>
                  {order.dietaryNotes && (
                    <div className="room-card-meta">
                      Notes: {order.dietaryNotes}
                    </div>
                  )}
                  {order.status === "declined" && order.declineReason && (
                    <div className="editor-error-banner" role="alert">
                      Declined: {order.declineReason}
                    </div>
                  )}
                  {order.status === "suggested" && order.suggestedTime && (
                    <div className="suggested-time-box">
                      <span>
                        Chef suggested{" "}
                        <strong>{formatTime12h(order.suggestedTime)}</strong>
                      </span>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="editor-btn editor-btn-save"
                          disabled={respondingId === order._id}
                          onClick={() => handleRespond(order._id, true)}
                        >
                          Accept Time
                        </button>
                        <button
                          type="button"
                          className="editor-btn editor-btn-danger"
                          disabled={respondingId === order._id}
                          onClick={() => handleRespond(order._id, false)}
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
