import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Building2, ChevronRight, Plus } from "lucide-react";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { groupBuildings } from "../utils/propertyLayout.js";

const endpoint = "/api/rooms/buildings";

export default function BuildingManager() {
  const [params, setParams] = useSearchParams();
  const [groups, setGroups] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(true);
  const { showSuccess, showError } = useToast();
  const current = groups.find(b => b._id === params.get("building")) || groups[0];

  function choose(id) {
    setParams({ tab: "buildings", building: id });
    setDestination("");
    setSelected(new Set());
  }

  async function load() {
    const [buildings, rooms] = await Promise.all([api.get(endpoint), api.get("/api/rooms?includeArchived=true")]);
    setGroups(groupBuildings(buildings.data, rooms.data));
  }
  useEffect(() => {
    load().catch(err => showError(getApiErrorMessage(err, "Could not load buildings."))).finally(() => setBusy(false));
  }, [showError]);
  async function save(action, message, target) {
    setBusy(true);
    try {
      const { data } = await action();
      await load();
      choose(target || data._id);
      showSuccess(message);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update buildings."));
    } finally {
      setBusy(false);
    }
  }
  function toggle(rooms, checked) {
    const next = new Set(selected);
    for (const room of rooms) checked ? next.add(room._id) : next.delete(room._id);
    setSelected(next);
  }

  if (!current) return <div role="status">{busy ? "Loading buildings…" : "Could not load buildings."}</div>;
  const url = endpoint + "/" + current._id;
  return <div className="building-manager">
    <section className="panel-card">
      <h2>Buildings</h2>
      {groups.map(group => <button key={group._id} className="building-choice" disabled={busy}
        aria-pressed={current === group} onClick={() => choose(group._id)}>
        <Building2 size={19}/><span>{group.name}<small>{group.floors.length} floors · {group.rooms.length} spaces</small></span>
        <ChevronRight size={16}/>
      </button>)}
      <form onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const name = form.elements.namedItem("name").value;
        save(() => api.post(endpoint, { name }), "Building added.", null).then(() => form.reset());
      }}>
        <label className="form-field">New building<input name="name" required maxLength={64} placeholder="e.g. Garden wing"/></label>
        <button className="btn-primary-sm" disabled={busy}><Plus size={15}/> Add</button>
      </form>
    </section>
    <section className="panel-card">
      <form key={current._id + current.name} onSubmit={e => {
        e.preventDefault();
        const name = e.currentTarget.elements.namedItem("name").value;
        save(() => api.patch(url, { name }), "Building renamed.");
      }}>
        <label className="form-field">Building name<input name="name" defaultValue={current.name} maxLength={64} required/></label>
        <button className="btn-ghost-sm" disabled={busy}>Rename</button>
      </form>
      <div className="building-actions">
        <Link className="btn-primary-sm" to={"?building=" + current._id}>Edit floor layout</Link>
        <Link className="btn-ghost-sm" to={"?tab=room&building=" + current._id}>Add room</Link>
        {current._id !== "main" && !current.rooms.length &&
          <button disabled={busy} className="btn-ghost-sm" onClick={() => {
            if (window.confirm("Remove empty building " + current.name + "?"))
              save(() => api.delete(url), "Building removed.", "main");
          }}>Remove empty building</button>}
      </div>
      {!current.rooms.length ? <p>Add a room here or move spaces from another building. Floors appear automatically.</p> : <>
        <h3>Floors & rooms</h3>
        <p>{groups.length === 1 ? "Add a building to move floors or individual rooms into it."
          : "Select entire floors or individual spaces. Moving them keeps their floor numbers, geometry and tickets."}</p>
        {groups.length > 1 && <form onSubmit={e => {
          e.preventDefault();
          save(() => api.patch(endpoint + "/" + destination + "/rooms", {
            roomIds: [...selected], sourceId: current._id,
          }), "Selection moved.", destination);
        }}>
          <label className="form-field">Move to<select value={destination} required onChange={e => setDestination(e.target.value)}>
            <option value="">Choose building</option>
            {groups.filter(b => b !== current).map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select></label>
          <button className="btn-primary-sm" disabled={busy || !destination || !selected.size}>Move ({selected.size})</button>
        </form>}
        {current.floors.map(f => <div key={f._id} className="building-floor">
          <label>{groups.length > 1 && <input type="checkbox" disabled={busy}
            checked={f.rooms.every(r => selected.has(r._id))}
            ref={el => { if (el) el.indeterminate = !el.checked && f.rooms.some(r => selected.has(r._id)); }}
            onChange={e => toggle(f.rooms,e.target.checked)}/>}<strong>{f.name}</strong></label>
          <div>{f.rooms.map(r => <label key={r._id}>
            {groups.length > 1 && <input type="checkbox" disabled={busy} checked={selected.has(r._id)} onChange={e => toggle([r],e.target.checked)}/>}
            {r.name}{r.archived && " (archived)"}
          </label>)}</div>
        </div>)}
      </>}
    </section>
  </div>;
}
