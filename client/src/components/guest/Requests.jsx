import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import { IssueSymbolIcon, getIssueIconKind } from "../IssueSymbol.jsx";
import { useToast } from "../ToastProvider.jsx";

export const topics = {
  "WiFi router": "Wi-Fi",
  bed: "Cleaning",
  AC: "AC",
  TV: "TV",
  socket: "Power",
  wardrobe: "Wardrobe",
  "washroom unit": "Water",
};
const labels = {
  open: "Received",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In progress",
  resolved: "Resolved",
};

export function IssueForm({ home, initial, post, offline }) {
  const { room, catalog } = home;
  const start =
    catalog.find((c) => c._id === initial.entry) ||
    catalog.find((c) => c.category === (initial.category || topics[initial.amenity]));
  const [category, choose] = useState(start?.category || "");
  const [entry, select] = useState(start?._id || "");
  const [amenity, setAmenity] = useState(initial.amenity || "");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const navigate = useNavigate();
  const { showSuccess } = useToast();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function send(e) {
    e.preventDefault();
    const note = e.currentTarget.note.value;
    setSending(true);
    try {
      const imageUrl = file
        ? await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error("Could not read the photo."));
            reader.readAsDataURL(file);
          })
        : "";
      const res = await post(
        "/api/issues",
        { roomId: room._id, catalogEntryId: entry, amenity, note, imageUrl },
        "home",
      );
      if (!res) return;
      showSuccess(
        res.status === 200
          ? "Your report was merged into an existing request."
          : "Request sent to the hotel team.",
      );
      navigate("/guest/tickets", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }
  return (
    <form onSubmit={send}>
      <div className="lr-eyebrow">
        {room.name} · Floor {room.floor}
      </div>
      <h2>Request service</h2>
      {!catalog.length && <p>No services are currently listed.</p>}
      <div className="lr-chips">
        {[...new Set(catalog.map((c) => c.category))].map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={category === cat}
            onClick={() => {
              choose(cat);
              select("");
              if (topics[amenity] && topics[amenity] !== cat) setAmenity("");
            }}
          >
            <IssueSymbolIcon kind={getIssueIconKind({ category: cat })} />
            {cat}
          </button>
        ))}
      </div>
      <label>
        What needs attention?
        <select value={entry} required onChange={(e) => select(e.target.value)}>
          <option value="">{category ? "Select a request" : "Choose a category above"}</option>
          {catalog
            .filter((c) => c.category === category)
            .map((c) => (
              <option key={c._id} value={c._id}>
                {c.issue}
              </option>
            ))}
        </select>
      </label>
      <label>
        Amenity
        <select value={amenity} onChange={(e) => setAmenity(e.target.value)}>
          <option value="">General room request</option>
          {[...new Set(room.amenities.map((a) => a.type))].map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      <label>
        Additional details <textarea name="note" rows={2} placeholder="Optional details for our team" />
      </label>
      <label>
        Attach a photo (optional, up to 2 MB)
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const next = e.target.files[0];
            if (next && (next.size > 2097152 || !next.type.startsWith("image/"))) {
              setError("Please choose an image up to 2 MB.");
              e.target.value = "";
              setFile(null);
            } else {
              setFile(next);
              setError("");
            }
          }}
        />
      </label>
      {preview && <img className="lr-photo" alt="Attachment preview" src={preview} />}
      {error && <p role="alert">{error}</p>}
      <button className="lr-primary" disabled={!catalog.some((c) => c._id === entry) || sending || offline}>
        {sending ? "Sending…" : offline ? "Offline" : "Submit request"}
      </button>
    </form>
  );
}

function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function Tickets({ home }) {
  const [now, setNow] = useState(Date.now);
  const active = home.tickets.some((t) => t.status !== "resolved");
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return (
    <>
      <div className="lr-eyebrow">{home.room.name}</div>
      <div className="lr-between">
        <h1>My requests</h1>
        <Link className="lr-primary" state={{ from: "/guest/tickets" }} to="/guest/report-issue">
          <Plus />
          New request
        </Link>
      </div>
      {!home.tickets.length && <p>No service requests for this stay.</p>}
      {home.tickets.map((t) => {
        const times = {
          open: t.createdAt,
          assigned: t.assignedAt,
          accepted: t.acceptedAt,
          resolved: t.resolvedAt,
        };
        for (const event of t.history) times[event.status] ||= event.timestamp;
        const total =
          t.resolutionDurationMs ??
          (t.resolvedAt ? Date.parse(t.resolvedAt) : now) - Date.parse(t.startedAt || t.createdAt);
        return (
          <article className="lr-record" key={t._id}>
            <small>
              {t.ticketCode || t._id.slice(-6)} · {t.category} {t.amenity && "· " + t.amenity}
            </small>
            <div className="lr-between">
              <h2>{t.issue}</h2>
              <span className="lr-badge">
                {labels[t.status]} · {duration(total)}
              </span>
            </div>
            {t.note && <p>{t.note}</p>}
            <ol>
              {Object.entries(labels)
                .filter(([k]) => k !== "assigned" || times.assigned || t.status === k)
                .map(([k, v]) => (
                  <li
                    key={k}
                    className={times[k] ? "lr-done" : ""}
                    aria-current={k === t.status ? "step" : undefined}
                  >
                    {times[k] && <Check size={15} />}
                    {v}
                    <small>{times[k] && new Date(times[k]).toLocaleString()}</small>
                  </li>
                ))}
            </ol>
            {t.status === "resolved" && t.resolutionNotes && <p>Resolution · {t.resolutionNotes}</p>}
          </article>
        );
      })}
    </>
  );
}
