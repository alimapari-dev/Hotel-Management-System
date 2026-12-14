import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";

export default function GuestReportIssue() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [room, setRoom] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [note, setNote] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [roomRes, catRes] = await Promise.all([
          api.get("/api/guest/my-room"),
          api.get("/api/catalog"),
        ]);
        setRoom(roomRes.data.room);
        const activeCat = (catRes.data || []).filter((c) => c.active);
        setCatalog(activeCat);
        if (activeCat.length > 0) {
          setSelectedCategory(activeCat[0].category);
          setSelectedId(activeCat[0]._id);
        }
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to load issue categories."));
      }
    }
    load();
  }, [showError]);

  const categories = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.category))),
    [catalog],
  );

  const filteredIssues = useMemo(
    () => catalog.filter((c) => c.category === selectedCategory),
    [catalog, selectedCategory],
  );

  function handleCategoryPick(cat) {
    setSelectedCategory(cat);
    const first = catalog.find((c) => c.category === cat);
    setSelectedId(first ? first._id : "");
  }

  function handleImageSelect(event) {
    const file = event.target.files?.[0];
    if (!file) {
      setImageUrl("");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showError("Please choose an image smaller than 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!room?._id || !selectedId) {
      showError("Please select an issue first.");
      return;
    }
    try {
      setSubmitting(true);
      await api.post("/api/issues", {
        roomId: room._id,
        catalogEntryId: selectedId,
        note,
        imageUrl,
      });
      showSuccess("Request submitted! Our team has been notified.");
      navigate("/guest/tickets");
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not submit issue."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalLayout
      panel="guest"
      title="Report an Issue"
      subtitle={room ? `Submitting for ${room.name} (Floor ${room.floor})` : "Select a category below"}
    >
      <form className="glass-card guest-form-card" onSubmit={handleSubmit}>
        <div className="form-section">
          <label className="form-label">1. Select Category</label>
          <div className="chip-grid">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`choice-chip ${selectedCategory === cat ? "is-selected" : ""}`}
                onClick={() => handleCategoryPick(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="form-section">
          <label className="form-label">2. What needs attention?</label>
          <div className="chip-grid">
            {filteredIssues.map((item) => (
              <button
                key={item._id}
                type="button"
                className={`choice-chip ${selectedId === item._id ? "is-selected" : ""}`}
                onClick={() => setSelectedId(item._id)}
              >
                {item.issue}
              </button>
            ))}
          </div>
        </div>

        <div className="form-section">
          <label className="form-label" htmlFor="guest-issue-note">
            3. Additional details (optional)
          </label>
          <textarea
            id="guest-issue-note"
            rows={3}
            placeholder="Describe the issue or preferred time to visit your room..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="form-section">
          <label className="form-label" htmlFor="guest-issue-img">
            4. Attach a photo (optional)
          </label>
          <input
            id="guest-issue-img"
            type="file"
            accept="image/*"
            onChange={handleImageSelect}
          />
          {imageUrl && (
            <img
              src={imageUrl}
              alt="Issue attachment preview"
              className="guest-upload-preview"
            />
          )}
        </div>

        <button type="submit" className="btn-primary-lg" disabled={submitting}>
          {submitting ? "Submitting Request…" : "Submit Request"}
        </button>
      </form>
    </PortalLayout>
  );
}
