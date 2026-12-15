import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function SuperAdminAdmins() {
  const { showSuccess, showError } = useToast();
  const [accounts, setAccounts] = useState([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("admin");
  const [department, setDepartment] = useState("management");

  const loadAccounts = useCallback(async () => {
    try {
      const { data } = await api.get("/api/super-admin/admins");
      setAccounts(data || []);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to load admin & staff accounts."));
    }
  }, [showError]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  async function handleCreate(e) {
    e.preventDefault();
    try {
      await api.post("/api/super-admin/admins", {
        name,
        email,
        password,
        role,
        department,
      });
      showSuccess(`Created ${role} account for ${name}.`);
      setName("");
      setEmail("");
      setPassword("");
      loadAccounts();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not create account."));
    }
  }

  async function toggleActive(account) {
    try {
      await api.patch(`/api/super-admin/admins/${account._id}`, {
        active: !account.active,
      });
      showSuccess(`${account.name} ${account.active ? "deactivated" : "activated"}.`);
      loadAccounts();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not update account."));
    }
  }

  return (
    <PortalLayout
      panel="super_admin"
      title="Admin & Staff Account Management"
      subtitle="Create, configure, and deactivate Hotel Manager and Staff accounts"
    >
      <form className="glass-card inline-form" onSubmit={handleCreate}>
        <input
          type="text"
          required
          placeholder="Full Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="email"
          required
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password"
          required
          minLength={6}
          placeholder="Password (6+ chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="admin">Admin (Manager)</option>
          <option value="chef">Chef</option>
          <option value="frontdesk">Front Desk</option>
          <option value="housekeeping">Housekeeping</option>
          <option value="maintenance">Maintenance</option>
          <option value="super_admin">Super Admin</option>
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="management">Management</option>
          <option value="frontdesk">Front Desk</option>
          <option value="housekeeping">Housekeeping</option>
          <option value="maintenance">Maintenance</option>
          <option value="electrician">Electrician</option>
          <option value="plumber">Plumber</option>
          <option value="it">IT</option>
          <option value="kitchen">Kitchen</option>
        </select>
        <button type="submit" className="btn-primary-sm">
          + Create Account
        </button>
      </form>

      <div className="glass-card table-wrap" style={{ marginTop: "16px" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Department</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a._id}>
                <td><strong>{a.name}</strong></td>
                <td>{a.email}</td>
                <td><span className="role-chip">{a.role}</span></td>
                <td>{a.department}</td>
                <td>
                  <span className={`pill ${a.active ? "pill-ready" : "pill-maintenance"}`}>
                    {a.active ? "Active" : "Deactivated"}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className={a.active ? "btn-danger-sm" : "btn-primary-sm"}
                    onClick={() => toggleActive(a)}
                  >
                    {a.active ? "Deactivate" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalLayout>
  );
}
