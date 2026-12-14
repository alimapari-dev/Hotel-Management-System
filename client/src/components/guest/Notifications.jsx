import { useState } from "react";
import { Link } from "react-router-dom";

const paths = { menu: "/guest/dining", issue: "/guest/tickets", order: "/guest/orders" };

export default function Notifications({ inbox, errors, markRead }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function read(id) {
    setBusy(id);
    setError("");
    try {
      await markRead(id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <h2>Notifications {inbox?.unreadCount > 0 && <span className="lr-badge">{inbox.unreadCount} unread</span>}</h2>
      {errors.inbox && <p role="alert">{errors.inbox}</p>}
      {!inbox && !errors.inbox && <p role="status">Loading your notifications…</p>}
      {inbox?.notifications.length === 0 && <p>No updates for this stay yet.</p>}
      {error && <p role="alert">{error}</p>}
      {inbox?.notifications.map((item) => (
        <article className="lr-record" key={item.id}>
          <small>{new Date(item.createdAt).toLocaleString()} · {item.readAt ? "Read" : "Unread"}</small>
          <h3>{item.title}</h3>
          <p>{item.detail}</p>
          <div className="lr-row">
            <Link to={paths[item.type]}>View {item.type === "issue" ? "requests" : item.type === "order" ? "orders" : "menu"}</Link>
            {!item.readAt && <button className="lr-link" disabled={Boolean(busy)} onClick={() => read(item.id)}>
              {busy === item.id ? "Marking…" : "Mark as read"}
            </button>}
          </div>
        </article>
      ))}
    </>
  );
}
