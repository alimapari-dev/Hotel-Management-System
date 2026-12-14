import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, getApiErrorMessage } from "../../utils/api.js";
import { MapDiagram, PlaceDetails } from "./MapView.jsx";

export default function Explore({ mapRevision }) {
  const [floors, setFloors] = useState(null);
  const [floor, setFloor] = useState("");
  const [chosen, setChosen] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/api/guest/map", { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setFloors(data);
      setError("");
    }).catch((err) => {
      if (!controller.signal.aborted) setError(getApiErrorMessage(err, "Could not load the hotel map."));
    });
    return () => controller.abort();
  }, [mapRevision, retry]);

  const map = floors?.find((item) => String(item.floor) === floor) || floors?.[0];
  const selected = map?.places.findIndex((place) => place._id === chosen) ?? -1;
  return (
    <>
      <h1>Explore hotel</h1>
      {error && <p role="alert">{error} <button onClick={() => setRetry((value) => value + 1)}>Retry</button></p>}
      {!floors && !error && <p role="status">Loading the hotel map…</p>}
      {floors?.length === 0 && <p>The hotel has not published an exploration map yet.</p>}
      {map && (
        <>
          <label>Floor
            <select value={String(map.floor)} onChange={(event) => { setFloor(event.target.value); setChosen(null); }}>
              {floors.map((item) => <option key={item.floor} value={item.floor}>{item.label}</option>)}
            </select>
          </label>
          <MapDiagram map={map} selected={selected} select={(index) => setChosen(map.places[index]._id)} />
          <div className="lr-split">
            <div>
              <h2>Facilities</h2>
              {!map.places.length && <p>No public facilities have been listed for {map.label}.</p>}
              {map.places.map((place, index) => (
                <button type="button" className="lr-item" key={place._id} aria-pressed={index === selected}
                  onClick={() => setChosen(place._id)}>
                  {place.name} {place.location && <small>{place.location}</small>}
                </button>
              ))}
            </div>
            {selected >= 0 && <div>
              <PlaceDetails key={chosen} place={map.places[selected]} />
              <Link className="lr-primary" to="/guest/report-issue" state={{ from: "/guest/explore", facility: {
                id: chosen, floor: map.floor, name: map.places[selected].name,
              } }}>Report an issue here</Link>
            </div>}
          </div>
        </>
      )}
    </>
  );
}
