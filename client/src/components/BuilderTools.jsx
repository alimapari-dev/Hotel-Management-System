import { useLayoutEffect, useState } from "react";
import { bounds, resizeRoom } from "../utils/floorLayout.js";

export function usePaneSize(ref) {
  const [size, setSize] = useState({ width: 1, height: 1 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{contentRect}]) => {
      setSize({ width: Math.floor(contentRect.width), height: Math.floor(contentRect.height) });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export function SnapControl({ value, onChange }) {
  return <label className="editor-floor-field">Snap
    <select className="wall-type-select" value={value} onChange={e => onChange(Number(e.target.value))}>
      <option value="0">Off</option>
      {[.05,.1,.25,.5,1].map(step => <option key={step} value={step}>{step} m</option>)}
    </select>
  </label>;
}

export function RoomDimensions({ room, apply }) {
  const box = bounds(room.points);
  function submit(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const next = Object.fromEntries(Object.entries(box).map(([key,value]) => {
      const raw = values.get(key);
      return [key, raw === value.toFixed(3) ? value : Number(raw)];
    }));
    if (Object.keys(box).some(k => next[k] !== box[k])) apply(resizeRoom(room,next));
  }
  return <form className="room-dimensions" onSubmit={submit} key={room.clientKey+JSON.stringify(box)}>
    {Object.entries({ x: "Left", y: "Top", width: "Width", height: "Depth" }).map(([key,label]) =>
      <label key={key} className="form-field"><span>{label} (m)</span>
        <input type="number" required step="any" min={["width","height"].includes(key) ? .1 : undefined}
          name={key} defaultValue={box[key].toFixed(3)}/>
      </label>)}
    <button className="editor-btn" disabled={!box.width || !box.height}>Apply dimensions</button>
  </form>;
}
