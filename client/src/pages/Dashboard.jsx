import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import { useRoomSocket } from "../utils/useRoomSocket.js";
import { ROOM_STATUS_OPTIONS } from "../utils/roomGeometry.js";
import { elapsedFor, formatDuration, slaText } from "../utils/operationsTime.js";
import { ticketLabels } from "../components/guest/serviceAdapter.js";
import "./operations.css";

const ticketRoute = "/admin/tickets";
const staffRoute = "/admin/staff";
const diningRoute = "/admin/dining";
const roomRoute = "/admin/rooms";
const diningStatuses = ["pending", "suggested", "confirmed", "preparing", "ready", "served", "declined"];
const activityLink = (item, admin) => item.ticketId ? ticketRoute + "?ticket=" + item.ticketId :
  item.orderId && admin ? diningRoute + "?order=" + item.orderId : item.roomId ? roomRoute : null;

function Counts({ rows, parameter }) {
  if (!rows.length) return <p className="page-subtitle">No unresolved tickets.</p>;
  return <ul className="ops-counts">{rows.map(({ label, count }) => (
    <li key={label}><Link to={ticketRoute + "?" + new URLSearchParams({ [parameter]: label, active: "true" })}>{label}</Link><strong>{count}</strong></li>
  ))}</ul>;
}

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [clockOffset, setClockOffset] = useState(0);
  const [toggle, setToggle] = useState(false);
  const pending = useRef(null);
  const refreshTimer = useRef(null);

  const load = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const { data: summary } = await api.get("/api/dashboard/summary", { signal: controller.signal });
      if (controller.signal.aborted) return;
      setData(summary);
      setClockOffset(Date.parse(summary.serverNow) - Date.now());
      setError("");
    } catch (err) {
      if (!controller.signal.aborted) {
        if ([401, 403].includes(err.response?.status)) setData(null);
        setError(getApiErrorMessage(err, "Could not load the operations dashboard."));
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  const queueRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      load();
    }, 200);
  }, [load]);

  useEffect(() => {
    load();
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const refresh = setInterval(() => { if (!document.hidden) queueRefresh(); }, 30000);
    window.addEventListener("online", queueRefresh);
    return () => {
      pending.current?.abort();
      clearInterval(clock);
      clearInterval(refresh);
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
      window.removeEventListener("online", queueRefresh);
    };
  }, [load, queueRefresh]);

  const { isConnected, isReconnecting } = useRoomSocket({
    onActivityNew: queueRefresh,
    onStatusChanged: queueRefresh,
    onStayChanged: queueRefresh,
    onStaffChanged: queueRefresh,
    onReconnect: queueRefresh,
    onSessionReady: queueRefresh,
  });

  async function changeSimulation() {
    setToggle(true);
    try {
      await api.post("/api/dashboard/simulation/" + (data.simulationRunning ? "stop" : "start"));
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not change simulation mode."));
    } finally {
      setToggle(false);
    }
  }

  const hotelNowMs = now + clockOffset;
  const metrics = data && [
    ["Unresolved tickets", data.totalOpenIssues, ticketRoute + "?active=true"],
    ["SLA overdue", data.overdueTickets, ticketRoute + "?active=true&overdue=true"],
    ["Unassigned", data.unassignedTickets, ticketRoute + "?active=true&unassigned=true"],
    ["Available staff", data.availableStaff + " / " + data.totalStaff, staffRoute],
    ["Occupied rooms", data.occupiedRooms + " / " + data.totalRooms, roomRoute],
    ["Pending kitchen orders", data.pendingFoodOrders, isAdmin ? diningRoute : "#kitchen-summary"],
  ];

  return <PortalLayout panel="admin" title="Operations Dashboard" reconnecting={isReconnecting}
    actions={isAdmin && data?.simulationEnabled && (
      <button type="button" className="btn-ghost-sm" onClick={changeSimulation} disabled={toggle}>
        {data.simulationRunning ? "Stop demo simulation" : "Start demo simulation"}
      </button>
    )}>
    <div className="ops-dashboard">
      <nav className="row-actions ops-shortcuts" aria-label="Operations shortcuts">
        <Link to={ticketRoute} className="btn-ghost-sm">Tickets</Link>
        <Link to={staffRoute} className="btn-ghost-sm">Staff and tasks</Link>
        <Link to={roomRoute} className="btn-ghost-sm">Rooms</Link>
        <Link to="/admin/map" className="btn-ghost-sm">Live map</Link>
        {isAdmin && <Link to={diningRoute} className="btn-ghost-sm">Dining</Link>}
      </nav>
      {loading && <p role="status">Loading operations data…</p>}
      {data && !isConnected && <p role="status" className="ops-notice">Live connection unavailable. Showing the last successful refresh.</p>}
      {error && <div role="alert" className="editor-error-banner">{error} <button type="button" onClick={load}>Retry</button></div>}
      {data && <>
        <section className="kpi-grid" aria-label="Operations totals">
          {metrics.map(([label, value, to]) => to.startsWith("#") ? (
            <a key={label} className="kpi-card glass-card" href={to}><span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong></a>
          ) : (
            <Link key={label} className="kpi-card glass-card" to={to}><span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong></Link>
          ))}
        </section>

        <section className="panel-card">
          <div className="card-header-row"><h2>Unresolved ticket queue</h2><Link to={ticketRoute + "?active=true"}>All unresolved tickets</Link></div>
          {data.ticketQueue.length ? <div className="table-wrap" tabIndex={0} aria-label="Unresolved ticket queue"><table className="data-table">
            <thead><tr><th>Ticket and request</th><th>Location</th><th>Priority and status</th><th>Team and assignee</th><th>Elapsed</th><th>SLA</th></tr></thead>
            <tbody>{data.ticketQueue.map((ticket) => <tr key={ticket.id}>
              <td><Link to={ticketRoute + "?ticket=" + ticket.id}>{ticket.reference || ticket.id.slice(-6)}</Link><small className="block-muted">{ticket.title}</small></td>
              <td>{ticket.location.name}<small className="block-muted">{ticket.location.floor == null ? "" : "Floor " + ticket.location.floor}</small></td>
              <td><span className={"pill pill-" + ticket.priority}>{ticket.priority}</span><small className="block-muted">{ticketLabels[ticket.status]}</small></td>
              <td>{ticket.team}<small className="block-muted">{ticket.assignee || "Unassigned"}</small></td>
              <td>{formatDuration(elapsedFor(ticket, hotelNowMs))}</td>
              <td className={hotelNowMs >= Date.parse(ticket.slaDueAt) ? "ops-overdue" : ""}>
                {slaText(ticket, hotelNowMs)}<small className="block-muted">{ticket.slaTargetMinutes} min target</small>
              </td>
            </tr>)}</tbody>
          </table></div> : <p className="page-subtitle">No unresolved tickets.</p>}
        </section>

        <div className="ops-breakdowns">
          <section className="panel-card"><h2>Priority</h2>
            <Counts parameter="priority" rows={Object.entries(data.openIssuesBySeverity).map(([label, count]) => ({ label, count }))} /></section>
          <section className="panel-card"><h2>Category</h2><Counts parameter="category" rows={data.openIssuesByCategory} /></section>
          <section className="panel-card"><h2>Responsible team</h2><Counts parameter="team" rows={data.openIssuesByTeam} /></section>
          <section className="panel-card"><h2>Location</h2>
            {data.openIssuesByLocation.length ? <ul className="ops-counts">{data.openIssuesByLocation.map((location) => (
              <li key={location.key}><Link to={ticketRoute + "?" + new URLSearchParams({
                location: location.name, ...(location.floor == null ? {} : { floor: location.floor }), active: "true",
              })}>{location.name}{location.floor == null ? "" : " · F" + location.floor}</Link><strong>{location.count}</strong></li>
            ))}</ul> : <p className="page-subtitle">No unresolved tickets.</p>}
          </section>
        </div>

        <div className="ops-breakdowns ops-breakdowns-wide">
          <section className="panel-card">
            <div className="card-header-row"><h2>Staff workload</h2><Link to={staffRoute}>Team tasks</Link></div>
            {data.staffWorkload.length ? <div className="table-wrap"><table className="data-table">
              <thead><tr><th>Staff</th><th>Availability</th><th>Active</th><th>Overdue</th></tr></thead>
              <tbody>{data.staffWorkload.map((person) => <tr key={person.id}>
                <td>{person.name}<small className="block-muted">{person.team}</small></td>
                <td>{person.availability.replaceAll("_", " ")}</td><td>{person.active}</td><td>{person.overdue}</td>
              </tr>)}</tbody>
            </table></div> : <p className="page-subtitle">No active staff accounts.</p>}
          </section>
          <section className="panel-card" id="kitchen-summary">
            <div className="card-header-row"><h2>Kitchen · {data.hotelDate}</h2>{isAdmin && <Link to={diningRoute}>Kitchen queue</Link>}</div>
            <ul className="ops-counts">{diningStatuses.map((status) => (
              <li key={status}><span>{status}</span><strong>{data.kitchen.statuses.find((item) => item.label === status)?.count || 0}</strong></li>
            ))}</ul>
            <p>{data.kitchen.delayed} active {data.kitchen.delayed === 1 ? "order" : "orders"} past the service time</p>
            {data.kitchen.orders.length > 0 && <ul className="ops-counts">{data.kitchen.orders.map((order) => (
              <li key={order.id}>
                <Link to={diningRoute + "?order=" + order.id + "&date=" + data.hotelDate}>{order.reference} · {order.roomName} · {order.dish}</Link>
                <span>{order.status}</span>
              </li>
            ))}</ul>}
            {!data.kitchen.statuses.length && <p className="page-subtitle">No kitchen orders for this hotel date.</p>}
          </section>
        </div>

        <div className="ops-breakdowns ops-breakdowns-wide">
          <section className="panel-card"><div className="card-header-row"><h2>Room status</h2><Link to={roomRoute}>Manage rooms</Link></div>
            <ul className="ops-counts">{ROOM_STATUS_OPTIONS.map((option) => (
              <li key={option.value}><span>{option.label}</span><strong>{data.roomCountsByStatus[option.value] || 0}</strong></li>
            ))}</ul>
            <p>{data.roomsRequiringAttention} rooms need attention</p>
            <p>{data.resolvedCount} tickets resolved{data.averageResolutionMinutes != null && " · " + data.averageResolutionMinutes + " min average"}</p>
          </section>
          <section className="panel-card"><h2>Recent activity</h2>
            {data.activities.length ? <ul className="activity-feed">{data.activities.map((item) => {
              const href = activityLink(item, isAdmin);
              return <li key={item.id} className="activity-item">{href ? <Link to={href}>{item.message}</Link> : <span>{item.message}</span>}
                <time dateTime={item.createdAt} className="activity-time">{new Date(item.createdAt).toLocaleString()}</time>
              </li>;
            })}</ul> : <p className="page-subtitle">No operations activity has been recorded.</p>}
          </section>
        </div>
      </>}
    </div>
  </PortalLayout>;
}
