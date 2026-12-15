import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthBar, NavLinks } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";

const SEVERITY_OPTIONS = ["low", "medium", "high", "critical"];
const TEAM_OPTIONS = [
  "electrician",
  "housekeeping",
  "it",
  "plumber",
  "maintenance",
  "frontdesk",
];

const EMPTY_FORM = {
  category: "",
  issue: "",
  severity: "medium",
  responsibleTeam: "maintenance",
  timeLimitMinutes: "30",
  allowsCustomTitle: false,
};

export default function IssueCatalogAdmin() {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadCatalog = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const { data } = await api.get("/api/catalog");
      setEntries(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load issue catalog."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  function startEdit(entry) {
    setEditingId(entry._id);
    setForm({
      category: entry.category,
      issue: entry.issue,
      severity: entry.severity,
      responsibleTeam: entry.responsibleTeam,
      timeLimitMinutes: String(entry.timeLimitMinutes),
      allowsCustomTitle: Boolean(entry.allowsCustomTitle),
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!isAdmin) {
      showError("Only admin can modify the catalog.");
      return;
    }

    const payload = {
      category: form.category.trim(),
      issue: form.issue.trim(),
      severity: form.severity,
      responsibleTeam: form.responsibleTeam,
      timeLimitMinutes: Number(form.timeLimitMinutes),
      allowsCustomTitle: form.allowsCustomTitle,
    };

    try {
      setSaving(true);
      if (editingId) {
        const { data } = await api.put(`/api/catalog/${editingId}`, payload);
        setEntries((prev) =>
          prev.map((item) => (item._id === editingId ? data : item)),
        );
        showSuccess(`Updated "${data.issue}".`);
      } else {
        const { data } = await api.post("/api/catalog", payload);
        setEntries((prev) => [...prev, data]);
        showSuccess(`Added "${data.issue}".`);
      }
      resetForm();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not save catalog item."));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(entry) {
    if (!isAdmin) {
      showError("Only admin can modify the catalog.");
      return;
    }

    try {
      const { data } = await api.put(`/api/catalog/${entry._id}`, {
        active: !entry.active,
      });
      setEntries((prev) =>
        prev.map((item) => (item._id === entry._id ? data : item)),
      );
      showSuccess(
        `${data.issue} ${data.active ? "activated" : "deactivated"}.`,
      );
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update status."));
    }
  }

  return (
    <div className="page-shell">
      <div className="page-container">
        <header className="page-header">
          <div>
            <h1>Issue Catalog</h1>
            <p className="page-subtitle">
              Manage categories, severities, teams, and SLA time limits.
            </p>
          </div>
          <div className="header-actions">
            <NavLinks dark />
            <AuthBar />
          </div>
        </header>

        {!isAdmin && (
          <div className="editor-error-banner" role="alert">
            Admin sign-in is required to add or edit catalog items.{" "}
            <Link to="/login">Sign in</Link>
          </div>
        )}

        {error && (
          <div className="editor-error-banner" role="alert">
            {error}
          </div>
        )}

        <form className="panel-card form-grid" onSubmit={handleSubmit}>
          <h2>{editingId ? "Edit issue" : "New issue"}</h2>
          <div className="form-fields-row">
            <label className="form-field">
              <span>Category</span>
              <input
                type="text"
                required
                placeholder="e.g. Power"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </label>

            <label className="form-field">
              <span>Issue</span>
              <input
                type="text"
                required
                placeholder="e.g. no electricity"
                value={form.issue}
                onChange={(e) => setForm({ ...form, issue: e.target.value })}
              />
            </label>

            <label className="form-field">
              <span>Severity</span>
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value })}
              >
                {SEVERITY_OPTIONS.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Team</span>
              <select
                value={form.responsibleTeam}
                onChange={(e) =>
                  setForm({ ...form, responsibleTeam: e.target.value })
                }
              >
                {TEAM_OPTIONS.map((team) => (
                  <option key={team} value={team}>
                    {team}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Limit (min)</span>
              <input
                type="number"
                min="1"
                required
                value={form.timeLimitMinutes}
                onChange={(e) =>
                  setForm({ ...form, timeLimitMinutes: e.target.value })
                }
              />
            </label>
          </div>

          <label className="perm-check">
            <input type="checkbox" checked={form.allowsCustomTitle} onChange={(event) =>
              setForm({ ...form, allowsCustomTitle: event.target.checked })} /> Guests enter a custom title and description
          </label>
          <div className="form-actions">
            <button
              type="submit"
              className="status-nav-link"
              disabled={!isAdmin || saving}
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Add issue"}
            </button>
            {editingId && (
              <button type="button" className="editor-btn" onClick={resetForm}>
                Cancel
              </button>
            )}
          </div>
        </form>

        {loading ? (
          <p className="rooms-empty">Loading catalog…</p>
        ) : (
          <div className="panel-card table-wrap catalog-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Issue</th>
                  <th>Severity</th>
                  <th>Team</th>
                  <th>Limit</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry._id}
                    className={!entry.active ? "is-inactive-row" : ""}
                  >
                    <td data-label="Category">{entry.category}</td>
                    <td data-label="Issue">{entry.issue}</td>
                    <td data-label="Severity">
                      <span className={`sev-pill sev-${entry.severity}`}>
                        {entry.severity}
                      </span>
                    </td>
                    <td data-label="Team">{entry.responsibleTeam}</td>
                    <td data-label="Limit">{entry.timeLimitMinutes} min</td>
                    <td data-label="Status">{entry.active ? "Active" : "Inactive"}</td>
                    <td data-label="Actions">
                      <div className="table-actions">
                        <button
                          type="button"
                          className="editor-btn"
                          disabled={!isAdmin}
                          onClick={() => startEdit(entry)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="editor-btn"
                          disabled={!isAdmin}
                          onClick={() => handleToggleActive(entry)}
                        >
                          {entry.active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
