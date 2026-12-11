import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "../components/ToastProvider.jsx";
import { getApiErrorMessage } from "../utils/api.js";
import { DEMO_ACCOUNTS, useAuth } from "../utils/auth.jsx";

export default function Login() {
  const navigate = useNavigate();
  const { user, isAuthenticated, login, logout } = useAuth();
  const { showSuccess, showError } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitCredentials(targetEmail, targetPassword) {
    try {
      setSubmitting(true);
      const signedInUser = await login(targetEmail, targetPassword);
      showSuccess(`Signed in as ${signedInUser.name} (${signedInUser.role}).`);
      if (signedInUser.role === "chef") {
        navigate("/kitchen");
      } else if (signedInUser.role === "frontdesk") {
        navigate("/frontdesk");
      } else if (
        signedInUser.role === "housekeeping" ||
        signedInUser.role === "maintenance"
      ) {
        navigate("/tasks");
      } else {
        navigate("/rooms");
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Login failed."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    submitCredentials(email, password);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <h1>Sign In</h1>
          <Link to="/" className="editor-link">
            Status
          </Link>
        </div>

        {isAuthenticated && (
          <div className="login-current">
            <span>
              Signed in as <strong>{user.name}</strong> ({user.role})
            </span>
            <button
              type="button"
              className="editor-btn editor-btn-danger"
              onClick={logout}
            >
              Sign out
            </button>
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-field">
            <span>Email</span>
            <input
              type="email"
              required
              placeholder="admin@hotel3d.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="login-field">
            <span>Password</span>
            <input
              type="password"
              required
              placeholder="password123"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <button
            type="submit"
            className="status-nav-link login-submit"
            disabled={submitting}
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <div className="demo-accounts">
          <div className="demo-title">Quick sign-in by role (password: password123)</div>
          <div className="demo-grid">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.role}
                type="button"
                className="demo-role-btn"
                disabled={submitting}
                onClick={() => {
                  setEmail(account.email);
                  setPassword(account.password);
                  submitCredentials(account.email, account.password);
                }}
              >
                <span className="demo-role-name">{account.role}</span>
                <span className="demo-role-email">{account.email}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="login-footer-links">
          <Link to="/rooms">Saved Rooms</Link>
          <Link to="/room-editor">2D Editor</Link>
          <Link to="/room-3d">3D View</Link>
        </div>
      </div>
    </div>
  );
}
