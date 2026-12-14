import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { HotelImage, MapDiagram, PlaceDetails } from "../components/guest/MapView.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

const endpoint = "/api/super-admin/guest-map";
const empty = (floor) => ({ label: "Floor " + floor, geometry: [], places: [], aspectRatio: 1.6 });
const accepts = "image/jpeg,image/png,image/webp";

export default function SuperAdminGuestMap() {
  const [maps, setMaps] = useState([]);
  const [floor, setFloor] = useState("");
  const [draft, setDraft] = useState(null);
  const [version, setVersion] = useState(null);
  const [published, setPublished] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    const { data } = await api.get(endpoint);
    setMaps(data);
    return data;
  }, []);
  useEffect(() => {
    reload().catch((err) => setError(getApiErrorMessage(err, "Could not load map drafts.")));
  }, [reload]);

  function open(number, list = maps) {
    const map = list.find((item) => String(item.floor) === String(number));
    setFloor(String(number));
    setDraft(map?.draft || empty(number));
    setVersion(map?.__v ?? null);
    setPublished(Boolean(map?.publishedAt));
    setDirty(false);
    setSelected(-1);
    setPreview(false);
  }

  function update(fields) {
    setDraft((previous) => ({ ...previous, ...fields }));
    setDirty(true);
  }

  function changePlace(fields, index = selected) {
    setDraft((previous) => ({
      ...previous, places: previous.places.map((item, i) => i === index ? { ...item, ...fields } : item),
    }));
    setDirty(true);
  }

  async function action(work, success = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      setMessage(success);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not complete the map change."));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const { data } = await api.put(endpoint + "/" + floor, { ...draft, version });
    setVersion(data.__v);
    setDraft(data.draft);
    setDirty(false);
    setMaps((previous) => [...previous.filter((item) => item.floor !== data.floor), data].sort((a, b) => a.floor - b.floor));
  }

  async function publication(next) {
    const { data } = await api.patch(endpoint + "/" + floor + "/publish", { published: next, version });
    setVersion(data.__v);
    setPublished(Boolean(data.publishedAt));
    setMaps((items) => items.map((item) => item.floor === data.floor ? data : item));
  }

  async function upload(event, kind, apply) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    await action(async () => {
      const body = new FormData();
      body.append("image", file);
      const { data } = await api.post(endpoint + "/media/" + kind, body);
      apply(data);
    }, "Image uploaded. Save the draft to keep this change.");
  }

  function moveGallery(index, offset) {
    const gallery = [...place.gallery];
    [gallery[index], gallery[index + offset]] = [gallery[index + offset], gallery[index]];
    changePlace({ gallery });
  }

  const place = draft?.places[selected];
  return (
    <PortalLayout panel="super_admin" title="Guest hotel map" subtitle="Manage the structural maps and public facilities shown in Explore Hotel">
      <section className="glass-card hotel-map-editor-fields">
        <form className="row-actions" onSubmit={(event) => {
          event.preventDefault();
          open(event.currentTarget.elements.floor.value);
        }}>
          <label>Floor number <input name="floor" type="number" min="-999" max="999" step="1" required disabled={busy || dirty} /></label>
          <button className="btn-primary-sm" disabled={busy || dirty}>Open floor</button>
          <button className="btn-ghost-sm" type="button" disabled={busy} onClick={() => action(async () => {
            const list = await reload();
            if (floor !== "") open(floor, list);
          }, "Reloaded saved maps.")}>{dirty ? "Discard edits and reload" : "Reload saved maps"}</button>
        </form>
        <div className="row-actions">
          {maps.map((item) => (
            <button type="button" className="btn-ghost-sm" key={item.floor} disabled={busy || dirty}
              onClick={() => open(item.floor)}>{item.draft.label} · {item.publishedAt ? "Published" : "Draft"}</button>
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {draft && <>
          <div className="row-actions">
            <strong>{published ? "Published floor" : "Unpublished floor"}</strong>
            {dirty && <span>Unsaved edits</span>}
            <button className="btn-primary-sm" type="button" disabled={busy || !dirty && version !== null}
              onClick={() => action(save, "Draft saved.")}>Save draft</button>
            <button className="btn-primary-sm" type="button" disabled={busy || dirty || version === null}
              onClick={() => action(() => publication(true), "Floor published.")}>Publish saved draft</button>
            {published && <button className="btn-ghost-sm" type="button" disabled={busy || dirty}
              onClick={() => action(() => publication(false), "Floor unpublished.")}>Unpublish</button>}
            {!published && version !== null && <button className="btn-danger-sm" type="button" disabled={busy || dirty}
              onClick={() => {
                if (!window.confirm("Remove this saved floor and all its facility entries?")) return;
                action(async () => {
                  await api.delete(endpoint + "/" + floor, { data: { version } });
                  setMaps((previous) => previous.filter((item) => item.floor !== Number(floor)));
                  setDraft(null);
                  setFloor("");
                }, "Floor removed.");
              }}>Remove floor</button>}
            <button className="btn-ghost-sm" type="button" aria-pressed={preview}
              onClick={() => setPreview(!preview)}>{preview ? "Back to editing" : "Preview draft"}</button>
          </div>
          <fieldset disabled={busy || preview} hidden={preview} className="hotel-map-editor-fields">
            <legend>Floor structure</legend>
            <label>Floor label <input value={draft.label} maxLength={120} onChange={(event) => update({ label: event.target.value })} /></label>
            <label>Upload or replace structural image
              <input type="file" accept={accepts} onChange={(event) => upload(event, "diagram", (data) =>
                update({ diagram: data.id, aspectRatio: data.aspectRatio, geometry: [] }))} />
            </label>
            <div className="row-actions">
              <button className="btn-ghost-sm" type="button" onClick={() => action(async () => {
                const { data } = await api.get(endpoint + "/" + floor + "/builder");
                update({ ...data, diagram: null });
              }, "Builder geometry imported. Review facility positions before publishing.")}>Import published Hotel Builder geometry</button>
              {(draft.diagram || draft.geometry.length > 0) && <button className="btn-ghost-sm" type="button"
                onClick={() => update({ diagram: null, geometry: [], aspectRatio: 1.6 })}>Remove structural map</button>}
            </div>
          </fieldset>
          {!preview && place && <p>Click the map or set the horizontal and vertical percentages to position the selected facility.</p>}
          <MapDiagram map={draft} owner selected={selected} select={setSelected} position={
            !preview && !busy && place ? changePlace : undefined
          } />
          <div className="row-actions">
            {draft.places.map((item, index) => <button key={item._id || index} type="button" className="btn-ghost-sm"
              aria-pressed={selected === index} onClick={() => setSelected(index)}>{item.name || "Unnamed facility"}</button>)}
            {!preview && <button className="btn-primary-sm" type="button" disabled={busy || draft.places.length >= 100}
              onClick={() => {
                setSelected(draft.places.length);
                update({ places: [...draft.places, { name: "", x: 0.5, y: 0.5, gallery: [] }] });
              }}>Add facility</button>}
          </div>
          {preview && place && <PlaceDetails place={place} owner />}
          {!preview && place && <fieldset className="hotel-map-editor-fields" disabled={busy}>
            <legend>Selected facility</legend>
            <label>Place name <input value={place.name} maxLength={120} onChange={(event) => changePlace({ name: event.target.value })} /></label>
            <label>Description <textarea value={place.description || ""} maxLength={2000} onChange={(event) => changePlace({ description: event.target.value })} /></label>
            <label>Location <input value={place.location || ""} maxLength={200} onChange={(event) => changePlace({ location: event.target.value })} /></label>
            <label>Opening hours <input value={place.hours || ""} maxLength={200} onChange={(event) => changePlace({ hours: event.target.value })} /></label>
            <div className="row-actions">
              {[["x", "Horizontal position"], ["y", "Vertical position"]].map(([axis, label]) => <label key={axis}>{label}
                <input type="number" min="0" max="100" step="0.1" value={Number((place[axis] * 100).toFixed(1))}
                  onChange={(event) => {
                    if (event.target.value === "") return;
                    changePlace({ [axis]: Math.max(0, Math.min(100, Number(event.target.value))) / 100 });
                  }} />
              </label>)}
            </div>
            <h3>Gallery</h3>
            <label>Add gallery photo
              <input type="file" accept={accepts} disabled={place.gallery.length >= 12}
                onChange={(event) => upload(event, "gallery", (item) => changePlace({ gallery: [...place.gallery, item.id] }))} />
            </label>
            <div className="hotel-map-editor-media">
              {place.gallery.map((id, index) => <section key={id}>
                <HotelImage id={id} owner alt={"Gallery photo " + (index + 1)} />
                <label>Replace photo {index + 1}
                  <input type="file" accept={accepts} onChange={(event) => upload(event, "gallery", (item) => changePlace({
                    gallery: place.gallery.map((saved, i) => i === index ? item.id : saved),
                  }))} />
                </label>
                <div className="row-actions">
                  <button type="button" className="btn-ghost-sm" disabled={!index} onClick={() => moveGallery(index, -1)}>Move earlier</button>
                  <button type="button" className="btn-ghost-sm" disabled={index === place.gallery.length - 1}
                    onClick={() => moveGallery(index, 1)}>Move later</button>
                  <button type="button" className="btn-danger-sm" onClick={() => changePlace({
                    gallery: place.gallery.filter((item) => item !== id),
                  })}>Remove photo</button>
                </div>
              </section>)}
            </div>
            <label>{place.panorama ? "Replace" : "Upload"} 2:1 equirectangular panorama
              <input type="file" accept={accepts} onChange={(event) => upload(event, "panorama", (item) => changePlace({ panorama: item.id }))} />
            </label>
            <div className="row-actions">
              {place.panorama && <button type="button" className="btn-ghost-sm" onClick={() => changePlace({ panorama: null })}>Remove panorama</button>}
              <button type="button" className="btn-danger-sm" onClick={() => {
                update({ places: draft.places.filter((_, index) => selected !== index) });
                setSelected(-1);
              }}>Remove facility</button>
            </div>
          </fieldset>}
        </>}
      </section>
    </PortalLayout>
  );
}
