import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import { useToast } from "../ToastProvider.jsx";
import { ticketLabels, submissionFor } from "./serviceAdapter.js";

export const topics = {
  "WiFi router": "Wi-Fi", bed: "Cleaning", AC: "AC", TV: "TV",
  socket: "Power", wardrobe: "Wardrobe", "washroom unit": "Water",
};

export function IssueForm({ home, initial, post, offline }) {
  const { room, catalog } = home;
  const facility = initial.facility;
  const entry = catalog.find((item) => item._id === initial.entry);
  const suggestedTitle = entry?.issue ||
    initial.category || topics[initial.amenity] || "";
  const [note, setNote] = useState("");
  const [title, setTitle] = useState(suggestedTitle);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [review, setReview] = useState(null);
  const attempt = useRef(null);
  const navigate = useNavigate();
  const { showSuccess } = useToast();

  async function prepare(event) {
    event.preventDefault();
    if (!title.trim() || (!note.trim() && !entry)) {
      setError("Enter a title and description for your request.");
      return;
    }
    setError("");
    try {
      const imageUrl = file ? await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read the photo."));
        reader.readAsDataURL(file);
      }) : "";
      setReview(submissionFor(attempt, {
        title: title.trim(), description: note.trim() || title.trim(), imageUrl,
        ...(facility ? { facilityId: facility.id, facilityFloor: facility.floor } :
          initial.amenity ? { amenity: initial.amenity } : {}),
        ...(entry && !entry.allowsCustomTitle && title.trim() === suggestedTitle ? { catalogEntryId: entry._id } : {}),
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  async function send() {
    setError("");
    setSending(true);
    try {
      const result = await post("/api/guest/requests", review, "home");
      if (!result) return;
      showSuccess("Request submitted · " + (result.data.ticketCode || result.data._id));
      navigate("/guest/tickets", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div className="lr-eyebrow">{facility?.name || room.name} · Floor {facility?.floor ?? room.floor}</div>
      <h2>{review ? "Review your request" : "Request service"}</h2>
      <form onSubmit={prepare} hidden={Boolean(review)}>
        <label>
          Title <input required maxLength={120} placeholder="e.g. Wi-Fi isn’t working"
            value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          {entry ? "Note (optional)" : "Description"} <textarea required={!entry} rows={4} maxLength={2000} placeholder="Tell us what happened or what you need."
            value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <label>
          Attach a photo (optional, up to 2 MB)
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
            const next = event.target.files[0];
            if (next && (next.size > 2097152 || !["image/jpeg", "image/png", "image/webp"].includes(next.type))) {
              setError("Choose a JPEG, PNG, or WebP photo up to 2 MB.");
              event.target.value = "";
              setFile(null);
            } else {
              setFile(next);
              setError("");
            }
          }} />
        </label>
        <button className="lr-primary">Review request</button>
      </form>
      {review && (
        <section className="lr-record">
          <h3>{review.title}</h3>
          {review.description !== review.title && <p>{review.description}</p>}
          {room.status === "do_not_disturb" && !facility && <p role="status">Do not disturb is on. Contact reception to arrange access before a room visit.</p>}
          {review.imageUrl && <img className="lr-photo" src={review.imageUrl} alt="Attachment preview" />}
          <div className="lr-row">
            <button type="button" className="lr-link" disabled={sending} onClick={() => { setReview(null); setError(""); }}>
              Edit
            </button>
            <button type="button" className="lr-primary" disabled={sending || offline} onClick={send}>
              {sending ? "Sending…" : offline ? "Offline" : "Submit request"}
            </button>
          </div>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
    </>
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
        const reopenIndex = t.history.findLastIndex((event) => event.status === "open");
        const cycle = t.history.slice(Math.max(0, reopenIndex));
        if (reopenIndex > 0) times.open = cycle[0].timestamp;
        const dispatch = cycle.findLastIndex((event) => ["accepted", "assigned"].includes(event.status));
        for (const [index, event] of cycle.entries()) {
          if (index < dispatch && ["on_the_way", "in_progress"].includes(event.status)) continue;
          if (event.status === "assigned" && !t.assignedAt && t.status === "accepted") continue;
          times[event.status] ||= event.timestamp;
        }
        const total =
          t.resolutionDurationMs ??
          (t.resolvedAt ? Date.parse(t.resolvedAt) : now) - Date.parse(t.startedAt || t.createdAt);
        return (
          <article className="lr-record" key={t._id}>
            <small>
              {t.ticketCode || t._id.slice(-6)} · {t.location?.name || home.room.name} · {t.category} {t.amenity && "· " + t.amenity}
            </small>
            <div className="lr-between">
              <h2>{t.issue}</h2>
              <span className="lr-badge">
                {ticketLabels[t.status]} · {duration(total)}
              </span>
            </div>
            {t.note && <p>{t.note}</p>}
            {t.assignedToName && <p>Assigned staff · {t.assignedToName}</p>}
            <ol>
              {Object.entries(ticketLabels)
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
            <Link className="lr-link" to="/guest/report-issue"
              state={{category:"Follow-up on "+(t.ticketCode || t._id.slice(-6)),amenity:t.amenity,
                facility:t.location?.kind==="facility"?{id:t.location.facilityId,name:t.location.name,floor:t.location.floor}:undefined}}>
              {t.status==="resolved"?"Report an unresolved problem":"Request an update"}
            </Link>
          </article>
        );
      })}
    </>
  );
}
