import { useEffect, useState } from "react";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useToast } from "./ToastProvider.jsx";

export default function BuildingSelect({ value, onChange, disabled }) {
  const [options, setOptions] = useState([]);
  const { showError } = useToast();
  useEffect(() => {
    api.get("/api/rooms/buildings").then(({ data }) => setOptions(data))
      .catch(err => showError(getApiErrorMessage(err, "Could not load buildings.")));
  }, [showError]);
  return <label className="editor-floor-field">
    <span>Building</span>
    <select className="editor-btn" style={{maxWidth: 180}} value={value} disabled={disabled || !options.length}
      onChange={event => onChange(event.target.value)}>
      {!options.some(b => b._id === value) && <option value={value} disabled>{options.length ? "Select building" : "Loading…"}</option>}
      {options.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
    </select>
  </label>;
}
