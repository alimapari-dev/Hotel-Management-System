import { useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminSettings() {
  const { showSuccess, showError } = useToast();
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const { data } = await api.get("/api/super-admin/settings");
        setSettings(data);
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to load settings."));
      }
    }
    load();
  }, [showError]);

  async function handleSave(e) {
    e.preventDefault();
    try {
      setSaving(true);
      const { data } = await api.put("/api/super-admin/settings", settings);
      setSettings(data);
      showSuccess("Global hotel settings saved.");
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to save settings."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      panel="super_admin"
      title="System Settings"
      subtitle="Global hotel name, SLA escalation policy, and dining configuration"
    >
      {settings ? (
        <form className="glass-card guest-form-card" onSubmit={handleSave}>
          <label className="login-field">
            <span>Hotel Name</span>
            <input
              type="text"
              value={settings.hotelName || ""}
              onChange={(e) => setSettings((s) => ({ ...s, hotelName: e.target.value }))}
            />
          </label>

          <label className="login-field">
            <span>Hotel timezone offset from UTC (minutes)</span>
            <input type="number" required min={-720} max={840} step={1}
              value={settings.timezoneOffsetMinutes ?? 330}
              onChange={(e) => setSettings((prev) => ({ ...prev, timezoneOffsetMinutes: e.target.valueAsNumber }))} />
          </label>

          <label className="login-field">
            <span>Default Ticket SLA (Minutes)</span>
            <input
              type="number"
              min={5}
              value={settings.defaultSlaMinutes ?? 30}
              onChange={(e) =>
                setSettings((s) => ({ ...s, defaultSlaMinutes: Number(e.target.value) }))
              }
            />
          </label>

          <label className="perm-check">
            <input
              type="checkbox"
              checked={Boolean(settings.escalationEnabled)}
              onChange={(e) =>
                setSettings((s) => ({ ...s, escalationEnabled: e.target.checked }))
              }
            />
            <span>Enable Automatic 30s SLA Escalation Engine</span>
          </label>

          <label className="perm-check">
            <input
              type="checkbox"
              checked={Boolean(settings.allowGuestCustomDining)}
              onChange={(e) =>
                setSettings((s) => ({ ...s, allowGuestCustomDining: e.target.checked }))
              }
            />
            <span>Allow Guest Custom Dietary Meal Requests</span>
          </label>

          <button type="submit" className="btn-primary-sm" disabled={saving}>
            {saving ? "Saving…" : "Save Global Settings"}
          </button>
        </form>
      ) : (
        <div className="skeleton-card">Loading settings…</div>
      )}
    </PortalLayout>
  );
}
