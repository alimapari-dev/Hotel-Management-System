import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound } from "lucide-react";
import { useAuth } from "../../../utils/auth.jsx";
import { getApiErrorMessage } from "../../../utils/api.js";
export default function DoorLogin({ number }) {
  const { guestLogin, isAuthenticated, logout, homeRoute } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("credentials");
  const navigate = useNavigate();

  async function enter(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      if (fields.accessCode) fields.accessCode = fields.accessCode.trim().toUpperCase();
      await guestLogin(fields);
      navigate("/guest/room", { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not verify your stay code."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ga mh-checkin">
      <section className="ga-card">
        <span className="ga-icon">
          <KeyRound />
        </span>
        {isAuthenticated ? (
          <>
            <h1>You are signed in as staff</h1>
            <p>Sign out to enter a guest stay code.</p>
            <div className="ga-row">
              <button className="ga-btn" onClick={logout}>
                Sign out
              </button>
              <Link className="ga-ghost" to={homeRoute}>
                Back to work
              </Link>
            </div>
          </>
        ) : (
          <form onSubmit={enter}>
            <h1>Open your door</h1>
            <div className="ga-seg" role="group" aria-label="Sign-in method">
              <button
                type="button"
                aria-pressed={mode === "credentials"}
                onClick={() => {
                  setMode("credentials");
                  setError("");
                }}
              >
                Login ID
              </button>
              <button
                type="button"
                aria-pressed={mode === "code"}
                onClick={() => {
                  setMode("code");
                  setError("");
                }}
              >
                Stay code
              </button>
            </div>
            {mode === "credentials" ? (
              <>
                <label htmlFor="ga-id">Login ID</label>
                <input id="ga-id" name="loginId" required autoComplete="username" maxLength={100} />
                <label htmlFor="ga-pass">Password</label>
                <input
                  id="ga-pass"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
                <label htmlFor="ga-room">Room number</label>
                <input id="ga-room" name="roomNumber" defaultValue={number} required maxLength={100} />
              </>
            ) : (
              <>
                <label htmlFor="ga-code">Stay code</label>
                <input
                  id="ga-code"
                  className="ga-code"
                  name="accessCode"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  minLength={6}
                  maxLength={6}
                />
              </>
            )}
            {error && (
              <p className="ga-error" role="alert">
                {error}
              </p>
            )}
            <button disabled={busy} className="ga-btn ga-wide">
              {busy ? "Checking..." : "Unlock room"} <ArrowRight />
            </button>
            <small>Need help signing in? Ask the front desk.</small>
          </form>
        )}
      </section>
    </div>
  );
}
