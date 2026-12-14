import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, Check } from "lucide-react";
import { useToast } from "../ToastProvider.jsx";

const diets = { all: "All dishes", veg: "Vegetarian", non_veg: "Non-vegetarian" };
const services = ["breakfast", "lunch", "dinner"];

export function Dining(props) {
  const { food, errors } = props;
  const [service, setService] = useState("");
  const current =
    service ||
    food?.menus.find((m) => m.preorderCutoffTime >= food.now.time)?.service ||
    food?.menus[0]?.service ||
    "breakfast";
  const menu = food?.menus.find((m) => m.service === current);
  return (
    <>
      <section className="lr-banner lr-table">
        <div className="lr-eyebrow">Dining · {food?.now.date}</div>
        <h1>
          Today’s <i>buffet</i>
        </h1>
        <Link className="lr-link" to="/guest/orders">
          My meal orders <ArrowUpRight />
        </Link>
      </section>
      {!food ? (
        <p>{errors.food || "Loading today’s menu…"}</p>
      ) : (
        <>
          <div className="lr-chips lr-tabs">
            {services.map((s) => (
              <button key={s} onClick={() => setService(s)} aria-pressed={current === s}>
                {s}
              </button>
            ))}
          </div>
          {menu ? (
            <Menu key={menu._id} {...props} menu={menu} />
          ) : (
            <p>The kitchen hasn’t published a {current} menu for today.</p>
          )}
        </>
      )}
    </>
  );
}

function Menu({ food, menu, post, offline }) {
  const [diet, filter] = useState("all");
  const [selected, pick] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { showSuccess } = useToast();
  const navigate = useNavigate();
  const slots = menu.availableSlots.filter(
    (s) => s >= food.now.time && s >= menu.serviceStartTime && s <= menu.serviceEndTime,
  );
  const closed = food.now.time > menu.preorderCutoffTime || !slots.length;
  const dishes = menu.dishes.filter((d) => diet === "all" || d.dietary === diet);
  const custom = selected === "custom";
  const dish = dishes.find((d) => d._id === selected && d.available !== false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const inputs = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await post(
        "/api/dining/preorders",
        {
          ...inputs,
          servings: Number(inputs.servings),
          date: menu.date,
          service: menu.service,
          requestType: custom ? "custom" : "dish",
          dishId: dish?._id || "",
        },
        "food",
      );
      if (result) {
        showSuccess("Meal request sent to the kitchen.");
        navigate("/guest/orders");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lr-split">
      <div>
        <h2>
          {menu.serviceStartTime} to {menu.serviceEndTime}
        </h2>
        <div className="lr-chips">
          {Object.entries(diets).map(([key, value]) => (
            <button
              key={key}
              aria-pressed={diet === key}
              onClick={() => {
                filter(key);
                pick("");
              }}
            >
              {value}
            </button>
          ))}
        </div>
        {!dishes.length && <p>No dishes match this filter.</p>}
        {dishes.map((d) => (
          <button
            className="lr-dish"
            disabled={d.available === false || closed}
            key={d._id}
            aria-pressed={selected === d._id}
            onClick={() => pick(d._id)}
          >
            {d.imageUrl && (
              <img
                alt=""
                src={d.imageUrl}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={(e) => (e.target.hidden = true)}
              />
            )}
            <span>
              <small>{[diets[d.dietary], ...(d.dietaryTags || [])].join(" · ")}</small>
              <strong>
                {d.name}
                {d.available === false && " · Unavailable"}
              </strong>
              {d.description}
              {d.allergens && <small>Allergens · {d.allergens}</small>}
            </span>
            {dish?._id === d._id && <Check />}
          </button>
        ))}
      </div>
      <form className="lr-record" onSubmit={submit}>
        <h2>Preorder a meal</h2>
        <p>
          Order by {menu.preorderCutoffTime} · Hotel time {food.now.time}
        </p>
        {closed ? (
          <p>Preorders for this service are closed.</p>
        ) : (
          <>
            <div className="lr-chips">
              <button type="button" aria-pressed={!custom} onClick={() => pick("")}>
                Buffet dish
              </button>
              <button type="button" aria-pressed={custom} onClick={() => pick("custom")}>
                Custom request
              </button>
            </div>
            {custom ? (
              <label>
                Your meal request
                <textarea required name="customRequestText" />
              </label>
            ) : (
              <p>{dish?.name || "Select a dish from the menu."}</p>
            )}
            <div className="lr-row">
              <label>
                Servings
                <input type="number" min="1" max="20" required defaultValue="1" name="servings" />
              </label>
              <label>
                Arrival time
                <select name="requestedTime" required>
                  {slots.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Dietary notes or allergies
              <textarea name="dietaryNotes" />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="lr-primary" disabled={busy || offline || (!custom && !dish)}>
              {busy ? "Sending…" : "Send preorder"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

export function Orders({ food, errors, post, offline }) {
  const [busy, setBusy] = useState(false);
  const { showSuccess, showError } = useToast();
  async function respond(id, accept) {
    setBusy(true);
    try {
      if (await post("/api/dining/preorders/" + id + "/respond", { accept }, "food"))
        showSuccess(accept ? "Time accepted." : "Suggestion declined.");
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="lr-between">
        <h1>Meal orders</h1>
        <Link className="lr-primary" to="/guest/dining">
          Browse menu <ArrowUpRight />
        </Link>
      </div>
      {!food ? (
        <p>{errors.food || "Checking with the kitchen…"}</p>
      ) : (
        !food.orders.length && <p>No meal orders yet.</p>
      )}
      {food?.orders.map((o) => (
        <article className="lr-record" key={o._id}>
          <small>
            {o.service} · {o.date} · {o.servings} ×
          </small>
          <div className="lr-between">
            <h2>{o.dishName}</h2>
            <span className="lr-badge">{o.status}</span>
          </div>
          <p>
            Requested {o.requestedTime}
            {o.confirmedTime && " · Confirmed " + o.confirmedTime}
          </p>
          {o.dietaryNotes && <p>{o.dietaryNotes}</p>}
          {o.allergyInfo && (
            <p>
              Allergies · {o.allergyInfo} {o.allergyConfirmed ? "(confirmed)" : "(awaiting confirmation)"}
            </p>
          )}
          {o.declineReason && <p>{o.declineReason}</p>}
          {o.status === "suggested" && (
            <div className="lr-row">
              <button className="lr-primary" disabled={busy || offline} onClick={() => respond(o._id, true)}>
                Accept {o.suggestedTime}
              </button>
              <button className="lr-link" disabled={busy || offline} onClick={() => respond(o._id, false)}>
                Decline
              </button>
            </div>
          )}
        </article>
      ))}
    </>
  );
}
