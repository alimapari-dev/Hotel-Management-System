import { createPortal } from "react-dom";
import { AdminOverviewContext } from "./AdminShell.jsx";
import { Component, lazy, memo, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Box, Building2, ChevronDown, ChevronLeft, ChevronRight, Layers, Maximize2, Minimize2,
  DoorOpen, Scan, Ticket, ZoomIn,
} from "lucide-react";
import { useAuth } from "../utils/auth.jsx";
import { groupBuildings, propertyAlerts, propertyLayout } from "../utils/propertyLayout.js";
import { hotelLayout } from "../utils/floorLayout.js";
import {
  computeAreaSqMeters, computePerimeterMeters, formatArea, formatLength,
  getRoomStatusMeta, getWalls, ROOM_STATUS_OPTIONS,
} from "../utils/roomGeometry.js";
import { mapMotion } from "./mapMotion.js";
import { entryPath } from "../utils/entryPath.js";

const RoomVisit = lazy(() => import("./RoomVisit.jsx"));

class VisitBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.failed(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function InteriorView({ room, path, failed }) {
  const [loadedId,setLoadedId] = useState(null);
  const ready = loadedId===room._id;
  return <div className={"interior-layer" + (ready ? " ready" : "")}>
    {!ready && <span role="status">Preparing {room.name}…</span>}
    <VisitBoundary failed={failed}>
      <Suspense fallback={null}>
        <RoomVisit room={room} path={path} ready={()=>setLoadedId(room._id)} failed={failed}/>
      </Suspense>
    </VisitBoundary>
  </div>;
}

function IconButton({ icon: Icon, label, ...props }) {
  return <button type="button" title={label} aria-label={label} {...props}><Icon size={18}/></button>;
}

const MapViewport = memo(function MapViewport({ layout, activeId, select, alerts, plan, floor, onWideChange, controls }) {
  const canvas=useRef(null);
  const tags=useRef(new Map());
  const [fallback,setFallback]=useState(false);
  const previousFloor=useRef(floor);
  const action=useRef(select);
  useLayoutEffect(()=>{ action.current=select; },[select]);
  useLayoutEffect(()=>{
    const controller=mapMotion(canvas.current,tags.current,plan,fallback,()=>setFallback(true),id=>action.current(id),onWideChange);
    controls.current=controller;
    return ()=>{ controller?.dispose(); controls.current=null; };
  },[plan,fallback,onWideChange,controls]);
  useLayoutEffect(()=>{
    const controller=controls.current;
    controller?.update(layout,activeId,alerts);
    if(previousFloor.current!==floor) controller?.reset(true);
    previousFloor.current=floor;
  },[layout,activeId,alerts,fallback,plan,select,floor]);
  return <div className={layout.stacked ? "glass-viewport stacked" : "glass-viewport"}>
    <div className="map-grid" aria-hidden="true"><div/></div>
    <canvas key={plan?"plan":fallback?"canvas":"gpu"} ref={canvas} tabIndex={0}
      aria-label="Hotel map. Drag to rotate. Hold Ctrl or Command and scroll to zoom. Arrow keys move the camera, plus and minus zoom, Home resets the view."
      onContextMenu={e=>e.preventDefault()}/>
    {layout.overview && layout.rooms.map(room=>alerts.get(room._id)?.length > 0 &&
      <div key={room._id} className="property-pulse" data-block={room._id} aria-hidden="true"/>)}
    {layout.rooms.map(room=>{
      const count=alerts.get(room._id)?.length || 0;
      const status=getRoomStatusMeta(room.status);
      return <button key={room._id} className={"map-tag" + (count ? " has-ticket" : "")} data-room={room._id} aria-pressed={room._id===activeId}
        ref={el=>{ if(el) tags.current.set(room._id,el); else tags.current.delete(room._id); }}
        title={room.name+" · "+(room.summaryType ? plural(room.roomCount,"room") : status.label)} onClick={()=>select(room._id)}>
        <i style={{background:count ? "#ff5061" : room.summaryType ? "#69eccb" : status.color}}/>{floor==="all" && <small>F{room.floor}</small>}
        <span>{room.name}</span>{count>0 && <b>{count}</b>}
      </button>;
    })}
  </div>;
});

function MiniPlan({ layout, activeId, select }) {
  const {x,y,width,height} = layout.box;
  return <svg className="mini-plan" viewBox={[x-.3,y-.3,width+.6,height+.6].join(" ")} aria-label="Floor outline">
    {layout.rooms.map(room => <g key={room._id} onClick={() => select(room._id)}>
      <title>{room.name}</title>
      <polygon points={room.points.map(p => p.x+","+p.y).join(" ")} vectorEffect="non-scaling-stroke"
        fill={room._id===activeId ? "#21594b" : "#252b2d"} stroke={room._id===activeId ? "#71ffd0" : "#b5bfc0"}/>
      {room.amenities?.map((a,i) => {
        const [w,d] = a.type==="bed" ? [1.6,2] : a.type==="TV" || a.type==="AC" ? [1,.24] : [.55,.55];
        return <rect key={i} x={a.x-w/2} y={a.y-d/2} width={w} height={d} rx=".06" fill="none" strokeWidth=".75"
          stroke="#dfffeeab" vectorEffect="non-scaling-stroke" transform={`rotate(${a.rotation || 0} ${a.x} ${a.y})`}/>;
      })}
    </g>)}
  </svg>;
}

const plural = (n,word) => n+" "+word+(n===1 ? "" : "s");

function PropertyPanel({ building, list, alerts, inspect, canBuildStructure }) {
  return <aside className="room-panel property-panel">
    <h2>{building ? building.name : "Buildings"}</h2>
    <small>{building ? "Select a floor to view rooms" : "Select a building to view floors"}</small>
    <div>
      {[...list].sort((a,b) => building ? b.floor-a.floor : 0).map(block => {
        const count = alerts.get(block._id)?.length || 0;
        return <button type="button" key={block._id} onClick={()=>inspect(block._id)}>
          {building ? <Layers size={18}/> : <Building2 size={18}/>}
          <span><strong>{block.name}</strong>
            <small>{!building && plural(block.stories,"floor")+" · "}{plural(block.roomCount,"room")}</small>
            {count > 0 && <em>{plural(count,"open ticket")}</em>}
          </span>
          <ChevronRight size={15}/>
        </button>;
      })}
    </div>
    {canBuildStructure && <Link to="/super-admin/hotel-builder?tab=buildings">Manage buildings</Link>}
  </aside>;
}

export default function AdminMap({ dashboard, buildings, rooms, alerts, connected, error, loading, reload, activeId, select,
  changeStatus, updating, report, resolve, resolving, elapsed, reportForm }) {
  const { canUpdateStatus, isAdmin, isStrictAdmin, canBuildStructure } = useAuth();
  const overviewNode = useContext(AdminOverviewContext);
  const [params, setParams] = useSearchParams();
  const linkedRoom = rooms.find(r => r._id === params.get("roomId"));

  const [plan, setPlan] = useState(false);
  const [wide, setWide] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [details, setDetails] = useState(false);
  const [focus, setFocus] = useState(false);
  const [visiting,setVisiting] = useState(false);
  const [visitError,setVisitError] = useState(false);
  const controls=useRef(null);
  const dialog = useRef(null);
  const reporting = Boolean(reportForm);
  useEffect(() => {
    if (reporting) dialog.current?.showModal();
    else dialog.current?.close();
  }, [reporting, error, loading]);
  const groups = useMemo(() => groupBuildings(buildings,rooms),[buildings,rooms]);
  const buildingId = linkedRoom ? linkedRoom.buildingId || "main" : params.get("building");
  const building = groups.find(b => b._id === buildingId);
  const floors = useMemo(() => building?.floors.map(f=>f.floor) || [],[building]);
  const requested = linkedRoom?.floor ?? params.get("floor");
  const floor = requested==="all" && floors.length ? "all" :
    requested != null && floors.includes(Number(requested)) ? Number(requested) : null;
  const overview = floor === null;
  const layout = useMemo(() => overview ? propertyLayout(groups,building)
    : hotelLayout(building.rooms,floors,floor,true,plan,wide),[groups,building,overview,floors,floor,plan,wide]);
  const markers = useMemo(() => propertyAlerts(layout,alerts),[layout,alerts]);
  const list = layout?.rooms || [];
  const room = overview ? null : list.find(r => r._id === (linkedRoom?._id || activeId))
    || list.find(r => markers.get(r._id)?.length) || list.find(r => r.kind !== "corridor") || list[0];
  const tickets = alerts.get(room?._id) || [];
  const closeUp = focus && !plan && !!room;
  const path=useMemo(()=>room && room.kind!=="corridor" ? entryPath(room) : null,[room]);
  const inside=visiting && !plan && !!path;
  const scene = useMemo(() => closeUp ? hotelLayout([room],[room.floor],room.floor,false,false) : layout,
    [closeUp,room,layout]);
  useEffect(() => {
    if (room && room._id !== activeId) select(room._id);
  }, [room,activeId,select]);
  useEffect(() => {
    if (!expanded && !inside) return;
    function escape(e) {
      if (e.key !== "Escape" || dialog.current?.open) return;
      if (inside) setVisiting(false);
      else setExpanded(false);
    }
    window.addEventListener("keydown",escape);
    return () => window.removeEventListener("keydown",escape);
  }, [expanded,inside]);
  useEffect(()=>{
    setVisiting(false);
    setVisitError(false);
    return ()=>controls.current?.cancelFlight();
  },[buildingId,floor,plan]);
  const navigateMap = useCallback((id, level=null) => {
    controls.current?.cancelFlight();
    const next = new URLSearchParams(params);
    next.delete("roomId");
    if (id) next.set("building",id); else next.delete("building");
    if (level != null) next.set("floor",String(level)); else next.delete("floor");
    setParams(next);
    select(null);
    setDetails(false);
    setFocus(false);
    setPlan(false);
  },[params,setParams,select]);
  const inspect = useCallback(id => {
    if (!overview) {
      if (linkedRoom) {
        const next = new URLSearchParams(params);
        next.set("roomId",id);
        setParams(next,{replace:true});
      }
      select(id);
      setDetails(false);
    } else {
      const arrive=()=>building ? navigateMap(building._id,id.slice("floor:".length)) : navigateMap(id);
      if (controls.current) controls.current.fly(id,arrive);
      else arrive();
    }
  },[overview,linkedRoom,params,setParams,building,navigateMap,select]);

  if (loading || error) return <div className="hotel-map map-message" role="status">
    {error || "Loading hotel map…"}
    {error && <button onClick={reload}>Retry</button>}
  </div>;

  const status = getRoomStatusMeta(room?.status);
  const count = overview ? list.reduce((n,b)=>n+b.roomCount,0) : list.filter(r => r.kind !== "corridor").length;
  const total = list.reduce((n,b)=>n+(markers.get(b._id)?.length || 0),0);
  const summary = (
      <div>
        <h1 aria-label={dashboard ? "Hotel overview" : undefined}>{!dashboard && "Live hotel map"}<small className={connected ? "online" : ""}>{connected ? "Live" : "Offline"}</small></h1>
        <p>{plural(count,"room")} · {overview ? plural(list.length,building ? "floor" : "building")
          : floor==="all" ? plural(floors.length,"floor") : "Floor "+floor}
          {total > 0 && <strong className="map-alert-total"> · {plural(total,"open ticket")}</strong>}
          {inside ? <span> · Interior</span> : closeUp ? <span> · Room close-up</span> : !overview && (layout.schematic ? <span title="Rooms are arranged for visibility without changing their coordinates."> · Schematic layout</span>
            : !plan && list.length > 1 && <span title="Rooms are spaced for visibility."> · Spaced view</span>)}</p>
      </div>
  );
  return <section className={`hotel-map ${dashboard ? "" : "map-page"} ${expanded ? "expanded" : ""}`} aria-label="Live hotel map">
    <div className="map-head">
      {dashboard && !expanded && overviewNode ? createPortal(summary, overviewNode) : summary}
      <div className="map-filters property-filters">
        {building && <button type="button" className="property-back" aria-label={overview ? "Back to buildings" : "Back to floors"}
          title={overview ? "Back to buildings" : "Back to floors"} onClick={()=>navigateMap(overview ? null : building._id)}>
          <ChevronLeft size={17}/>
        </button>}
        <label><Building2 size={16}/><select aria-label="Building" value={building?._id || ""} onChange={e=>navigateMap(e.target.value)}>
          <option value="">All buildings</option>
          {groups.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
        </select><ChevronDown size={14}/></label>
        {!!floors.length && <label><Layers size={16}/><select aria-label="Floor" value={floor ?? ""} onChange={e => {
          navigateMap(building._id,e.target.value || null);
        }}>
          <option value="">Floor stack</option>
          {floors.map(f => <option key={f} value={f}>Floor {f}</option>)}<option value="all">All rooms</option>
        </select><ChevronDown size={14}/></label>}
        {!overview && <label>{plan ? <Scan size={16}/> : <Box size={16}/>}<select aria-label="Map view" value={inside ? "inside" : plan ? "plan" : "glass"} onChange={e => {
          setVisiting(e.target.value==="inside");
          setPlan(e.target.value==="plan");
        }}>
          <option value="glass">3D Glass</option><option value="plan">2D Plan</option>
          {inside && <option value="inside">Interior</option>}
        </select><ChevronDown size={14}/></label>}
      </div>
      <IconButton icon={expanded ? Minimize2 : Maximize2} label={expanded ? "Exit expanded view" : "Expand map"} onClick={() => setExpanded(!expanded)}/>
    </div>
    <div className="map-body">
      {layout ? <div className="map-stage">
        <div className="map-exterior" inert={inside}>
          <MapViewport layout={scene} alerts={markers} activeId={room?._id} select={inspect} controls={controls}
            plan={!overview && plan} floor={closeUp ? "detail:"+room._id : floor ?? layout.overview}
            onWideChange={setWide}/>
        </div>
        {inside && <InteriorView room={room} path={path} failed={()=>{
          setVisiting(false); setVisitError(true);
        }}/>}
      </div> : <div className="property-empty">
          <Building2 size={34}/>No floors mapped in this building yet.
          <button onClick={()=>navigateMap(null)}>Back to buildings</button>
        </div>}
      {overview ? <PropertyPanel {...{building,list,inspect,canBuildStructure}} alerts={markers}/> : <aside className="room-panel">
        <div className="room-panel-title">
          <label><select value={room._id} aria-label="Inspect room" onChange={e => inspect(e.target.value)}>
            {list.map(r => <option value={r._id} key={r._id}>{r.name}{floor==="all" && " · F"+r.floor}</option>)}
          </select><ChevronDown size={14}/></label>
          <div>{[-1,1].map(n => <IconButton key={n} label={n<0?"Previous room":"Next room"} icon={n<0?ChevronLeft:ChevronRight}
            onClick={() => inspect(list[(list.indexOf(room)+n+list.length)%list.length]._id)}/>)}</div>
        </div>
        <small>Floor {room.floor} · {room.amenities?.length || 0} {room.amenities?.length===1 ? "amenity" : "amenities"}</small>
        {!plan && <div className="room-views">
          {path && <button type="button" className="room-focus visit-action" aria-pressed={inside}
            onClick={()=>{setVisitError(false); setVisiting(!inside);}}>
            {inside ? <><ChevronLeft size={15}/>Exit room</> : <><DoorOpen size={15}/>Enter room</>}
          </button>}
          {!inside && (list.length>1 || closeUp) && <button type="button" className="room-focus" aria-pressed={closeUp}
            onClick={()=>setFocus(!closeUp)}>
            {closeUp ? <><Layers size={15}/>Floor</> : <><ZoomIn size={15}/>Enlarge</>}
          </button>}
        </div>}
        {inside && <small className="visit-hint">Drag or use arrow keys to look around</small>}
        {visitError && <small role="status">Interior unavailable. The map is still active.</small>}
        {!details && <MiniPlan layout={layout.outline} activeId={room._id} select={inspect}/>}
        <div className="inspect-row">Status <label>
          <i style={{background:status.color}}/><select value={room.status} aria-label="Room status" disabled={updating || !canUpdateStatus || activeId !== room._id}
            onChange={e => changeStatus(e.target.value)}>
            {ROOM_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select><ChevronDown size={12}/></label></div>
        <div className="inspect-row">Floor area <strong>{formatArea(computeAreaSqMeters(room.points),"m")}</strong></div>
        {details && <>
          <div className="inspect-row">Perimeter <strong>{formatLength(computePerimeterMeters(getWalls(room.points,true)),"m")}</strong></div>
          <div className="inspect-row">Wall height <strong>{formatLength(room.wallHeight || 3,"m")}</strong></div>
          {room.amenities?.map((a,i) => <div className="inspect-row" key={i}>{a.type}<strong>{(a.status || "working").replaceAll("_"," ")}</strong></div>)}
          {canBuildStructure && <Link to={"/super-admin/hotel-builder?roomId="+room._id}>Edit room</Link>}
        </>}
        <div className="inspect-row">Open tickets <strong>{tickets.length}</strong></div>
        {tickets.map(t => <div className="map-ticket" key={t._id}>
          {t.redacted ? t.issue : <Link to={"/admin/tickets?ticket="+t._id}>{t.issue} ↗</Link>}
          {!t.redacted && <small>{t.assignedTo?.name || t.assignedToName || "Unassigned"}</small>}
          <small>{t.status.replaceAll("_"," ")} · {elapsed(t)}</small>
          <small>{[t.category,t.severity,t.assignedTeam,t.escalated && "Escalated"].filter(Boolean).join(" · ")}</small>
          {isAdmin && !isStrictAdmin && !t.stay && <button disabled={!!resolving} onClick={() => resolve(t._id)}>Resolve</button>}
        </div>)}
        <div className="room-buttons">
          <button onClick={() => setDetails(!details)}>{details ? "Overview" : "Details"}</button>
          {!isStrictAdmin && <button onClick={() => report(room._id)}><Ticket size={15}/>Raise ticket</button>}
        </div>
      </aside>}
    </div>
    <dialog ref={dialog} aria-label="Raise room ticket" onClose={() => report(null)}>
      {reportForm}
    </dialog>
  </section>;
}
