import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RoomDimensions, SnapControl, usePaneSize } from "../components/BuilderTools.jsx";
import { arrangeRooms, bounds, hasOverlap, translateRoom } from "../utils/floorLayout.js";
import BuildingSelect from "../components/BuildingSelect.jsx";
import { Link, useSearchParams } from "react-router-dom";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Stage,
  Text,
} from "react-konva";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { AuthBar, NavLinks } from "../components/AuthBar.jsx";
import RoomMesh, { getRoomBounds } from "../components/RoomMesh.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import {
  WALL_TYPE_OPTIONS,
  computeAreaSqMeters,
  formatArea,
  getWallColor,
  snapMeters,
  validatePolygon,
  isPointInPolygon,
} from "../utils/roomGeometry.js";

const DEFAULT_PPM = 40;

function PreviewCamera({ radius }) {
  const { camera, size, controls } = useThree();
  useEffect(() => {
    if (!controls || !size.width || !size.height) return;
    const halfFov = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.min(1, size.width / size.height));
    const distance = 1.06 * radius / Math.sin(halfFov);
    camera.position.sub(controls.target).setLength(distance);
    controls.target.set(0, 1.5, 0);
    camera.position.add(controls.target);
    camera.far = Math.max(1000, distance * 5);
    camera.updateProjectionMatrix();
    controls.update();
  }, [camera, controls, size.width, size.height, radius]);
  return null;
}

function computeWallsFromPoints(points, existingWalls = []) {
  return points.map((pt, i) => {
    const nextIdx = (i + 1) % points.length;
    const next = points[nextIdx];
    const match = existingWalls.find(
      (w) => Number(w.fromIndex) === i && Number(w.toIndex) === nextIdx,
    );
    return {
      fromIndex: i,
      toIndex: nextIdx,
      length: Number(Math.hypot(next.x - pt.x, next.y - pt.y).toFixed(3)),
      type: match?.type || "plain",
    };
  });
}

function getPolygonCenter(points) {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

export default function HotelMapEditor() {
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();

  const [history, setHistory] = useState({
    past: [],
    present: [],
    future: [],
  });
  const [params, setParams] = useSearchParams();
  const buildingId = params.get("building") || "main";
  const initialBuilding = useRef(buildingId);
  const [activeFloor, setActiveFloor] = useState(1);
  const [selectedRoomKey, setSelectedRoomKey] = useState(null);
  const [selectedWallIdx, setSelectedWallIdx] = useState(null);

  const [tool, setTool] = useState("select"); // select | pan | door | window | plain | scale
  const [snap, setSnap] = useState(.5);
  const [show3DPreview, setShow3DPreview] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [stagePos, setStagePos] = useState({ x: 30, y: 30 });
  const [stageScale, setStageScale] = useState(1);
  const [spacePressed, setSpacePressed] = useState(false);

  const [scales, setScales] = useState({});
  const [bgImagesByFloor, setBgImagesByFloor] = useState({});
  const [bgOpacity, setBgOpacity] = useState(0.4);
  const [scalePointsPx, setScalePointsPx] = useState([]);
  const [scaleDistanceMeters, setScaleDistanceMeters] = useState("");

  const pane = useRef(null);
  const {width: canvasWidth, height: canvasHeight} = usePaneSize(pane);
  const stageRef = useRef(null);
  const dragStartRef = useRef(null);
  const fileInputRef = useRef(null);

  const allRooms = history.present;
  const buildingRooms = useMemo(() => allRooms.filter(r => (r.buildingId || "main") === buildingId), [allRooms, buildingId]);
  const backgroundKey = buildingId + ":" + activeFloor;
  const pixelsPerMeter = scales[backgroundKey] ?? DEFAULT_PPM;

  const floors = useMemo(() => {
    const set = new Set(buildingRooms.map((r) => Number(r.floor ?? 1)));
    if (set.size === 0) set.add(1);
    set.add(activeFloor);
    return Array.from(set).sort((a, b) => a - b);
  }, [buildingRooms, activeFloor]);

  const floorRooms = useMemo(
    () => buildingRooms.filter((r) => Number(r.floor) === Number(activeFloor)),
    [buildingRooms, activeFloor],
  );

  const selectedRoom = useMemo(
    () => floorRooms.find((r) => r.clientKey === selectedRoomKey) || null,
    [floorRooms, selectedRoomKey],
  );

  // Load saved rooms and any imported background images
  const loadRooms = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get("/api/rooms");
      const list = (Array.isArray(data) ? data : []).map((r) => ({
        ...r,
        clientKey: r._id,
        kind: r.kind || "room",
      }));
      setHistory({ past: [], present: list, future: [] });
      const first = list.find(r => (r.buildingId || "main") === initialBuilding.current);
      setActiveFloor(Number(first?.floor ?? 1));
      setSelectedRoomKey(first?.clientKey ?? null);

      try {
        const rawBg = sessionStorage.getItem("hotel3d.importedBackgrounds");
        if (rawBg) {
          const parsed = JSON.parse(rawBg);
          for (const [floorKey, info] of Object.entries(parsed)) {
            if (info?.imageDataUrl) {
              const img = new window.Image();
              img.onload = () => {
                setBgImagesByFloor((prev) => ({
                  ...prev,
                  [floorKey.includes(":") ? floorKey : "main:" + floorKey]: {
                    img,
                    width: info.imageWidth || img.width,
                    height: info.imageHeight || img.height,
                  },
                }));
              };
              img.src = info.imageDataUrl;
            }
          }
        }
      } catch {
        // Ignore session storage errors
      }
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not load hotel rooms."));
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  function fitFloor(rooms = floorRooms) {
    if (!rooms.length) {
      setStageScale(1);
      setStagePos({ x: 30, y: 30 });
      return;
    }
    const box = bounds(rooms.flatMap(r => r.points));
    const scale = Math.max(.01, Math.min(3.5, (canvasWidth-64)/(box.width*pixelsPerMeter),
      (canvasHeight-64)/(box.height*pixelsPerMeter)));
    setStageScale(scale);
    setStagePos({
      x: canvasWidth/2 - (box.x + box.width/2)*scale*pixelsPerMeter,
      y: canvasHeight/2 - (box.y + box.height/2)*scale*pixelsPerMeter,
    });
  }

  useEffect(() => {
    if (!loading && canvasWidth>1 && canvasHeight>1) fitFloor();
  }, [loading, buildingId, activeFloor, canvasWidth, canvasHeight]);

  function arrangeFloor() {
    const placed = arrangeRooms(floorRooms, .5);
    const moved = new Map(placed.map(r => [r.clientKey, r]));
    commitRooms(allRooms.map(r => moved.get(r.clientKey) || r));
    fitFloor(placed);
  }

  function finishDrag() {
    const before = dragStartRef.current;
    dragStartRef.current = null;
    if (before) setHistory(prev => ({ past: [...prev.past, before], present: prev.present, future: [] }));
  }

  function commitRooms(nextRooms) {
    setHistory((prev) => ({
      past: [...prev.past, prev.present],
      present: nextRooms,
      future: [],
    }));
  }

  function handleUndo() {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }

  function handleRedo() {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }

  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.code === "Space") setSpacePressed(true);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    }
    function onKeyUp(e) {
      if (e.code === "Space") setSpacePressed(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  function updateRoomLive(clientKey, updater) {
    setHistory((prev) => ({
      ...prev,
      present: prev.present.map((r) =>
        r.clientKey === clientKey ? updater(r) : r,
      ),
    }));
  }

  function updateRoomCommitted(clientKey, updater) {
    commitRooms(
      allRooms.map((r) => (r.clientKey === clientKey ? updater(r) : r)),
    );
  }

  function handleWheel(e) {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const oldScale = stageScale;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const scaleBy = 1.1;
    const nextScale = Math.max(
      0.01,
      Math.min(3.5, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy),
    );

    const mousePointTo = {
      x: (pointer.x - stagePos.x) / oldScale,
      y: (pointer.y - stagePos.y) / oldScale,
    };

    setStageScale(nextScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    });
  }

  function handleAddStructure(kind = "room") {
    const idx = floorRooms.length + 1;
    const offset = (idx % 4) * 1.5;
    const defaultPoints =
      kind === "corridor"
        ? [
            { x: 2 + offset, y: 8 },
            { x: 12 + offset, y: 8 },
            { x: 12 + offset, y: 10 },
            { x: 2 + offset, y: 10 },
          ]
        : [
            { x: 2 + offset, y: 2 + offset },
            { x: 6 + offset, y: 2 + offset },
            { x: 6 + offset, y: 5 + offset },
            { x: 2 + offset, y: 5 + offset },
          ];
    const newKey = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newRoom = {
      clientKey: newKey,
      name: kind === "corridor" ? `Corridor F${activeFloor}` : `Room ${activeFloor}0${idx}`,
      buildingId,
      floor: activeFloor,
      kind,
      wallHeight: 3,
      status: "ready",
      uncertain: false,
      points: defaultPoints,
      walls: computeWallsFromPoints(defaultPoints),
      amenities: [],
    };
    const rightEdge = Math.max(0, ...floorRooms.flatMap(r => r.points.map(p => p.x)));
    const placed = translateRoom(newRoom, rightEdge + .5 - defaultPoints[0].x, .5 - defaultPoints[0].y);
    commitRooms([...allRooms, placed]);
    fitFloor([...floorRooms, placed]);
    setSelectedRoomKey(newKey);
    setSelectedWallIdx(null);
    setTool("select");
  }

  function handleStageClick(e) {
    if (tool !== "scale") return;
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const worldPt = {
      x: (pointer.x - stagePos.x) / stageScale,
      y: (pointer.y - stagePos.y) / stageScale,
    };

    setScalePointsPx((prev) =>
      prev.length >= 2 ? [worldPt] : [...prev, worldPt],
    );
  }

  function handleApplyScale(e) {
    e.preventDefault();
    if (scalePointsPx.length !== 2) return;
    const realMeters = Number.parseFloat(scaleDistanceMeters);
    if (!Number.isFinite(realMeters) || realMeters <= 0) {
      showError("Enter a valid distance > 0 meters.");
      return;
    }

    const pxDist = Math.hypot(
      scalePointsPx[1].x - scalePointsPx[0].x,
      scalePointsPx[1].y - scalePointsPx[0].y,
    );
    if (pxDist < 5) {
      showError("Pick two points further apart.");
      return;
    }

    const nextPpm = pxDist / realMeters;
    const ratio = pixelsPerMeter / nextPpm;
    setScales(prev => ({ ...prev, [backgroundKey]: nextPpm }));

    // Rescale current floor rooms to match the calibrated real-world scale
    commitRooms(
      allRooms.map((r) => {
        if ((r.buildingId || "main") !== buildingId || Number(r.floor) !== Number(activeFloor)) return r;
        const scaledPts = r.points.map((pt) => ({
          x: Number((pt.x * ratio).toFixed(3)),
          y: Number((pt.y * ratio).toFixed(3)),
        }));
        return {
          ...r,
          points: scaledPts,
          amenities: r.amenities?.map(a => ({...a,x:a.x*ratio,y:a.y*ratio})),
          walls: computeWallsFromPoints(scaledPts, r.walls),
        };
      }),
    );

    setScalePointsPx([]);
    setScaleDistanceMeters("");
    setTool("select");
    showSuccess(`Scale calibrated: 1 m = ${nextPpm.toFixed(1)} px.`);
  }

  function handleUploadFloorPlan(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        setBgImagesByFloor((prev) => ({
          ...prev,
          [backgroundKey]: { img, width: img.width, height: img.height },
        }));
        showSuccess(`Floor ${activeFloor} reference image loaded.`);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  async function handleSaveFloor() {
    if (!isAdmin) {
      showError("Only admin can save map edits.");
      return;
    }
    if (floorRooms.length === 0) {
      showError("Nothing on this floor to save.");
      return;
    }

    for (const r of floorRooms) {
      const polygon = validatePolygon(r.points,true);
      const outside = r.amenities?.find(a => !isPointInPolygon(a,r.points));
      if (!r.name.trim() || !polygon.valid || !computeAreaSqMeters(r.points) || outside) {
        setSelectedRoomKey(r.clientKey);
        showError(!r.name.trim() ? "Enter a room name." : r.name + " · " +
          (polygon.message || (outside ? outside.type + " is outside the room." : "Room area must be positive.")));
        return;
      }
    }
    try {
      setSaving(true);
      const payload = floorRooms.map((r) => ({
        _id: r._id,
        name: r.name.trim(),
        floor: Number(r.floor),
        kind: r.kind || "room",
        wallHeight: Number(r.wallHeight) || 3,
        points: r.points,
        walls: computeWallsFromPoints(r.points, r.walls),
        uncertain: Boolean(r.uncertain),
        uncertaintyReason: r.uncertaintyReason || "",
        amenities: r.amenities || [],
        status: r.status || "ready",
      }));

      const { data } = await api.post("/api/floorplans/commit", {
        buildingId,
        rooms: payload,
        updateAmenityPositions: true,
      });
      // The commit response is in submission order. Keep the editor's stable keys
      // even for new rooms, including in undo snapshots, to avoid duplicate saves.
      const saved = new Map(floorRooms.map((r,i) => [r.clientKey,data.rooms[i]]));
      const attachIds = snapshot => snapshot.map(r => {
        const match = saved.get(r.clientKey);
        return match && !r._id ? { ...r, _id: match._id } : r;
      });
      setHistory(prev => ({
        past: prev.past.map(attachIds),
        present: attachIds(prev.present),
        future: prev.future.map(attachIds),
      }));

      showSuccess(`Saved Floor ${activeFloor} (${payload.length} structures).`);
    } catch (err) {
      showError(getApiErrorMessage(err, "Failed to save floor."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSelectedRoom() {
    if (!selectedRoom) return;
    if (!isAdmin) {
      showError("Only admin can delete rooms.");
      return;
    }

    if (selectedRoom._id) {
      try {
        await api.delete(`/api/rooms/${selectedRoom._id}`);
      } catch (err) {
        showError(getApiErrorMessage(err, "Failed to delete room."));
        return;
      }
    }

    commitRooms(
      allRooms.filter((r) => r.clientKey !== selectedRoom.clientKey),
    );
    setSelectedRoomKey(null);
    setSelectedWallIdx(null);
    showSuccess(`Removed "${selectedRoom.name}".`);
  }

  const isPanMode = tool === "pan" || spacePressed;
  const overlaps = useMemo(() => hasOverlap(floorRooms), [floorRooms]);
  const bgInfo = bgImagesByFloor[backgroundKey];

  // Center 3D preview around the floor bounding box
  const floorCenter3D = useMemo(() => {
    if (floorRooms.length === 0) return { x: 0, z: 0, radius: 8 };
    const allPts = floorRooms.flatMap((r) => r.points || []);
    if (allPts.length === 0) return { x: 0, z: 0, radius: 8 };
    const xs = allPts.map((p) => Number(p.x));
    const ys = allPts.map((p) => Number(p.y));
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      z: (Math.min(...ys) + Math.max(...ys)) / 2,
      radius: Math.hypot((Math.max(...xs)-Math.min(...xs))/2,
        (Math.max(...ys)-Math.min(...ys))/2, Math.max(1.5,...floorRooms.map(r => (r.wallHeight || 3)-1.5))),
    };
  }, [floorRooms]);

  const gridLines = [];
  const unit = snap || .5;
  const step = unit * pixelsPerMeter;
  const stride = Math.max(1,Math.ceil(10/(step*stageScale)));
  const left = -stagePos.x/stageScale, top = -stagePos.y/stageScale;
  const right = left+canvasWidth/stageScale, bottom = top+canvasHeight/stageScale;
  for (const vertical of [true,false]) {
    const start = Math.floor((vertical ? left : top)/(step*stride));
    const end = Math.ceil((vertical ? right : bottom)/(step*stride));
    for (let i=start;i<=end;i++) {
      const pos = i*step*stride;
      const major = Math.abs(Math.round(pos/pixelsPerMeter)-pos/pixelsPerMeter)<1e-6;
      gridLines.push(<Line key={String(vertical)+i}
        points={vertical ? [pos,top,pos,bottom] : [left,pos,right,pos]}
        stroke={major?"#cbd5e1":"#e2e8f0"} strokeWidth={(major?1:.65)/stageScale}/>);
    }
  }

  return (
    <div className="map-editor-shell">
      <header className="editor-toolbar">
        <div className="editor-toolbar-group">
          <NavLinks />
          <BuildingSelect value={buildingId} disabled={saving || loading} onChange={id => {
            setParams({ building:id }, { replace:true });
            setActiveFloor(Number(allRooms.find(r => (r.buildingId || "main") === id)?.floor ?? 1));
            setSelectedRoomKey(null);
            setSelectedWallIdx(null);
            setScalePointsPx([]);
            setTool("select");
          }}/>
          <span className="editor-title">Floor</span>
          <div className="unit-toggle" role="group" aria-label="Select floor">
            {floors.map((fl) => (
              <button
                key={fl}
                type="button"
                className={`unit-btn ${activeFloor === fl ? "is-active" : ""}`}
                onClick={() => {
                  setActiveFloor(fl);
                  setScalePointsPx([]);
                  setSelectedRoomKey(null);
                  setSelectedWallIdx(null);
                }}
              >
                F{fl}
              </button>
            ))}
            <button
              type="button"
              className="unit-btn"
              title="Add floor"
              onClick={() => {
                const nextFloor = Math.max(...floors, 0) + 1;
                setActiveFloor(nextFloor);
                setScalePointsPx([]);
              }}
            >
              +
            </button>
          </div>
          <Link to={"/super-admin/ai-floorplan?building=" + buildingId} className="editor-link">
            Import Plan
          </Link>
        </div>

        <div className="editor-toolbar-group">
          <AuthBar />
          <button
            type="button"
            className={`editor-btn ${tool === "select" ? "editor-btn-primary" : ""}`}
            onClick={() => setTool("select")}
          >
            Select
          </button>
          <button
            type="button"
            className={`editor-btn ${tool === "pan" ? "editor-btn-primary" : ""}`}
            onClick={() => setTool("pan")}
          >
            Pan
          </button>
          <button
            type="button"
            className={`editor-btn ${tool === "door" ? "editor-btn-primary" : ""}`}
            onClick={() => setTool("door")}
            title="Click any wall to tag it as a Door"
          >
            + Door
          </button>
          <button
            type="button"
            className={`editor-btn ${tool === "window" ? "editor-btn-primary" : ""}`}
            onClick={() => setTool("window")}
            title="Click any wall to tag it as a Window"
          >
            + Window
          </button>
          <button
            type="button"
            className={`editor-btn ${tool === "plain" ? "editor-btn-primary" : ""}`}
            onClick={() => setTool("plain")}
          >
            Plain Wall
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => handleAddStructure("room")}
          >
            + Room
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => handleAddStructure("corridor")}
          >
            + Corridor
          </button>
          <SnapControl value={snap} onChange={setSnap}/>
          <button
            type="button"
            className="editor-btn"
            disabled={history.past.length === 0}
            onClick={handleUndo}
          >
            Undo
          </button>
          <button
            type="button"
            className="editor-btn"
            disabled={history.future.length === 0}
            onClick={handleRedo}
          >
            Redo
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Floor Image
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleUploadFloorPlan}
          />
          <button
            type="button"
            className={`editor-btn ${tool === "scale" ? "editor-btn-active" : ""}`}
            onClick={() => {
              setScalePointsPx([]);
              setTool((prev) => (prev === "scale" ? "select" : "scale"));
            }}
          >
            Set Scale
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => setStageScale((s) => Math.min(3.5, s * 1.15))}
          >
            +
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => setStageScale((s) => Math.max(0.01, s / 1.15))}
          >
            -
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={() => fitFloor()}
          >
            Fit floor
          </button>
          <button
            type="button"
            className={`editor-btn ${show3DPreview ? "editor-btn-active" : ""}`}
            onClick={() => setShow3DPreview((prev) => !prev)}
          >
            3D Preview
          </button>
          <button
            type="button"
            className="editor-btn editor-btn-save"
            disabled={!isAdmin || saving}
            onClick={handleSaveFloor}
          >
            {saving ? "Saving…" : "Save Floor"}
          </button>
        </div>
      </header>

      <div className="map-editor-body">
        <div className="map-canvas-pane" ref={pane}>
          {tool === "scale" && (
            <div className="map-floating-banner">
              {scalePointsPx.length < 2 ? (
                <span>
                  Set scale: click 2 points on the floor plan ({scalePointsPx.length}/2).
                </span>
              ) : (
                <form className="scale-form" onSubmit={handleApplyScale}>
                  <span>Real distance (m):</span>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    required
                    className="wall-length-input scale-input"
                    value={scaleDistanceMeters}
                    onChange={(e) => setScaleDistanceMeters(e.target.value)}
                    placeholder="e.g. 5"
                  />
                  <button type="submit" className="editor-btn editor-btn-primary">
                    Apply
                  </button>
                </form>
              )}
            </div>
          )}

          {loading ? (
            <div className="room-3d-state">Loading hotel structure…</div>
          ) : (
            <Stage
              ref={stageRef}
              width={canvasWidth}
              height={canvasHeight}
              x={stagePos.x}
              y={stagePos.y}
              scaleX={stageScale}
              scaleY={stageScale}
              draggable={isPanMode}
              onDragEnd={(e) => {
                if (e.target === stageRef.current) {
                  setStagePos({ x: e.target.x(), y: e.target.y() });
                }
              }}
              onWheel={handleWheel}
              onClick={handleStageClick}
              onTap={handleStageClick}
              style={{
                background: "#f8fafc",
                cursor: isPanMode ? "grab" : tool === "scale" ? "crosshair" : "default",
              }}
            >
              <Layer listening={false}>
                {bgInfo?.img && (
                  <KonvaImage
                    image={bgInfo.img}
                    x={0}
                    y={0}
                    width={bgInfo.width}
                    height={bgInfo.height}
                    opacity={bgOpacity}
                  />
                )}
                {gridLines}
              </Layer>

              <Layer>
                {[...floorRooms].sort((a,b) => Number(a===selectedRoom)-Number(b===selectedRoom)).map((room) => {
                  const isSelected = room.clientKey === selectedRoomKey;
                  const pts = room.points || [];
                  const flatPx = pts.flatMap((p) => [
                    p.x * pixelsPerMeter,
                    p.y * pixelsPerMeter,
                  ]);
                  const center = getPolygonCenter(pts);
                  const roomWalls = computeWallsFromPoints(pts, room.walls);

                  return (
                    <Group key={room.clientKey}>
                      {/* Room fill & whole-object drag */}
                      <Line
                        points={flatPx}
                        closed
                        fill={
                          room.uncertain
                            ? "rgba(245, 158, 11, 0.24)"
                            : room.kind === "corridor"
                              ? "rgba(100, 116, 139, 0.20)"
                              : isSelected
                                ? "rgba(37, 99, 235, 0.22)"
                                : "rgba(37, 99, 235, 0.10)"
                        }
                        strokeWidth={0}
                        draggable={tool === "select" && !isPanMode}
                        onClick={(e) => {
                          e.cancelBubble = true;
                          setSelectedRoomKey(room.clientKey);
                          setSelectedWallIdx(null);
                        }}
                        onDragStart={() => {
                          dragStartRef.current = allRooms;
                          setSelectedRoomKey(room.clientKey);
                        }}
                        onDragEnd={(e) => {
                          const dxM = e.target.x() / pixelsPerMeter;
                          const dyM = e.target.y() / pixelsPerMeter;
                          e.target.position({ x: 0, y: 0 });
                          if (Math.hypot(dxM, dyM) < 1e-4) return;
                          dragStartRef.current = null;
                          const box = bounds(pts);
                          const dx = snapMeters(box.x + dxM, snap) - box.x;
                          const dy = snapMeters(box.y + dyM, snap) - box.y;
                          updateRoomCommitted(room.clientKey, r => translateRoom(r,dx,dy));
                        }}
                      />

                      {/* Wall segments (click to tag door/window or drag wall handle to move wall) */}
                      {roomWalls.map((wall, wIdx) => {
                        const a = pts[wall.fromIndex];
                        const b = pts[wall.toIndex];
                        if (!a || !b) return null;
                        const isWallSelected =
                          isSelected && selectedWallIdx === wIdx;
                        const wallColor = getWallColor(wall.type);

                        return (
                          <Group key={`w-${room.clientKey}-${wIdx}`}>
                            <Line
                              points={[
                                a.x * pixelsPerMeter,
                                a.y * pixelsPerMeter,
                                b.x * pixelsPerMeter,
                                b.y * pixelsPerMeter,
                              ]}
                              stroke={wallColor}
                              strokeWidth={(isWallSelected ? 5 : 3) / stageScale}
                              dash={wall.type === "door" ? [10, 6] : undefined}
                              hitStrokeWidth={14 / stageScale}
                              onClick={(e) => {
                                e.cancelBubble = true;
                                setSelectedRoomKey(room.clientKey);
                                setSelectedWallIdx(wIdx);
                                if (
                                  tool === "door" ||
                                  tool === "window" ||
                                  tool === "plain"
                                ) {
                                  updateRoomCommitted(room.clientKey, (r) => {
                                    const nextWalls = computeWallsFromPoints(
                                      r.points,
                                      r.walls,
                                    ).map((item, idx) =>
                                      idx === wIdx
                                        ? { ...item, type: tool }
                                        : item,
                                    );
                                    return { ...r, walls: nextWalls };
                                  });
                                }
                              }}
                            />

                            {isSelected && tool === "select" && !isPanMode && (
                              <Circle
                                x={((a.x + b.x) / 2) * pixelsPerMeter}
                                y={((a.y + b.y) / 2) * pixelsPerMeter}
                                radius={5 / stageScale}
                                fill="#f59e0b"
                                stroke="#ffffff"
                                strokeWidth={1.5 / stageScale}
                                draggable
                                onDragStart={(e) => {
                                  e.cancelBubble = true;
                                  dragStartRef.current = allRooms;
                                }}
                                onDragMove={(e) => {
                                  const mx = e.target.x() / pixelsPerMeter;
                                  const my = e.target.y() / pixelsPerMeter;
                                  const original = dragStartRef.current.find(r => r.clientKey === room.clientKey);
                                  const start = original.points[wall.fromIndex], end = original.points[wall.toIndex];
                                  const midX = (start.x+end.x)/2, midY = (start.y+end.y)/2;
                                  const dx = start.x===end.x ? snapMeters(mx,snap)-midX : start.y===end.y ? 0 : snapMeters(mx-midX,snap);
                                  const dy = start.y===end.y ? snapMeters(my,snap)-midY : start.x===end.x ? 0 : snapMeters(my-midY,snap);
                                  e.target.position({x:(midX+dx)*pixelsPerMeter,y:(midY+dy)*pixelsPerMeter});
                                  updateRoomLive(room.clientKey, (r) => {
                                    const nextPts = original.points.map((pt, idx) =>
                                      idx === wall.fromIndex || idx === wall.toIndex
                                        ? {x: pt.x+dx, y: pt.y+dy} : pt);
                                    return {
                                      ...r,
                                      points: nextPts,
                                      walls: computeWallsFromPoints(
                                        nextPts,
                                        r.walls,
                                      ),
                                    };
                                  });
                                }}
                                onDragEnd={finishDrag}
                              />
                            )}
                          </Group>
                        );
                      })}

                      {/* Room label */}
                      <Text
                        x={center.x * pixelsPerMeter - 55 / stageScale}
                        y={center.y * pixelsPerMeter - 7 / stageScale}
                        width={110 / stageScale}
                        align="center"
                        text={room.name}
                        fontSize={12 / stageScale}
                        fontStyle="bold"
                        fill="#0f172a"
                        listening={false}
                      />

                      {/* Corner vertex handles for resizing room boundaries */}
                      {isSelected &&
                        tool === "select" &&
                        !isPanMode &&
                        pts.map((pt, pIdx) => (
                          <Circle
                            key={`v-${room.clientKey}-${pIdx}`}
                            x={pt.x * pixelsPerMeter}
                            y={pt.y * pixelsPerMeter}
                            radius={6 / stageScale}
                            fill="#2563eb"
                            stroke="#ffffff"
                            strokeWidth={2 / stageScale}
                            draggable
                            onDragStart={(e) => {
                              e.cancelBubble = true;
                              dragStartRef.current = allRooms;
                            }}
                            onDragMove={(e) => {
                              const rawX = e.target.x() / pixelsPerMeter;
                              const rawY = e.target.y() / pixelsPerMeter;
                              const nx = snapMeters(rawX,snap);
                              const ny = snapMeters(rawY,snap);
                              e.target.position({x:nx*pixelsPerMeter,y:ny*pixelsPerMeter});
                              updateRoomLive(room.clientKey, (r) => {
                                const nextPts = r.points.map((item, idx) =>
                                  idx === pIdx ? { x: nx, y: ny } : item,
                                );
                                return {
                                  ...r,
                                  points: nextPts,
                                  walls: computeWallsFromPoints(nextPts, r.walls),
                                };
                              });
                            }}
                            onDragEnd={finishDrag}
                          />
                        ))}
                    </Group>
                  );
                })}

                {tool === "scale" &&
                  scalePointsPx.map((pt, idx) => (
                    <Circle
                      key={`sc-${idx}`}
                      x={pt.x}
                      y={pt.y}
                      radius={6}
                      fill="#0284c7"
                      stroke="#ffffff"
                      strokeWidth={2}
                      listening={false}
                    />
                  ))}
                {tool === "scale" && scalePointsPx.length === 2 && (
                  <Line
                    points={[
                      scalePointsPx[0].x,
                      scalePointsPx[0].y,
                      scalePointsPx[1].x,
                      scalePointsPx[1].y,
                    ]}
                    stroke="#0284c7"
                    strokeWidth={2.5}
                    dash={[6, 4]}
                    listening={false}
                  />
                )}
              </Layer>
            </Stage>
          )}
        </div>

        {show3DPreview && (
          <div className="map-3d-preview-pane">
            <div className="map-preview-badge">Live 3D Preview — Floor {activeFloor}</div>
            <Canvas shadows camera={{ position: [12, 12, 14], fov: 45 }}>
              <color attach="background" args={["#141017"]} />
              <ambientLight intensity={0.65} />
              <directionalLight position={[12, 18, 12]} intensity={1.1} />
              <gridHelper args={[36, 36, "#3a2f43", "#221b27"]} position={[0, -0.01, 0]} />

              {floorRooms.map((room) => {
                const bounds = getRoomBounds(room);
                return (
                  <RoomMesh
                    key={room.clientKey}
                    room={room}
                    position={[
                      bounds.cx - floorCenter3D.x,
                      0,
                      bounds.cz - floorCenter3D.z,
                    ]}
                    selected={room.clientKey === selectedRoomKey}
                    onToggleSelect={() => setSelectedRoomKey(room.clientKey)}
                  />
                );
              })}

              <OrbitControls makeDefault enableDamping enableRotate enableZoom />
              <PreviewCamera radius={floorCenter3D.radius}/>
            </Canvas>
          </div>
        )}

        <aside className="map-inspector-pane">
          <h3>Structure Inspector</h3>
          {overlaps && <div className="layout-warning">
            Rooms overlap. Arrange them in rows, then adjust their positions before saving.
            <button type="button" className="editor-btn" onClick={arrangeFloor}>Arrange floor</button>
          </div>}
          {floorRooms.length > 0 && <label className="form-field">
            <span>Select structure</span>
            <select value={selectedRoomKey || ""} onChange={e => {
              setSelectedRoomKey(e.target.value);
              setSelectedWallIdx(null);
            }}>
              <option value="">Choose a room</option>
              {floorRooms.map(r => <option key={r.clientKey} value={r.clientKey}>{r.name}</option>)}
            </select>
          </label>}

          {bgInfo?.img && (
            <label className="form-field">
              <span>Floor Image Opacity ({Math.round(bgOpacity * 100)}%)</span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={bgOpacity}
                onChange={(e) => setBgOpacity(Number(e.target.value))}
              />
            </label>
          )}

          {!selectedRoom ? (
            <p className="page-subtitle">
              Click any room or corridor to edit its label, resize corners, move orange wall midpoints, or tag doors/windows.
            </p>
          ) : (
            <div className="form-grid">
              <label className="form-field">
                <span>Room / Zone Label</span>
                <input
                  type="text"
                  value={selectedRoom.name}
                  onChange={(e) =>
                    updateRoomCommitted(selectedRoom.clientKey, (r) => ({
                      ...r,
                      name: e.target.value,
                      uncertain: false,
                      uncertaintyReason: "",
                    }))
                  }
                />
              </label>

              <RoomDimensions room={selectedRoom} apply={next =>
                updateRoomCommitted(next.clientKey, () => ({...next,walls:computeWallsFromPoints(next.points,next.walls)}))}/>
              <label className="form-field">
                <span>Type</span>
                <select
                  value={selectedRoom.kind || "room"}
                  onChange={(e) =>
                    updateRoomCommitted(selectedRoom.clientKey, (r) => ({
                      ...r,
                      kind: e.target.value,
                    }))
                  }
                >
                  <option value="room">Room</option>
                  <option value="corridor">Corridor</option>
                </select>
              </label>

              <label className="form-field">
                <span>Wall Height (m)</span>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  value={selectedRoom.wallHeight ?? 3}
                  onChange={(e) =>
                    updateRoomCommitted(selectedRoom.clientKey, (r) => ({
                      ...r,
                      wallHeight: Number(e.target.value) || 3,
                    }))
                  }
                />
              </label>

              <div className="room-card-meta">
                Area: {formatArea(computeAreaSqMeters(selectedRoom.points), "m")}
              </div>

              {selectedRoom.uncertain && (
                <button
                  type="button"
                  className="editor-btn editor-btn-active"
                  onClick={() =>
                    updateRoomCommitted(selectedRoom.clientKey, (r) => ({
                      ...r,
                      uncertain: false,
                      uncertaintyReason: "",
                    }))
                  }
                >
                  Mark Label Verified
                </button>
              )}

              {selectedWallIdx !== null &&
                selectedRoom.walls?.[selectedWallIdx] && (
                  <label className="form-field">
                    <span>Selected Wall Type (Wall #{selectedWallIdx + 1})</span>
                    <select
                      value={selectedRoom.walls[selectedWallIdx].type || "plain"}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        updateRoomCommitted(selectedRoom.clientKey, (r) => ({
                          ...r,
                          walls: computeWallsFromPoints(r.points, r.walls).map(
                            (w, idx) =>
                              idx === selectedWallIdx
                                ? { ...w, type: nextType }
                                : w,
                          ),
                        }));
                      }}
                    >
                      {WALL_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

              {selectedRoom._id && (
                <Link
                  to={`/super-admin/hotel-builder?roomId=${selectedRoom._id}`}
                  className="editor-link"
                  title="Save floor changes before opening the room editor"
                >
                  Open Amenity & Detail Editor
                </Link>
              )}

              <button
                type="button"
                className="editor-btn editor-btn-danger"
                onClick={handleDeleteSelectedRoom}
              >
                Delete Structure
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
