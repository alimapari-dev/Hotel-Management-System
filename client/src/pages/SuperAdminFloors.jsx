import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminFloors() {
  const { showSuccess, showError } = useToast();
  const [floors, setFloors] = useState([]);
  const [floorNumber, setFloorNumber] = useState("");
  const [label, setLabel] = useState("");

  const loadFloors = useCallback(async () => {
    try {
      const { data } = await api.get("/api/super-admin/floors");
      setFloors(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load floors."));
    }
  }, [showError]);

  useEffect(() => {
    loadFloors();
  }, [loadFloors]);

  async function handleSaveFloor(e) {
    e.preventDefault();
    try {
      await api.post("/api/super-admin/floors", {
        floorNumber: Number(floorNumber),
        label: label.trim() || `Floor ${floorNumber}`,
        published: true,
      });
      showSuccess("Floor configuration saved.");
      setFloorNumber("");
      setLabel("");
      loadFloors();
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to save floor."));
    }
  }

  async function handleDeleteFloor(num) {
    if (!window.confirm(`Remove Floor ${num}? Only empty floors can be removed.`)) {
      return;
    }
    try {
      await api.delete(`/api/super-admin/floors/${num}`);
      showSuccess(`Floor ${num} removed.`);
      loadFloors();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not delete floor."));
    }
  }

  return (
    <PortalLayout
      panel="super_admin"
      title="Floor Management"
      subtitle="Configure hotel floors, publish status, and layout structure"
      actions={
        <Link to="/super-admin/hotel-builder" className="btn-primary-sm">
          Edit in Hotel Builder
        </Link>
      }
    >
      <form className="glass-card inline-form" onSubmit={handleSaveFloor}>
        <input
          type="number"
          required
          placeholder="Floor #"
          value={floorNumber}
          onChange={(e) => setFloorNumber(e.target.value)}
        />
        <input
          type="text"
          placeholder="Floor Label (e.g. Executive Floor)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button type="submit" className="btn-primary-sm">
          Add / Update Floor
        </button>
      </form>

      <div className="kpi-grid" style={{ marginTop: "16px" }}>
        {floors.map((fl) => (
          <div key={fl.floorNumber} className="glass-card floor-card">
            <div className="card-header-row">
              <strong>{fl.label}</strong>
              <span className="role-chip">F{fl.floorNumber}</span>
            </div>
            <p className="muted-text">
              Rooms: <strong>{fl.roomCount}</strong> · Corridors:{" "}
              <strong>{fl.corridorCount}</strong>
            </p>
            <div className="row-actions">
              <Link
                to={`/super-admin/hotel-builder?floor=${fl.floorNumber}`}
                className="btn-ghost-sm"
              >
                Open Builder
              </Link>
              <button
                type="button"
                className="btn-danger-sm"
                onClick={() => handleDeleteFloor(fl.floorNumber)}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </PortalLayout>
  );
}
