import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "../components/ToastProvider.jsx";
import { getApiErrorMessage } from "../utils/api.js";
import { DEMO_ACCOUNTS, getHomeRouteForRole, useAuth } from "../utils/auth.jsx";

export default function Login() {
  const navigate = useNavigate();
  const { user, isAuthenticated, login, guestLogin, logout, homeRoute } = useAuth();
  const { showSuccess, showError } = useToast();

  const [mode, setMode] = useState("staff");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user?.role && homeRoute !== "/login") {
      // Allow user to switch accounts if they explicitly navigated to /login, or click Continue.
    }
  }, [isAuthenticated, user, homeRoute]);

  async function submitCredentials(targetEmail, targetPassword) {
    try {
      setSubmitting(true);
      const signedInUser = await login(targetEmail, targetPassword);
      showSuccess(`Signed in as ${signedInUser.name} (${signedInUser.role}).`);
      navigate(getHomeRouteForRole(signedInUser.role), { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Login failed."));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitGuestCode(codeToUse) {
    try {
      setSubmitting(true);
      const guestUser = await guestLogin(codeToUse);
      showSuccess(`Welcome to ${guestUser.roomName}, ${guestUser.name}.`);
      navigate("/guest/dashboard", { replace: true });
    } catch (err) {
      showError(getApiErrorMessage(err, "Invalid or expired stay access code."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleStaffSubmit(event) {
    event.preventDefault();
    submitCredentials(email, password);
  }

  function handleGuestSubmit(event) {
    event.preventDefault();
    submitGuestCode(accessCode);
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div>
            <span className="portal-kicker">Grand Horizon 3D HMS</span>
            <h1>Portal Sign In</h1>
          </div>
          <Link to="/" className="editor-link">
            System Status
          </Link>
        </div>

        {isAuthenticated && (
          <div className="login-current">
            <span>
              Active: <strong>{user.name}</strong> ({user.role})
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="status-nav-link"
                onClick={() => navigate(homeRoute)}
              >
                Open Portal
              </button>
              <button
                type="button"
                className="editor-btn editor-btn-danger"
                onClick={logout}
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        <div className="login-tabs" role="tablist">
          <button
            type="button"
            className={`login-tab ${mode === "staff" ? "is-active" : ""}`}
            onClick={() => setMode("staff")}
          >
            Owner / Admin / Staff
          </button>
          <button
            type="button"
            className={`login-tab ${mode === "guest" ? "is-active" : ""}`}
            onClick={() => setMode("guest")}
          >
            Guest Stay Code
          </button>
        </div>

        {mode === "staff" ? (
          <>
            <form className="login-form" onSubmit={handleStaffSubmit}>
              <label className="login-field">
                <span>Email</span>
                <input
                  type="email"
                  required
                  placeholder="owner@hotel3d.local"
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

            <div className="login-demo">
              <p>Quick Demo Accounts (password: password123)</p>
              <div className="login-demo-grid">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.role}
                    type="button"
                    className="editor-btn"
                    disabled={submitting}
                    onClick={() => submitCredentials(acct.email, acct.password)}
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <form className="login-form" onSubmit={handleGuestSubmit}>
            <label className="login-field">
              <span>6-Character Stay Access Code</span>
              <input
                type="text"
                required
                maxLength={10}
                placeholder="e.g. 201VIP"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
              />
            </label>

            <button
              type="submit"
              className="status-nav-link login-submit"
              disabled={submitting}
            >
              {submitting ? "Checking code…" : "Enter Guest Portal"}
            </button>

            <div className="login-demo">
              <p>Demo Checked-In Guest (Room 201)</p>
              <button
                type="button"
                className="editor-btn"
                disabled={submitting}
                onClick={() => submitGuestCode("201VIP")}
              >
                Use Demo Code 201VIP
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
