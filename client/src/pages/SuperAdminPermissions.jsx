import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminPermissions() {
  const { showSuccess, showError } = useToast();
  const [roles, setRoles] = useState([]);
  const [allPerms, setAllPerms] = useState([]);

  const loadPermissions = useCallback(async () => {
    try {
      const { data } = await api.get("/api/super-admin/permissions");
      setRoles(data.roles || []);
      setAllPerms(data.allPermissions || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load role permissions."));
    }
  }, [showError]);

  useEffect(() => {
    loadPermissions();
  }, [loadPermissions]);

  async function togglePermission(roleDoc, perm) {
    if (roleDoc.locked) return;
    const exists = roleDoc.permissions.includes(perm);
    const nextPerms = exists
      ? roleDoc.permissions.filter((p) => p !== perm)
      : [...roleDoc.permissions, perm];

    try {
      const { data } = await api.put(`/api/super-admin/permissions/${roleDoc.role}`, {
        permissions: nextPerms,
      });
      setRoles((prev) => prev.map((r) => (r.role === roleDoc.role ? data : r)));
      showSuccess(`Updated ${roleDoc.role} permissions.`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update permissions."));
    }
  }

  return (
    <PortalLayout
      panel="super_admin"
      title="Roles & Permissions"
      subtitle="Configure operational role capabilities within system security constraints"
    >
      <div className="card-stack">
        {roles.map((r) => (
          <section key={r.role} className="glass-card">
            <div className="card-header-row">
              <div>
                <h3>{r.label}</h3>
                <small className="muted-text">Role key: {r.role}</small>
              </div>
              {r.locked && <span className="role-chip">Security Locked</span>}
            </div>
            <div className="perm-grid">
              {allPerms
                .filter((p) => r.role === "super_admin" || !p.startsWith("owner."))
                .map((perm) => {
                  const checked = r.permissions.includes(perm);
                  return (
                    <label key={perm} className="perm-check">
                      <input
                        type="checkbox"
                        disabled={r.locked}
                        checked={checked}
                        onChange={() => togglePermission(r, perm)}
                      />
                      <span>{perm}</span>
                    </label>
                  );
                })}
            </div>
          </section>
        ))}
      </div>
    </PortalLayout>
  );
}
