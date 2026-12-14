import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ticketLabels } from "../components/guest/serviceAdapter.js";
import { servesTicketTeam, ticketAction } from "../utils/ticketWorkflow.js";
import { elapsedFor, formatDuration, slaText } from "../utils/operationsTime.js";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";
import "./operations.css";

const teams = ["frontdesk", "housekeeping", "maintenance", "it", "electrician", "plumber"];
const priorities = ["low", "medium", "high", "critical"];
const assigneeId = (ticket) => ticket.assignedTo?._id || ticket.assignedTo || "";
const nameOf = (ticket) => ticket.location?.name || ticket.room?.name || "Room";
const floorOf = (ticket) => ticket.location?.floor ?? ticket.room?.floor;
const referenceOf = (ticket) => ticket.ticketCode || ticket._id.slice(-6);

function Assignment({ ticket, staff, busy, change }) {
  const present = assigneeId(ticket);
  const eligible = staff.filter((person) => person._id === present ||
    (person.active !== false && (person.availability || "available") === "available" && servesTicketTeam(person, ticket.assignedTeam)));
  return <select aria-label={"Assign " + referenceOf(ticket)} disabled={busy} value={present}
    onChange={(event) => change({ assignedTo: event.target.value || null })}>
    <option value="">Unassigned</option>
    {present && !eligible.some((person) => person._id === present) && (
      <option value={present}>{ticket.assignedToName || "Current assignee"}</option>
    )}
    {eligible.map((person) => <option key={person._id} value={person._id}>
      {person.name} · {person.availability || "available"} · {person.activeAssignments} active
    </option>)}
  </select>;
}

function TicketInspector({ ticket, close, busy, isAdmin, staff, now, patch, move }) {
  const dialog = useRef(null);
  const [notes, setNotes] = useState(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const current = dialog.current;
    current.showModal();
    return () => current.close();
  }, []);

  const savedNotes = { internalNotes: ticket.internalNotes || "", resolutionNotes: ticket.resolutionNotes || "" };
  const currentNotes = notes?.fields || savedNotes;
  const editNotes = (key, value) => setNotes((previous) => ({
    version: previous?.version ?? ticket.__v,
    fields: { ...(previous?.fields || savedNotes), [key]: value },
  }));

  return <dialog ref={dialog} className="glass-card ops-ticket-dialog" aria-labelledby="ticket-inspector-title"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="card-header-row">
      <div><small className="ticket-code">{referenceOf(ticket)}</small><h2 id="ticket-inspector-title">{ticket.issue}</h2></div>
      <button type="button" className="btn-ghost-sm" onClick={close}>Close</button>
    </div>
    <dl className="ops-ticket-details">
      <div><dt>Location</dt><dd>{nameOf(ticket)}{floorOf(ticket) != null && " · Floor " + floorOf(ticket)}</dd></div>
      {ticket.location?.details && <div><dt>Location details</dt><dd>{ticket.location.details}</dd></div>}
      {ticket.amenity && <div><dt>Amenity</dt><dd>{ticket.amenity}</dd></div>}
      <div><dt>Reported</dt><dd>{new Date(ticket.createdAt).toLocaleString()}</dd></div>
      <div><dt>Priority</dt><dd>{ticket.priority || ticket.severity}</dd></div>
      <div><dt>Status</dt><dd>{ticketLabels[ticket.status]}</dd></div>
      <div><dt>Responsible team</dt><dd>{ticket.assignedTeam}</dd></div>
      <div><dt>Assigned staff</dt><dd>{ticket.assignedTo?.name || ticket.assignedToName || "Unassigned"}</dd></div>
      <div><dt>{ticket.status === "resolved" ? "Resolution duration" : "Elapsed"}</dt><dd>{formatDuration(elapsedFor(ticket, now))}</dd></div>
      <div><dt>SLA target</dt><dd>{ticket.slaTargetMinutes} min · {slaText(ticket, now)}</dd></div>
    </dl>
    {ticket.note && <p className="ticket-note">{ticket.note}</p>}
    {ticket.imageUrl && /^data:image\/(webp|jpeg|png);base64,/.test(ticket.imageUrl) && (
      <p><a href={ticket.imageUrl} download="ticket-photo">Download attachment</a></p>
    )}
    {ticket.guestResolution && <p>Guest-visible resolution · {ticket.guestResolution}</p>}
    {isAdmin && <>
      <div className="modal-form-grid">
        {ticket.status !== "resolved" && <label>
          Responsible team
          <select value={ticket.assignedTeam} disabled={busy} onChange={(event) => patch(ticket, {
            assignedTeam: event.target.value, ...(assigneeId(ticket) && { assignedTo: null }),
          }, "Team updated.")}>
            {teams.map((team) => <option key={team} value={team}>{team}</option>)}
          </select>
        </label>}
        {ticket.status !== "resolved" && ticket.status !== "open" && <label>Assigned staff
          <Assignment ticket={ticket} staff={staff} busy={busy}
            change={(payload) => patch(ticket, payload, "Staff assignment updated.")} />
        </label>}
        <label>Internal notes
          <textarea maxLength={5000} rows={3} value={currentNotes.internalNotes}
            onChange={(event) => editNotes("internalNotes", event.target.value)} />
        </label>
        <label>Private resolution notes
          <textarea maxLength={5000} rows={3} value={currentNotes.resolutionNotes}
            onChange={(event) => editNotes("resolutionNotes", event.target.value)} />
        </label>
      </div>
      <div className="row-actions">
        <button type="button" className="btn-primary-sm" disabled={busy || !notes} onClick={async () => {
          if (await patch(ticket, { ...notes.fields, version: notes.version }, "Notes saved.")) setNotes(null);
        }}>Save notes</button>
        {notes && notes.version !== ticket.__v && <button type="button" className="btn-ghost-sm"
          onClick={() => setNotes(null)}>Discard edits and reload notes</button>}
      </div>
      {notes && notes.version !== ticket.__v && <p role="status">This ticket changed while you were editing. Copy any unsaved text before reloading the notes.</p>}
      {ticket.status === "resolved" && <form className="modal-form-grid" onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim()) move(ticket, "open", { reason: reason.trim() });
      }}>
        <label>Reason to reopen <textarea required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <button className="btn-primary-sm" disabled={busy}>Reopen ticket</button>
      </form>}
    </>}
    <section className="history-section">
      <h3>Ticket history</h3>
      {ticket.history?.length ? <ol className="clean-list">{ticket.history.map((event, index) => (
        <li className="clean-list-item" key={event.timestamp + index}>
          <div><strong>{event.action && event.action !== "progress" ? event.action.replaceAll("_", " ") : ticketLabels[event.status] || event.status}</strong>
            {event.actorName && <span> · {event.actorName}</span>}
            {event.note && <small className="block-muted">{event.note}</small>}
            {event.durationMs != null && <small className="block-muted">Resolution duration · {formatDuration(event.durationMs)}</small>}
          </div>
          <time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleString()}</time>
        </li>
      ))}</ol> : <p className="page-subtitle">This older ticket has no recorded history.</p>}
    </section>
  </dialog>;
}

export default function AdminTickets({ portal = "admin" }) {
  const { isAdmin, user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState([]);
  const [staff, setStaff] = useState([]);
  const [viewMode, setViewMode] = useState("table");
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const pending = useRef(null);
  const reloadTimer = useRef(null);

  const loadData = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const { data } = await api.get("/api/issues", { signal: controller.signal });
      if (controller.signal.aborted) return;
      setTickets(data);
      setError("");
      if (isAdmin) {
        const response = await api.get("/api/admin/staff", { signal: controller.signal });
        if (!controller.signal.aborted) setStaff(response.data);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        if ([401, 403].includes(err.response?.status)) {
          setTickets([]);
          setStaff([]);
        }
        setError(getApiErrorMessage(err, "Could not load ticket management."));
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [isAdmin]);

  const refresh = useCallback(() => {
    if (reloadTimer.current) return;
    reloadTimer.current = setTimeout(() => {
      reloadTimer.current = null;
      loadData();
    }, 150);
  }, [loadData]);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(reloadTimer.current);
      reloadTimer.current = null;
      pending.current?.abort();
    };
  }, [loadData]);

  const { isReconnecting } = useRoomSocket({
    onIssueCreated: refresh, onIssueUpdated: refresh, onIssueQueueChanged: refresh,
    onReconnect: refresh, onSessionReady: refresh, onStaffChanged: refresh,
  });

  function setFilter(field, value) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(field, value);
      else next.delete(field);
      return next;
    }, { replace: true });
  }

  const selected = tickets.find((ticket) => ticket._id === params.get("ticket"));
  const categories = useMemo(() => [...new Set(tickets.map((ticket) => ticket.category))].sort(), [tickets]);
  const floors = useMemo(() => [...new Set(tickets.map(floorOf).filter((floor) => floor != null))].sort((a, b) => a - b), [tickets]);
  const filtered = tickets.filter((ticket) => {
    const location = params.get("location");
    if (location && !nameOf(ticket).toLowerCase().includes(location.toLowerCase())) return false;
    if (params.has("floor") && String(floorOf(ticket)) !== params.get("floor")) return false;
    if (params.has("category") && ticket.category !== params.get("category")) return false;
    if (params.has("team") && ticket.assignedTeam !== params.get("team")) return false;
    if (params.has("status") && ticket.status !== params.get("status")) return false;
    if (params.has("priority") && (ticket.priority || ticket.severity) !== params.get("priority")) return false;
    if (params.has("unassigned") && assigneeId(ticket)) return false;
    if ((params.has("active") || params.has("overdue")) && ticket.status === "resolved") return false;
    return !params.has("overdue") || now >= Date.parse(ticket.slaDueAt);
  });

  async function mutate(ticket, suffix, body, message) {
    setBusy(ticket._id);
    try {
      const { data } = await api.patch("/api/issues/" + ticket._id + suffix, { version: ticket.__v, ...body });
      setTickets((previous) => previous.map((item) => item._id !== ticket._id || item.__v > data.__v ? item : data));
      showSuccess(message);
      return true;
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update the ticket."));
      refresh();
      return false;
    } finally {
      setBusy("");
    }
  }
  const patch = (ticket, payload, message) => mutate(ticket, "", payload, message);
  const move = (ticket, status, extra = {}) => mutate(ticket, "/status", { expectedStatus: ticket.status, status, ...extra },
    status === "open" ? "Ticket reopened." : "Ticket progress updated.");

  return <PortalLayout panel={portal} title="Ticket Management"
    subtitle="Review service requests, assign staff, and monitor SLA deadlines"
    reconnecting={isReconnecting} actions={<div className="segmented-toggle">
      <button type="button" aria-pressed={viewMode === "table"} onClick={() => setViewMode("table")}>Table</button>
      <button type="button" aria-pressed={viewMode === "kanban"} onClick={() => setViewMode("kanban")}>Board</button>
    </div>}>
    <div className="filter-bar glass-card">
      <input aria-label="Filter by location" placeholder="Room or public facility" value={params.get("location") || ""}
        onChange={(event) => setFilter("location", event.target.value)} />
      {[
        ["floor", "All floors", floors], ["category", "All categories", categories],
        ["priority", "All priorities", priorities], ["team", "All teams", teams], ["status", "All statuses", Object.keys(ticketLabels)],
      ].map(([field, label, options]) => <select key={field} aria-label={label} value={params.get(field) || ""}
        onChange={(event) => setFilter(field, event.target.value)}>
        <option value="">{label}</option>
        {options.map((option) => <option key={option} value={option}>{field === "floor" ? "Floor " + option : field === "status" ? ticketLabels[option] : option}</option>)}
      </select>)}
      <label><input type="checkbox" checked={params.has("active")} onChange={(event) => setFilter("active", event.target.checked ? "true" : "")} /> Unresolved</label>
      <label><input type="checkbox" checked={params.has("overdue")} onChange={(event) => setFilter("overdue", event.target.checked ? "true" : "")} /> Overdue</label>
      <label><input type="checkbox" checked={params.has("unassigned")} onChange={(event) => setFilter("unassigned", event.target.checked ? "true" : "")} /> Unassigned</label>
      <button type="button" className="btn-ghost-sm" onClick={() => setParams({}, { replace: true })}>Clear filters</button>
    </div>
    {loading && <p role="status">Loading tickets…</p>}
    {error && <div role="alert" className="editor-error-banner">{error} <button type="button" onClick={loadData}>Retry</button></div>}
    {!loading && !error && !filtered.length && <p className="empty-state">No tickets match these filters.</p>}
    {filtered.length > 0 && (viewMode === "table" ? (
      <div className="glass-card table-wrap"><table className="data-table">
        <thead><tr><th>Ticket</th><th>Location</th><th>Issue</th><th>Priority</th><th>Team and staff</th><th>Status</th><th>Elapsed and SLA</th><th>Actions</th></tr></thead>
        <tbody>{filtered.map((ticket) => {
          const action = ticketAction(ticket, user, isAdmin);
          const priority = ticket.priority || ticket.severity;
          return <tr key={ticket._id}>
            <td><strong>{referenceOf(ticket)}</strong><small className="block-muted">{new Date(ticket.createdAt).toLocaleString()}</small></td>
            <td>{nameOf(ticket)}<small className="block-muted">{floorOf(ticket) != null && "Floor " + floorOf(ticket)}</small></td>
            <td>{ticket.issue}<small className="block-muted">{ticket.category}</small></td>
            <td>{isAdmin && ticket.status !== "resolved" ? <select aria-label={"Priority for " + referenceOf(ticket)} disabled={Boolean(busy)} value={priority}
              onChange={(event) => patch(ticket, { priority: event.target.value }, "Priority updated.")}>
              {priorities.map((value) => <option value={value} key={value}>{value}</option>)}
            </select> : <span className={"pill pill-" + priority}>{priority}</span>}</td>
            <td><small className="block-muted">{ticket.assignedTeam}</small>
              {isAdmin && !["open", "resolved"].includes(ticket.status) ?
                <Assignment ticket={ticket} staff={staff} busy={Boolean(busy)} change={(payload) => patch(ticket, payload, "Staff assignment updated.")} /> :
                ticket.assignedTo?.name || ticket.assignedToName || "Unassigned"}
            </td>
            <td><span className={"pill pill-" + ticket.status}>{ticketLabels[ticket.status]}</span></td>
            <td>{formatDuration(elapsedFor(ticket, now))}<small className={ticket.status !== "resolved" && now >= Date.parse(ticket.slaDueAt) ? "block-muted ops-overdue" : "block-muted"}>
              {slaText(ticket, now)}
            </small></td>
            <td><div className="row-actions">
              <button type="button" className="btn-ghost-sm" onClick={() => setFilter("ticket", ticket._id)}>Inspect</button>
              {action && (action[0] === "resolved" && (ticket.stay || ticket.isGuestReport) ?
                <Link to="/admin/staff" className="btn-ghost-sm">Team tasks</Link> :
                <button type="button" className="btn-primary-sm" disabled={Boolean(busy)} onClick={() => move(ticket, action[0])}>{action[1]}</button>)}
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
    ) : <div className="kanban-board">{Object.entries(ticketLabels).map(([status, label]) => {
      const column = filtered.filter((ticket) => ticket.status === status);
      return <section key={status} className="kanban-col glass-card">
        <div className="kanban-col-head"><h3>{label}</h3><span className="count-badge">{column.length}</span></div>
        <div className="kanban-cards">{column.map((ticket) => <button type="button" key={ticket._id} className="kanban-card"
          onClick={() => setFilter("ticket", ticket._id)}>
          <small className="block-muted">{referenceOf(ticket)} · {nameOf(ticket)}</small>
          <strong>{ticket.issue}</strong><small className="block-muted">{slaText(ticket, now)}</small>
        </button>)}</div>
      </section>;
    })}</div>)}
    {selected && <TicketInspector key={selected._id} ticket={selected} isAdmin={isAdmin} staff={staff} now={now}
      busy={Boolean(busy)} patch={patch} move={move} close={() => setFilter("ticket", "")} />}
    {!selected && params.has("ticket") && !loading && !error && <p role="status">This ticket is unavailable in your queue.</p>}
  </PortalLayout>;
}
