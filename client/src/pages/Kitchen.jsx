import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks, ReconnectingBanner } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";

const SERVICES = ["breakfast", "lunch", "dinner"];

const DEFAULT_TEMPLATES = {
  breakfast: {
    serviceStartTime: "07:00",
    serviceEndTime: "10:30",
    preorderCutoffTime: "10:00",
    slotsText: "07:30, 08:00, 08:30, 09:00, 09:30, 10:00",
  },
  lunch: {
    serviceStartTime: "12:00",
    serviceEndTime: "15:00",
    preorderCutoffTime: "14:30",
    slotsText: "12:30, 13:00, 13:30, 14:00, 14:30",
  },
  dinner: {
    serviceStartTime: "19:00",
    serviceEndTime: "23:30",
    preorderCutoffTime: "22:30",
    slotsText: "19:00, 19:30, 20:00, 20:30, 21:00, 21:30",
  },
};

function formatTime12h(hhmm) {
  if (!hhmm || !hhmm.includes(":")) return hhmm || "";
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export default function Kitchen() {
  const { canManageKitchen } = useAuth();
  const { showSuccess, showError } = useToast();

  const [selectedDate, setSelectedDate] = useState("");
  const [activeService, setActiveService] = useState("dinner");
  const [menus, setMenus] = useState([]);
  const [preorders, setPreorders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingMenu, setSavingMenu] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState(null);

  const [suggestDrafts, setSuggestDrafts] = useState({});
  const [declineDrafts, setDeclineDrafts] = useState({});
  const [openSuggestId, setOpenSuggestId] = useState(null);
  const [openDeclineId, setOpenDeclineId] = useState(null);

  const [menuForm, setMenuForm] = useState({
    serviceStartTime: DEFAULT_TEMPLATES.dinner.serviceStartTime,
    serviceEndTime: DEFAULT_TEMPLATES.dinner.serviceEndTime,
    preorderCutoffTime: DEFAULT_TEMPLATES.dinner.preorderCutoffTime,
    slotsText: DEFAULT_TEMPLATES.dinner.slotsText,
    dishes: [],
    published: false,
  });

  const [newDish, setNewDish] = useState({
    name: "",
    dietary: "veg",
    description: "",
    allergens: "",
  });

  const loadKitchen = useCallback(
    async ({ silent = false, dateOverride } = {}) => {
      try {
        if (!silent) setLoading(true);
        const queryDate = dateOverride !== undefined ? dateOverride : selectedDate;
        const params = queryDate ? { date: queryDate } : {};
        const [menusRes, ordersRes] = await Promise.all([
          api.get("/api/dining/menus", { params }),
          canManageKitchen
            ? api.get("/api/dining/preorders", { params })
            : Promise.resolve({ data: { preorders: [] } }),
        ]);

        const resolvedDate = menusRes.data?.date || queryDate;
        if (!queryDate && resolvedDate) {
          setSelectedDate(resolvedDate);
        }
        setMenus(Array.isArray(menusRes.data?.menus) ? menusRes.data.menus : []);
        setPreorders(
          Array.isArray(ordersRes.data?.preorders) ? ordersRes.data.preorders : [],
        );
      } catch (err) {
        if (silent) {
          showError(getApiErrorMessage(err, "Could not sync kitchen queue."));
        } else {
          showError(getApiErrorMessage(err, "Could not load kitchen data."));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [selectedDate, canManageKitchen, showError],
  );

  useEffect(() => {
    loadKitchen();
  }, [loadKitchen]);

  const currentMenu = useMemo(
    () => menus.find((m) => m.service === activeService) || null,
    [menus, activeService],
  );

  useEffect(() => {
    if (currentMenu) {
      setMenuForm({
        serviceStartTime: currentMenu.serviceStartTime,
        serviceEndTime: currentMenu.serviceEndTime,
        preorderCutoffTime: currentMenu.preorderCutoffTime,
        slotsText: (currentMenu.availableSlots || []).join(", "),
        dishes: (currentMenu.dishes || []).map((d) => ({ ...d })),
        published: Boolean(currentMenu.published),
      });
    } else {
      const tpl = DEFAULT_TEMPLATES[activeService];
      setMenuForm({
        serviceStartTime: tpl.serviceStartTime,
        serviceEndTime: tpl.serviceEndTime,
        preorderCutoffTime: tpl.preorderCutoffTime,
        slotsText: tpl.slotsText,
        dishes: [],
        published: false,
      });
    }
  }, [currentMenu, activeService]);

  const { isReconnecting } = useRoomSocket({
    onDiningMenuUpdated: (updatedMenu) => {
      if (updatedMenu?.date === selectedDate) {
        setMenus((prev) => {
          const exists = prev.some((m) => m.service === updatedMenu.service);
          return exists
            ? prev.map((m) =>
                m.service === updatedMenu.service ? updatedMenu : m,
              )
            : [...prev, updatedMenu];
        });
      }
    },
    onPreorderCreated: (order) => {
      if (!selectedDate || order.date === selectedDate) {
        setPreorders((prev) => {
          if (prev.some((o) => o._id === order._id)) return prev;
          return [...prev, order];
        });
        showSuccess(`New preorder: ${order.roomName} — ${order.dishName}`);
      }
    },
    onPreorderUpdated: (order) => {
      setPreorders((prev) =>
        prev.map((o) => (o._id === order._id ? order : o)),
      );
    },
    onReconnect: async () => {
      await loadKitchen({ silent: true });
      showSuccess("Reconnected. Kitchen queue synced.");
    },
  });

  function handleAddDish() {
    const trimmed = newDish.name.trim();
    if (!trimmed) {
      showError("Enter a dish name.");
      return;
    }
    setMenuForm((prev) => ({
      ...prev,
      dishes: [
        ...prev.dishes,
        {
          name: trimmed,
          dietary: newDish.dietary,
          description: newDish.description.trim(),
          allergens: newDish.allergens.trim(),
        },
      ],
    }));
    setNewDish({ name: "", dietary: "veg", description: "", allergens: "" });
  }

  function handleRemoveDish(index) {
    setMenuForm((prev) => ({
      ...prev,
      dishes: prev.dishes.filter((_, i) => i !== index),
    }));
  }

  async function saveMenu(publishFlag) {
    if (!canManageKitchen) {
      showError("Sign in as chef or admin to manage menus.");
      return;
    }

    const availableSlots = menuForm.slotsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      setSavingMenu(true);
      const { data } = await api.put("/api/dining/menus", {
        date: selectedDate,
        service: activeService,
        serviceStartTime: menuForm.serviceStartTime,
        serviceEndTime: menuForm.serviceEndTime,
        preorderCutoffTime: menuForm.preorderCutoffTime,
        availableSlots,
        dishes: menuForm.dishes,
        published: publishFlag,
      });

      setMenus((prev) => {
        const exists = prev.some((m) => m.service === data.service);
        return exists
          ? prev.map((m) => (m.service === data.service ? data : m))
          : [...prev, data];
      });
      showSuccess(
        `${activeService.toUpperCase()} menu ${publishFlag ? "published" : "saved as draft"}.`,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to save menu."));
    } finally {
      setSavingMenu(false);
    }
  }

  async function handleOrderAction(orderId, payload) {
    try {
      setBusyOrderId(orderId);
      const { data } = await api.patch(`/api/dining/preorders/${orderId}`, payload);
      setPreorders((prev) =>
        prev.map((o) => (o._id === orderId ? data : o)),
      );
      setOpenSuggestId(null);
      setOpenDeclineId(null);
      showSuccess(`Order updated (${data.status}).`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update order."));
    } finally {
      setBusyOrderId(null);
    }
  }

  const ordersByService = useMemo(() => {
    const grouped = { breakfast: [], lunch: [], dinner: [] };
    for (const order of preorders) {
      if (grouped[order.service]) {
        grouped[order.service].push(order);
      }
    }
    for (const svc of SERVICES) {
      grouped[svc].sort((a, b) =>
        (a.confirmedTime || a.requestedTime).localeCompare(
          b.confirmedTime || b.requestedTime,
        ),
      );
    }
    return grouped;
  }, [preorders]);

  return (
    <div className="page-shell">
      <ReconnectingBanner isReconnecting={isReconnecting} />

      <div className="page-container">
        <header className="page-header">
          <div>
            <h1>Kitchen — Buffet Menus & Preorders</h1>
            <p className="page-subtitle">
              Publish daily Breakfast, Lunch, and Dinner buffet menus and manage guest arrival preorders.
            </p>
          </div>
          <div className="header-actions">
            <NavLinks dark />
            <AuthBar />
          </div>
        </header>

        {!canManageKitchen && (
          <div className="editor-error-banner" role="alert">
            Chef or Admin sign-in is required for Kitchen operations.{" "}
            <Link to="/login">Sign in</Link>
          </div>
        )}

        <section className="panel-card form-grid">
          <div className="login-header">
            <h2>1. Buffet Menu Builder</h2>
            <label className="editor-floor-field">
              <span>Date</span>
              <input
                type="date"
                className="editor-text-input"
                style={{ width: 140 }}
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  loadKitchen({ dateOverride: e.target.value });
                }}
              />
            </label>
          </div>

          <div className="filter-bar">
            {SERVICES.map((svc) => {
              const found = menus.find((m) => m.service === svc);
              return (
                <button
                  key={svc}
                  type="button"
                  className={`editor-btn ${activeService === svc ? "editor-btn-primary" : ""}`}
                  onClick={() => setActiveService(svc)}
                >
                  {svc.toUpperCase()} {found?.published ? "• Published" : "• Draft"}
                </button>
              );
            })}
          </div>

          <div className="form-fields-row">
            <label className="form-field">
              <span>Service Start (HH:MM)</span>
              <input
                type="time"
                value={menuForm.serviceStartTime}
                onChange={(e) =>
                  setMenuForm({ ...menuForm, serviceStartTime: e.target.value })
                }
              />
            </label>
            <label className="form-field">
              <span>Service End (HH:MM)</span>
              <input
                type="time"
                value={menuForm.serviceEndTime}
                onChange={(e) =>
                  setMenuForm({ ...menuForm, serviceEndTime: e.target.value })
                }
              />
            </label>
            <label className="form-field">
              <span>Preorder Cutoff (HH:MM)</span>
              <input
                type="time"
                value={menuForm.preorderCutoffTime}
                onChange={(e) =>
                  setMenuForm({ ...menuForm, preorderCutoffTime: e.target.value })
                }
              />
            </label>
            <label className="form-field">
              <span>Arrival Slots (24h comma-separated)</span>
              <input
                type="text"
                value={menuForm.slotsText}
                onChange={(e) =>
                  setMenuForm({ ...menuForm, slotsText: e.target.value })
                }
              />
            </label>
          </div>

          <div className="kitchen-dishes-box">
            <h3>Dishes ({menuForm.dishes.length})</h3>
            <div className="form-fields-row">
              <label className="form-field">
                <span>Dish Name</span>
                <input
                  type="text"
                  placeholder="e.g. Grilled Salmon"
                  value={newDish.name}
                  onChange={(e) =>
                    setNewDish({ ...newDish, name: e.target.value })
                  }
                />
              </label>
              <label className="form-field">
                <span>Dietary Label</span>
                <select
                  value={newDish.dietary}
                  onChange={(e) =>
                    setNewDish({ ...newDish, dietary: e.target.value })
                  }
                >
                  <option value="veg">Vegetarian</option>
                  <option value="non_veg">Non-Vegetarian</option>
                </select>
              </label>
              <label className="form-field">
                <span>Description (optional)</span>
                <input
                  type="text"
                  placeholder="Short description"
                  value={newDish.description}
                  onChange={(e) =>
                    setNewDish({ ...newDish, description: e.target.value })
                  }
                />
              </label>
              <label className="form-field">
                <span>Allergens (optional)</span>
                <input
                  type="text"
                  placeholder="e.g. Dairy, Nuts"
                  value={newDish.allergens}
                  onChange={(e) =>
                    setNewDish({ ...newDish, allergens: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="editor-btn"
                disabled={!canManageKitchen}
                onClick={handleAddDish}
              >
                + Add Dish
              </button>
            </div>

            {menuForm.dishes.length > 0 && (
              <ul className="kitchen-dish-list">
                {menuForm.dishes.map((d, idx) => (
                  <li key={`${d.name}-${idx}`} className="kitchen-dish-row">
                    <div>
                      <strong>{d.name}</strong>{" "}
                      <span
                        className={`diet-badge ${d.dietary === "veg" ? "is-veg" : "is-nonveg"}`}
                      >
                        {d.dietary === "veg" ? "Vegetarian" : "Non-Vegetarian"}
                      </span>
                      {d.description && (
                        <div className="room-card-meta">{d.description}</div>
                      )}
                      {d.allergens && (
                        <div className="room-card-meta">
                          Allergens: {d.allergens}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="editor-btn editor-btn-danger"
                      disabled={!canManageKitchen}
                      onClick={() => handleRemoveDish(idx)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="editor-btn"
              disabled={!canManageKitchen || savingMenu}
              onClick={() => saveMenu(false)}
            >
              Save Draft
            </button>
            <button
              type="button"
              className="editor-btn editor-btn-save"
              disabled={!canManageKitchen || savingMenu}
              onClick={() => saveMenu(true)}
            >
              {savingMenu
                ? "Saving…"
                : currentMenu?.published
                  ? "Update Published Menu"
                  : "Publish Menu"}
            </button>
          </div>
        </section>

        <section className="panel-card form-grid">
          <h2>2. Preorder Queue (Grouped by Service & Arrival Time)</h2>
          {loading ? (
            <p className="page-subtitle">Loading preorders…</p>
          ) : (
            SERVICES.map((svc) => {
              const list = ordersByService[svc];
              const svcMenu = menus.find((m) => m.service === svc);
              const slots = svcMenu?.availableSlots || [];

              return (
                <div key={svc} className="kitchen-queue-group">
                  <h3>
                    {svc.toUpperCase()} ({list.length})
                  </h3>
                  {list.length === 0 ? (
                    <p className="room-card-meta">No preorders for {svc}.</p>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Room</th>
                            <th>Dish / Custom Request</th>
                            <th>Servings</th>
                            <th>Dietary Notes</th>
                            <th>Requested Time</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((order) => {
                            const nextLabel =
                              order.status === "confirmed"
                                ? "Preparing"
                                : order.status === "preparing"
                                  ? "Ready"
                                  : order.status === "ready"
                                    ? "Served"
                                    : null;

                            return (
                              <tr key={order._id}>
                                <td>
                                  <strong>{order.roomName}</strong>
                                  <div className="room-card-meta">
                                    {order.guestName}
                                  </div>
                                </td>
                                <td>
                                  <strong>{order.dishName}</strong>{" "}
                                  {order.requestType === "custom" && (
                                    <span className="sev-pill sev-medium">
                                      Custom
                                    </span>
                                  )}
                                </td>
                                <td>{order.servings}</td>
                                <td>{order.dietaryNotes || "—"}</td>
                                <td>
                                  {formatTime12h(order.requestedTime)}
                                  {order.confirmedTime && (
                                    <div className="room-card-meta">
                                      Confirmed: {formatTime12h(order.confirmedTime)}
                                    </div>
                                  )}
                                  {order.status === "suggested" &&
                                    order.suggestedTime && (
                                      <div className="room-card-meta">
                                        Suggested: {formatTime12h(order.suggestedTime)}
                                      </div>
                                    )}
                                </td>
                                <td>
                                  <span className={`dining-status-pill st-${order.status}`}>
                                    {order.status}
                                  </span>
                                  {order.declineReason && (
                                    <div className="room-card-meta">
                                      {order.declineReason}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div className="table-actions">
                                    {(order.status === "pending" ||
                                      order.status === "suggested") && (
                                      <>
                                        <button
                                          type="button"
                                          className="editor-btn editor-btn-save"
                                          disabled={!canManageKitchen || busyOrderId === order._id}
                                          onClick={() =>
                                            handleOrderAction(order._id, {
                                              action: "confirm",
                                            })
                                          }
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          className="editor-btn"
                                          disabled={!canManageKitchen || busyOrderId === order._id}
                                          onClick={() => {
                                            setOpenDeclineId(null);
                                            setOpenSuggestId(
                                              openSuggestId === order._id
                                                ? null
                                                : order._id,
                                            );
                                            setSuggestDrafts((prev) => ({
                                              ...prev,
                                              [order._id]:
                                                prev[order._id] ||
                                                slots.find(
                                                  (s) => s !== order.requestedTime,
                                                ) ||
                                                order.requestedTime,
                                            }));
                                          }}
                                        >
                                          Suggest Time
                                        </button>
                                      </>
                                    )}

                                    {nextLabel && (
                                      <button
                                        type="button"
                                        className="editor-btn editor-btn-primary"
                                        disabled={!canManageKitchen || busyOrderId === order._id}
                                        onClick={() =>
                                          handleOrderAction(order._id, {
                                            action: "advance",
                                          })
                                        }
                                      >
                                        Mark {nextLabel}
                                      </button>
                                    )}

                                    {order.status !== "served" &&
                                      order.status !== "declined" && (
                                        <button
                                          type="button"
                                          className="editor-btn editor-btn-danger"
                                          disabled={!canManageKitchen || busyOrderId === order._id}
                                          onClick={() => {
                                            setOpenSuggestId(null);
                                            setOpenDeclineId(
                                              openDeclineId === order._id
                                                ? null
                                                : order._id,
                                            );
                                          }}
                                        >
                                          Decline
                                        </button>
                                      )}
                                  </div>

                                  {openSuggestId === order._id && (
                                    <div className="kitchen-inline-action">
                                      <select
                                        value={suggestDrafts[order._id] || ""}
                                        onChange={(e) =>
                                          setSuggestDrafts((prev) => ({
                                            ...prev,
                                            [order._id]: e.target.value,
                                          }))
                                        }
                                      >
                                        {slots.map((s) => (
                                          <option key={s} value={s}>
                                            {formatTime12h(s)}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="editor-btn editor-btn-primary"
                                        onClick={() =>
                                          handleOrderAction(order._id, {
                                            action: "suggest",
                                            suggestedTime: suggestDrafts[order._id],
                                          })
                                        }
                                      >
                                        Send
                                      </button>
                                    </div>
                                  )}

                                  {openDeclineId === order._id && (
                                    <div className="kitchen-inline-action">
                                      <input
                                        type="text"
                                        placeholder="Reason for declining"
                                        value={declineDrafts[order._id] || ""}
                                        onChange={(e) =>
                                          setDeclineDrafts((prev) => ({
                                            ...prev,
                                            [order._id]: e.target.value,
                                          }))
                                        }
                                      />
                                      <button
                                        type="button"
                                        className="editor-btn editor-btn-danger"
                                        onClick={() =>
                                          handleOrderAction(order._id, {
                                            action: "decline",
                                            reason: declineDrafts[order._id] || "",
                                          })
                                        }
                                      >
                                        Confirm Decline
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
