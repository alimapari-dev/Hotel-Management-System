import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../../utils/api.js";
import "./explore.css";

const Panorama = lazy(() => import("./Panorama.jsx"));

export function useHotelMedia(id, owner = false) {
  const [asset, setAsset] = useState(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let url;
    const path = owner ? "/api/super-admin/guest-map/media/" : "/api/guest/map/media/";
    api.get(path + id, { responseType: "blob", signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(data);
      setAsset({ id, url });
    }).catch(() => {
      if (!controller.signal.aborted) setAsset({ id, error: true });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, owner]);
  return asset?.id === id ? asset : null;
}

export function HotelImage({ id, owner, alt, className }) {
  const asset = useHotelMedia(id, owner);
  if (!asset) return <small role="status">Loading image…</small>;
  if (asset.error) return <small>Image unavailable.</small>;
  return <img className={className} src={asset.url} alt={alt} loading="lazy" />;
}

export function MapDiagram({ map, owner = false, selected, select, position }) {
  const image = useHotelMedia(map.diagram, owner);
  const hasDiagram = Boolean(image?.url || map.geometry?.length);
  return (
    <>
      {map.diagram && !image && <p role="status">Loading floor image…</p>}
      {!hasDiagram && !(map.diagram && !image) && <p>No structural image for this floor. Use the facility list.</p>}
      {(hasDiagram || position) && (
        <div
          className={"hotel-map-diagram" + (position ? " hotel-map-positioning" : "")}
          style={{ aspectRatio: image?.url || !map.diagram ? map.aspectRatio || 1.6 : 1.6 }}
          onClick={position && ((event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            position({ x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height });
          })}
        >
          {image?.url ? <img alt={map.label + " structural map"} src={image.url} /> :
            Boolean(map.geometry?.length) && (
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label={map.label + " structural map"}>
                {map.geometry.map((polygon, index) => (
                  <polygon key={index} points={polygon.map(({ x, y }) => (x * 1000) + "," + (y * 1000)).join(" ")} />
                ))}
              </svg>
            )}
          {map.places.map((place, index) => (
            <button
              className="hotel-map-pin"
              key={place._id || index}
              type="button"
              style={{ left: (place.x * 100) + "%", top: (place.y * 100) + "%" }}
              aria-label={place.name || "Unnamed facility"}
              aria-pressed={index === selected}
              onClick={(event) => { event.stopPropagation(); select(index); }}
            >{index + 1}</button>
          ))}
        </div>
      )}
    </>
  );
}

function PlacePanorama({ id, owner }) {
  const asset = useHotelMedia(id, owner);
  if (!id) return <p>A 360° view has not been uploaded for this place.</p>;
  if (!asset) return <p role="status">Loading panorama…</p>;
  if (asset.error) return <p>The panorama is unavailable. The gallery is still available below.</p>;
  return (
    <Suspense fallback={<p role="status">Opening the 360° view…</p>}>
      <Panorama url={asset.url} zoomable={!owner} />
    </Suspense>
  );
}

export function PlaceDetails({ place, owner }) {
  return (
    <article className="hotel-map-details">
      <h2>{place.name || "Unnamed facility"}</h2>
      {place.description && <p>{place.description}</p>}
      {place.location && <p>{place.location}</p>}
      {place.hours && <p>Opening hours · {place.hours}</p>}
      <PlacePanorama id={place.panorama} owner={owner} />
      <div className="hotel-map-gallery">
        {place.gallery.map((id, index) => (
          <HotelImage id={id} key={id} owner={owner} alt={place.name + " photo " + (index + 1)} />
        ))}
      </div>
      {!place.gallery.length && <p>No gallery photos have been uploaded.</p>}
    </article>
  );
}
