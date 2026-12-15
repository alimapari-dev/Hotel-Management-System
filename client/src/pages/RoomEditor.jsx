import { useEffect, useRef, useState } from "react";
import { SnapControl, usePaneSize } from "../components/BuilderTools.jsx";
import BuildingSelect from "../components/BuildingSelect.jsx";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
} from "react-konva";
import { AuthBar, NavLinks } from "../components/AuthBar.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { api, getApiErrorMessage } from "../utils/api.js";
import { useAuth } from "../utils/auth.jsx";
import {
  AMENITY_CATALOG,
  AMENITY_STATUS_OPTIONS,
  PIXELS_PER_METER,
  WALL_TYPE_OPTIONS,
  computeAreaSqMeters,
  computePerimeterMeters,
  displayToMeters,
  formatArea,
  formatLength,
  getAmenityMeta,
  getWallColor,
  getWallKey,
  getWalls,
  isOverlappingAmenity,
  isPointInPolygon,
  metersToDisplay,
  resizeWall,
  snapMeters,
  validatePolygon,
} from "../utils/roomGeometry.js";

const INITIAL_SHAPE = {
  points: [],
  isClosed: false,
  wallTypes: {},
  amenities: [],
};


function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pointsDiffer(a, b) {
  if (a.length !== b.length) return true;
  return a.some((pt, i) => pt.x !== b[i].x || pt.y !== b[i].y);
}

function remapWallTypesAfterPointDelete(wallTypes, deletedIndex) {
  const next = {};
  for (const [key, type] of Object.entries(wallTypes)) {
    const [fromStr, toStr] = key.split("-");
    const from = Number(fromStr);
    const to = Number(toStr);
    if (from === deletedIndex || to === deletedIndex) {
      continue;
    }
    const nextFrom = from > deletedIndex ? from - 1 : from;
    const nextTo = to > deletedIndex ? to - 1 : to;
    next[getWallKey(nextFrom, nextTo)] = type;
  }
  return next;
}

function getAmenityStatusColor(status) {
  return (
    AMENITY_STATUS_OPTIONS.find((item) => item.value === status)?.color ||
    "#10b981"
  );
}

export default function RoomEditor() {
  const [params, setParams] = useSearchParams();
  const roomId = params.get("roomId");
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { showSuccess, showError } = useToast();

  // Points and amenities are stored internally in meters (1 meter = 50 pixels).
  const [history, setHistory] = useState({
    past: [],
    present: INITIAL_SHAPE,
    future: [],
  });
  const [isLoadingRoom, setIsLoadingRoom] = useState(Boolean(roomId));
  const [roomName, setRoomName] = useState("");
  const [buildingId, setBuildingId] = useState(params.get("building") || "main");
  useEffect(() => {
    if (buildingId && !isLoadingRoom && params.get("building") !== buildingId) {
      const next = new URLSearchParams(params);
      next.set("building",buildingId);
      setParams(next,{replace:true});
    }
  }, [buildingId, isLoadingRoom, params, setParams]);
  const [floor, setFloor] = useState("1");
  const [isSaving, setIsSaving] = useState(false);

  const [selectedIndex, setSelectedIndex] = useState(null);
  const [selectedWallIndex, setSelectedWallIndex] = useState(null);
  const [selectedAmenityIndex, setSelectedAmenityIndex] = useState(null);
  const [unit, setUnit] = useState("m");
  const [snapToGrid, setSnapToGrid] = useState(0);
  const [editingWallIndex, setEditingWallIndex] = useState(null);
  const [draftLength, setDraftLength] = useState("");
  const [initialDraftLength, setInitialDraftLength] = useState("");
  const [inputError, setInputError] = useState("");
  const [saveStatus, setSaveStatus] = useState("");


  const [pixelsPerMeter, setPixelsPerMeter] = useState(PIXELS_PER_METER);
  const [bgImage, setBgImage] = useState(null);
  const [bgOpacity, setBgOpacity] = useState(0.45);
  const [scaleMode, setScaleMode] = useState(false);
  const [scalePoints, setScalePoints] = useState([]);
  const [scaleDistanceMeters, setScaleDistanceMeters] = useState("");

  const canvasWrapRef = useRef(null);
  const origin = useRef({x:0,y:0});
  const fileInputRef = useRef(null);
  const dragStartShapeRef = useRef(null);
  const lengthInputRef = useRef(null);
  const nameInputRef = useRef(null);
  const skipBlurCommitRef = useRef(false);
  const suppressNextStageClickRef = useRef(false);

  const { points, isClosed, wallTypes, amenities } = history.present;
  const walls = getWalls(points, isClosed, pixelsPerMeter).map((wall) => ({
    ...wall,
    type: wallTypes[getWallKey(wall.startIndex, wall.endIndex)] || "plain",
  }));
  const perimeterMeters = computePerimeterMeters(walls);
  const areaSqMeters = computeAreaSqMeters(points);
  const validation = validatePolygon(points, isClosed);
  const invalidWallSet = new Set(validation.invalidWallIndices);
  const duplicatePointSet = new Set(validation.duplicatePointIndices);

  const paneRef = useRef(null);
  const paneSize = usePaneSize(paneRef);
  const stageSize = {
    width: Math.max(paneSize.width, ...points.map(p => p.x * pixelsPerMeter + 80)),
    height: Math.max(paneSize.height, ...points.map(p => p.y * pixelsPerMeter + 80)),
  };

  useEffect(() => {
    let active = true;

    async function loadRoom() {
      if (!roomId) {
        setIsLoadingRoom(false);
        return;
      }

      try {
        setIsLoadingRoom(true);
        setInputError("");
        setSaveStatus("");
        const { data } = await api.get(`/api/rooms/${roomId}`);
        if (!active) return;

        const loadedPoints = Array.isArray(data.points)
          ? data.points.map((pt) => ({ x: Number(pt.x), y: Number(pt.y) }))
          : [];
        const loadedWalls = Array.isArray(data.walls) ? data.walls : [];
        const loadedIsClosed =
          loadedPoints.length >= 3 && loadedWalls.length >= loadedPoints.length;

        const loadedWallTypes = {};
        for (const wall of loadedWalls) {
          loadedWallTypes[getWallKey(wall.fromIndex, wall.toIndex)] =
            wall.type || "plain";
        }

        const loadedAmenities = Array.isArray(data.amenities)
          ? data.amenities
              .filter((item) => item && typeof item === "object")
              .map((item) => ({
                type: item.type,
                x: Number(item.x),
                y: Number(item.y),
                rotation: Number(item.rotation || 0),
                status: item.status || "working",
              }))
          : [];

        // Work in local coordinates, keeping distant and negative floor positions
        // editable without allocating a canvas the size of the entire hotel.
        origin.current = {
          x: Math.floor(Math.min(...loadedPoints.map(p => p.x))) - 1,
          y: Math.floor(Math.min(...loadedPoints.map(p => p.y))) - 1,
        };
        for (const p of [...loadedPoints,...loadedAmenities]) {
          p.x -= origin.current.x;
          p.y -= origin.current.y;
        }
        setRoomName(data.name || "");
        setBuildingId(data.buildingId || "main");
        setFloor(data.floor !== undefined ? String(data.floor) : "1");
        setHistory({
          past: [],
          present: {
            points: loadedPoints,
            isClosed: loadedIsClosed,
            wallTypes: loadedWallTypes,
            amenities: loadedAmenities,
          },
          future: [],
        });
        setSelectedIndex(null);
        setSelectedWallIndex(null);
        setSelectedAmenityIndex(null);
        setEditingWallIndex(null);
      } catch (err) {
        if (active) {
          const msg = getApiErrorMessage(err, "Could not load room.");
          setInputError(msg);
          showError(msg);
        }
      } finally {
        if (active) {
          setIsLoadingRoom(false);
        }
      }
    }

    loadRoom();
    return () => {
      active = false;
    };
  }, [roomId]);

  useEffect(() => {
    if (editingWallIndex !== null && lengthInputRef.current) {
      lengthInputRef.current.focus();
      lengthInputRef.current.select();
    }
  }, [editingWallIndex]);

  function commitShape(nextPresent) {
    setInputError("");
    setSaveStatus("");
    setHistory((prev) => ({
      past: [...prev.past, prev.present],
      present: nextPresent,
      future: [],
    }));
  }

  function handleUndo() {
    setEditingWallIndex(null);
    setSelectedWallIndex(null);
    setInputError("");
    setSaveStatus("");
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      setSelectedIndex((sel) =>
        sel !== null && sel < previous.points.length ? sel : null,
      );
      setSelectedAmenityIndex((sel) =>
        sel !== null && sel < previous.amenities.length ? sel : null,
      );
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }

  function handleRedo() {
    setEditingWallIndex(null);
    setSelectedWallIndex(null);
    setInputError("");
    setSaveStatus("");
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      setSelectedIndex((sel) =>
        sel !== null && sel < next.points.length ? sel : null,
      );
      setSelectedAmenityIndex((sel) =>
        sel !== null && sel < next.amenities.length ? sel : null,
      );
      return {
        past: [...prev.past, prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }

  useEffect(() => {
    function handleKeyDown(event) {
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        handleRedo();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function toMetersPoint(px, py) {
    const rawX = px / pixelsPerMeter;
    const rawY = py / pixelsPerMeter;
    if (!snapToGrid) {
      return { x: rawX, y: rawY };
    }
    return {
      x: clamp(snapMeters(rawX,snapToGrid), 0, stageSize.width / pixelsPerMeter),
      y: clamp(snapMeters(rawY,snapToGrid), 0, stageSize.height / pixelsPerMeter),
    };
  }

  function handleFloorPlanUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        setBgImage(img);
        showSuccess("Floor plan image loaded. Use 'Set scale' to calibrate.");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  function handleApplyScale(event) {
    event.preventDefault();
    if (scalePoints.length !== 2) return;
    const realMeters = Number.parseFloat(scaleDistanceMeters);
    if (!Number.isFinite(realMeters) || realMeters <= 0) {
      showError("Enter a distance greater than 0 meters.");
      return;
    }

    const pxDist = Math.hypot(
      scalePoints[1].x - scalePoints[0].x,
      scalePoints[1].y - scalePoints[0].y,
    );
    if (pxDist < 5) {
      showError("Pick two points further apart on the image.");
      return;
    }

    const nextScale = pxDist / realMeters;
    setPixelsPerMeter(nextScale);
    setScaleMode(false);
    setScalePoints([]);
    setScaleDistanceMeters("");
    showSuccess(`Scale set: 1 m = ${nextScale.toFixed(1)} px.`);
  }

  function handleStageMouseDown() {
    if (editingWallIndex !== null || selectedWallIndex !== null) {
      suppressNextStageClickRef.current = true;
      setSelectedWallIndex(null);
    }
  }

  function handleStageClick(event) {
    if (event.evt && event.evt.button !== undefined && event.evt.button !== 0) {
      return;
    }

    if (suppressNextStageClickRef.current) {
      suppressNextStageClickRef.current = false;
      return;
    }

    if (editingWallIndex !== null) {
      return;
    }

    const stage = event.target.getStage();
    if (!stage || event.target !== stage) {
      return;
    }

    const pointer = stage.getPointerPosition();
    if (!pointer) {
      return;
    }

    if (scaleMode) {
      setScalePoints((prev) => {
        if (prev.length >= 2) {
          return [{ x: pointer.x, y: pointer.y }];
        }
        return [...prev, { x: pointer.x, y: pointer.y }];
      });
      return;
    }

    if (isClosed) return;
    const nextPoint = toMetersPoint(pointer.x, pointer.y);
    const nextPoints = [...points, nextPoint];
    commitShape({
      ...history.present,
      points: nextPoints,
    });
    setSelectedIndex(nextPoints.length - 1);
    setSelectedAmenityIndex(null);
  }

  function updateLivePoint(index, px, py) {
    const nextCoord = toMetersPoint(px, py);
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        points: prev.present.points.map((pt, i) => (i === index ? nextCoord : pt)),
      },
    }));
  }

  function handleDragStart(index, event) {
    event.cancelBubble = true;
    setEditingWallIndex(null);
    setSelectedWallIndex(null);
    setSelectedAmenityIndex(null);
    setInputError("");
    setSaveStatus("");
    setSelectedIndex(index);
    dragStartShapeRef.current = history.present;
  }

  function handleDragEnd(index, event) {
    const { x, y } = event.target.position();
    const finalCoord = toMetersPoint(x, y);
    const startShape = dragStartShapeRef.current;
    dragStartShapeRef.current = null;

    if (!startShape) return;

    const finalPoints = startShape.points.map((pt, i) =>
      i === index ? finalCoord : pt,
    );

    if (pointsDiffer(startShape.points, finalPoints)) {
      setHistory((prev) => ({
        past: [...prev.past, startShape],
        present: { ...startShape, points: finalPoints },
        future: [],
      }));
    }
  }

  function handleCloseShape() {
    if (points.length >= 3 && !isClosed) {
      setEditingWallIndex(null);
      setSelectedWallIndex(null);
      commitShape({ ...history.present, isClosed: true });
    }
  }

  function handleDeleteSelected() {
    if (selectedIndex === null) return;
    setEditingWallIndex(null);
    setSelectedWallIndex(null);

    const nextPoints = points.filter((_, index) => index !== selectedIndex);
    commitShape({
      ...history.present,
      points: nextPoints,
      isClosed: nextPoints.length < 3 ? false : isClosed,
      wallTypes: remapWallTypesAfterPointDelete(wallTypes, selectedIndex),
    });
    setSelectedIndex(null);
  }

  function handleClear() {
    if (points.length === 0 && amenities.length === 0) return;
    setEditingWallIndex(null);
    setSelectedWallIndex(null);
    setSelectedAmenityIndex(null);
    setInputError("");
    commitShape(INITIAL_SHAPE);
    setSelectedIndex(null);
  }

  function handleStartNewRoom() {
    origin.current = {x:0,y:0};
    setRoomName("");
    setFloor("1");
    setHistory({ past: [], present: INITIAL_SHAPE, future: [] });
    setSelectedIndex(null);
    setSelectedWallIndex(null);
    setSelectedAmenityIndex(null);
    setEditingWallIndex(null);
    setInputError("");
    setSaveStatus("");
    navigate("/super-admin/hotel-builder?tab=room&building=" + buildingId);
  }

  function handleWallTypeChange(wall, nextType) {
    const key = getWallKey(wall.startIndex, wall.endIndex);
    commitShape({
      ...history.present,
      wallTypes: {
        ...wallTypes,
        [key]: nextType,
      },
    });
    setSelectedWallIndex(null);
  }

  function handleAmenityDrop(event) {
    event.preventDefault();
    const amenityType = event.dataTransfer.getData("application/x-amenity");
    if (!amenityType || !AMENITY_CATALOG.some((item) => item.type === amenityType)) {
      return;
    }

    const rect = canvasWrapRef.current?.getBoundingClientRect();
    if (!rect) return;

    const dropPoint = toMetersPoint(
      event.clientX - rect.left,
      event.clientY - rect.top,
    );

    if (points.length < 3 || !isPointInPolygon(dropPoint, points)) {
      const msg = "Drop inside the room polygon.";
      setInputError(msg);
      showError(msg);
      return;
    }

    if (isOverlappingAmenity(dropPoint, amenities)) {
      const msg = "Cannot overlap another amenity.";
      setInputError(msg);
      showError(msg);
      return;
    }

    const nextAmenities = [
      ...amenities,
      {
        type: amenityType,
        x: dropPoint.x,
        y: dropPoint.y,
        rotation: 0,
        status: "working",
      },
    ];
    commitShape({
      ...history.present,
      amenities: nextAmenities,
    });
    setSelectedAmenityIndex(nextAmenities.length - 1);
    setSelectedWallIndex(null);
    setSelectedIndex(null);
  }

  function handleAmenityDragStart(index, event) {
    event.cancelBubble = true;
    setEditingWallIndex(null);
    setSelectedWallIndex(null);
    setSelectedIndex(null);
    setSelectedAmenityIndex(index);
    setInputError("");
    setSaveStatus("");
    dragStartShapeRef.current = history.present;
  }

  function handleAmenityDragEnd(index, event) {
    const { x, y } = event.target.position();
    const targetMeters = toMetersPoint(x, y);
    const startShape = dragStartShapeRef.current;
    dragStartShapeRef.current = null;

    if (!startShape) return;

    const original = startShape.amenities[index];
    if (!original) return;

    if (!isPointInPolygon(targetMeters, startShape.points)) {
      event.target.position({
        x: original.x * pixelsPerMeter,
        y: original.y * pixelsPerMeter,
      });
      const msg = "Keep amenity inside the room.";
      setInputError(msg);
      showError(msg);
      return;
    }

    if (isOverlappingAmenity(targetMeters, startShape.amenities, index)) {
      event.target.position({
        x: original.x * pixelsPerMeter,
        y: original.y * pixelsPerMeter,
      });
      const msg = "Cannot overlap another amenity.";
      setInputError(msg);
      showError(msg);
      return;
    }

    if (
      Math.hypot(targetMeters.x - original.x, targetMeters.y - original.y) > 1e-6
    ) {
      const nextAmenities = startShape.amenities.map((item, i) =>
        i === index ? { ...item, x: targetMeters.x, y: targetMeters.y } : item,
      );
      commitShape({
        ...startShape,
        amenities: nextAmenities,
      });
    }
  }

  function updateSelectedAmenity(patch) {
    if (selectedAmenityIndex === null) return;
    const nextAmenities = amenities.map((item, index) =>
      index === selectedAmenityIndex ? { ...item, ...patch } : item,
    );
    commitShape({
      ...history.present,
      amenities: nextAmenities,
    });
  }

  function handleDeleteSelectedAmenity() {
    if (selectedAmenityIndex === null) return;
    const nextAmenities = amenities.filter(
      (_, index) => index !== selectedAmenityIndex,
    );
    commitShape({
      ...history.present,
      amenities: nextAmenities,
    });
    setSelectedAmenityIndex(null);
  }

  async function handleSave() {
    if (!isAdmin) {
      const msg = "Only admin can save rooms.";
      setInputError(msg);
      showError(msg);
      return;
    }

    if (!validation.valid || isSaving) {
      return;
    }

    const outside = amenities.find(a => !isPointInPolygon(a, points));
    if (outside) {
      setInputError("Move " + outside.type + " inside the room before saving.");
      return;
    }
    const trimmedName = roomName.trim();
    if (!trimmedName) {
      const msg = "Room name is required.";
      setInputError(msg);
      showError(msg);
      nameInputRef.current?.focus();
      return;
    }

    const numericFloor = Number(floor);
    if (floor === "" || !Number.isFinite(numericFloor)) {
      const msg = "Floor must be a valid number.";
      setInputError(msg);
      showError(msg);
      return;
    }

    const payload = {
      name: trimmedName,
      buildingId,
      floor: numericFloor,
      points: points.map(({ x, y }) => ({ x: x + origin.current.x, y: y + origin.current.y })),
      walls: walls.map((wall) => ({
        fromIndex: wall.startIndex,
        toIndex: wall.endIndex,
        length: Number(wall.lengthMeters.toFixed(4)),
        type: wall.type || "plain",
      })),
      amenities: amenities.map((item) => ({
        type: item.type,
        x: item.x + origin.current.x,
        y: item.y + origin.current.y,
        rotation: item.rotation || 0,
        status: item.status || "working",
      })),
    };

    try {
      setIsSaving(true);
      setInputError("");
      setSaveStatus("");

      const response = roomId
        ? await api.put(`/api/rooms/${roomId}`, payload)
        : await api.post("/api/rooms", payload);

      const savedRoom = response.data;
      const msg = `Saved "${savedRoom.name}" (Floor ${savedRoom.floor}).`;
      setSaveStatus(msg);
      showSuccess(msg);

      if (!roomId && savedRoom?._id) {
        navigate(`/super-admin/hotel-builder?roomId=${savedRoom._id}`, { replace: true });
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, "Failed to save room.");
      setInputError(msg);
      showError(msg);
    } finally {
      setIsSaving(false);
    }
  }

  function openWallEditor(wall) {
    const formatted = metersToDisplay(wall.lengthMeters, unit).toFixed(2);
    skipBlurCommitRef.current = false;
    setInputError("");
    setSelectedWallIndex(null);
    setEditingWallIndex(wall.index);
    setDraftLength(formatted);
    setInitialDraftLength(formatted);
  }

  function applyWallLength(wallIndex, rawValue) {
    const wall = walls.find((item) => item.index === wallIndex);
    if (!wall) {
      setEditingWallIndex(null);
      return;
    }

    const parsed = Number.parseFloat(rawValue);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setInputError("Wall length must be greater than 0.");
      setEditingWallIndex(null);
      return;
    }

    const newLengthMeters = displayToMeters(parsed, unit);
    if (Math.abs(newLengthMeters - wall.lengthMeters) < 1e-6) {
      setEditingWallIndex(null);
      return;
    }

    const updatedPoints = resizeWall(
      points,
      wall.startIndex,
      wall.endIndex,
      newLengthMeters,
    );
    commitShape({
      ...history.present,
      points: updatedPoints,
    });
    setSelectedIndex(wall.endIndex);
    setEditingWallIndex(null);
  }

  function handleLengthSubmit(event) {
    event.preventDefault();
    if (editingWallIndex === null) return;
    skipBlurCommitRef.current = true;
    applyWallLength(editingWallIndex, draftLength);
  }

  function handleLengthBlur() {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    if (editingWallIndex === null) return;
    if (draftLength.trim() === initialDraftLength) {
      setEditingWallIndex(null);
      return;
    }
    applyWallLength(editingWallIndex, draftLength);
  }

  function handleLengthKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      skipBlurCommitRef.current = true;
      setEditingWallIndex(null);
    }
  }

  const flatPointsPx = points.flatMap((point) => [
    point.x * pixelsPerMeter,
    point.y * pixelsPerMeter,
  ]);

  let bgPlacement = null;
  if (bgImage) {
    const availW = Math.max(240, stageSize.width - 40);
    const availH = Math.max(240, stageSize.height - 40);
    const ratio = Math.min(availW / bgImage.width, availH / bgImage.height, 1);
    const drawW = bgImage.width * ratio;
    const drawH = bgImage.height * ratio;
    bgPlacement = {
      x: 20 + (availW - drawW) / 2,
      y: 20 + (availH - drawH) / 2,
      width: drawW,
      height: drawH,
    };
  }

  const cell = (snapToGrid || .5)*pixelsPerMeter;
  const gridStep = cell*Math.max(1,Math.ceil(8/cell));
  const verticalLines = [];
  for (let x = 0; x <= stageSize.width; x += gridStep) {
    const isMajor = Math.abs(x/pixelsPerMeter - Math.round(x/pixelsPerMeter)) < 1e-6;
    verticalLines.push(
      <Line
        key={`v-${x}`}
        points={[x, 0, x, stageSize.height]}
        stroke={isMajor ? "#cbd5e1" : "#e2e8f0"}
        strokeWidth={isMajor ? 1 : 0.75}
      />,
    );
  }

  const horizontalLines = [];
  for (let y = 0; y <= stageSize.height; y += gridStep) {
    const isMajor = Math.abs(y/pixelsPerMeter - Math.round(y/pixelsPerMeter)) < 1e-6;
    horizontalLines.push(
      <Line
        key={`h-${y}`}
        points={[0, y, stageSize.width, y]}
        stroke={isMajor ? "#cbd5e1" : "#e2e8f0"}
        strokeWidth={isMajor ? 1 : 0.75}
      />,
    );
  }

  const editingWall =
    editingWallIndex !== null
      ? walls.find((w) => w.index === editingWallIndex) || null
      : null;

  const selectedWall =
    selectedWallIndex !== null
      ? walls.find((w) => w.index === selectedWallIndex) || null
      : null;

  const selectedAmenity =
    selectedAmenityIndex !== null ? amenities[selectedAmenityIndex] || null : null;

  return (
    <div className="room-editor">
      <header className="editor-toolbar">
        <div className="editor-toolbar-group">
          <NavLinks />
          {roomId && (
            <>
              <Link to={`/room-3d/${roomId}`} className="editor-link editor-link-3d">
                View 3D
              </Link>
              <button
                type="button"
                className="editor-btn"
                onClick={handleStartNewRoom}
              >
                + New
              </button>
            </>
          )}
          <input
            ref={nameInputRef}
            type="text"
            className="editor-text-input"
            aria-label="Room name"
            placeholder="Room name"
            value={roomName}
            onChange={(e) => {
              setRoomName(e.target.value);
              setInputError("");
              setSaveStatus("");
            }}
          />
          <BuildingSelect value={buildingId} onChange={setBuildingId} disabled={isLoadingRoom}/>
          <label className="editor-floor-field">
            <span>Floor</span>
            <input
              type="number"
              step="1"
              className="editor-floor-input"
              aria-label="Floor"
              value={floor}
              onChange={(e) => {
                setFloor(e.target.value);
                setInputError("");
                setSaveStatus("");
              }}
            />
          </label>
          <span className="editor-stat">{points.length} pts</span>
          <span className="editor-stat" data-testid="perimeter-value">
            Perimeter: {formatLength(perimeterMeters, unit)}
          </span>
          <span className="editor-stat" data-testid="area-value">
            Area: {formatArea(areaSqMeters, unit)}
          </span>
        </div>

        <div className="editor-toolbar-group">
          <AuthBar />
          <div className="unit-toggle" role="group" aria-label="Measurement unit">
            <button
              type="button"
              className={`unit-btn ${unit === "m" ? "is-active" : ""}`}
              onClick={() => {
                setEditingWallIndex(null);
                setUnit("m");
              }}
            >
              m
            </button>
            <button
              type="button"
              className={`unit-btn ${unit === "ft" ? "is-active" : ""}`}
              onClick={() => {
                setEditingWallIndex(null);
                setUnit("ft");
              }}
            >
              ft
            </button>
          </div>

          <button
            type="button"
            className="editor-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Upload floor plan
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleFloorPlanUpload}
          />
          {bgImage && (
            <label className="editor-floor-field" title="Floor plan opacity">
              <span>Opacity</span>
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
          <button
            type="button"
            className={`editor-btn ${scaleMode ? "editor-btn-active" : ""}`}
            onClick={() => {
              setScaleMode((prev) => !prev);
              setScalePoints([]);
              setScaleDistanceMeters("");
            }}
          >
            {scaleMode ? "Cancel scale" : "Set scale"}
          </button>
          {bgImage && (
            <button
              type="button"
              className="editor-btn"
              onClick={() => {
                setBgImage(null);
                setPixelsPerMeter(PIXELS_PER_METER);
              }}
            >
              Clear image
            </button>
          )}
          <SnapControl value={snapToGrid} onChange={setSnapToGrid}/>

          <button
            type="button"
            className="editor-btn"
            onClick={handleUndo}
            disabled={history.past.length === 0}
          >
            Undo
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={handleRedo}
            disabled={history.future.length === 0}
          >
            Redo
          </button>

          <button
            type="button"
            className="editor-btn editor-btn-primary"
            onClick={handleCloseShape}
            disabled={points.length < 3 || isClosed}
          >
            Close shape
          </button>
          <button
            type="button"
            className="editor-btn"
            onClick={handleDeleteSelected}
            disabled={selectedIndex === null}
          >
            Delete selected point
          </button>
          <button
            type="button"
            className="editor-btn editor-btn-danger"
            onClick={handleClear}
            disabled={points.length === 0 && amenities.length === 0}
          >
            Clear
          </button>
          <button
            type="button"
            className="editor-btn editor-btn-save"
            onClick={handleSave}
            disabled={!validation.valid || isSaving || isLoadingRoom || !isAdmin}
            title={
              !isAdmin
                ? "Only admin can save rooms"
                : validation.valid
                  ? "Save room to database"
                  : validation.message
            }
          >
            {isSaving ? "Saving…" : isAdmin ? "Save" : "Save (Admin)"}
          </button>
        </div>
      </header>

      {(isLoadingRoom ||
        inputError ||
        !validation.valid ||
        !isAdmin ||
        saveStatus ||
        scaleMode) && (
        <div className="editor-feedback-wrap">
          {isLoadingRoom && (
            <div className="editor-info-banner" role="status">
              Loading room…
            </div>
          )}
          {!isLoadingRoom && !isAdmin && (
            <div className="editor-info-banner" role="status">
              Read-only mode: sign in as admin to create or save rooms.
            </div>
          )}
          {!isLoadingRoom && (inputError || !validation.valid) && (
            <div className="editor-error-banner" role="alert">
              {inputError || validation.message}
            </div>
          )}
          {!isLoadingRoom && validation.valid && !inputError && saveStatus && (
            <div className="editor-success-banner" role="status">
              {saveStatus}
            </div>
          )}
          {scaleMode && (
            <div className="editor-info-banner scale-banner" role="status">
              {scalePoints.length < 2 ? (
                <span>
                  Set scale: click 2 points on the floor plan ({scalePoints.length}/2).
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
        </div>
      )}

      <aside className="amenity-palette" aria-label="Amenity palette">
        <div className="palette-heading">Amenities (drag inside room)</div>
        <div className="palette-grid">
          {AMENITY_CATALOG.map((item) => (
            <div
              key={item.type}
              className="palette-item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData("application/x-amenity", item.type);
                e.dataTransfer.effectAllowed = "copy";
              }}
              title={`Drag ${item.type} into the room`}
            >
              <span
                className="palette-icon"
                style={{ borderColor: item.color }}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="palette-label">{item.type}</span>
            </div>
          ))}
        </div>

        {selectedAmenity && (
          <div className="amenity-inspector">
            <div className="inspector-title">
              Selected: {selectedAmenity.type}
            </div>
            <label className="inspector-field">
              <span>Status</span>
              <select
                value={selectedAmenity.status}
                onChange={(e) =>
                  updateSelectedAmenity({ status: e.target.value })
                }
              >
                {AMENITY_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="inspector-row">
              <span>Rotate ({selectedAmenity.rotation || 0}°)</span>
              <div className="inspector-btn-group">
                <button
                  type="button"
                  className="editor-btn"
                  onClick={() =>
                    updateSelectedAmenity({
                      rotation: ((selectedAmenity.rotation || 0) - 45 + 360) % 360,
                    })
                  }
                >
                  -45°
                </button>
                <button
                  type="button"
                  className="editor-btn"
                  onClick={() =>
                    updateSelectedAmenity({
                      rotation: ((selectedAmenity.rotation || 0) + 45) % 360,
                    })
                  }
                >
                  +45°
                </button>
              </div>
            </div>
            <button
              type="button"
              className="editor-btn editor-btn-danger"
              onClick={handleDeleteSelectedAmenity}
            >
              Remove amenity
            </button>
          </div>
        )}
      </aside>

      <aside className="wall-legend" aria-label="Wall type legend">
        <div className="legend-title">Wall Types (click a wall to tag)</div>
        <div className="legend-items">
          {WALL_TYPE_OPTIONS.map((item) => (
            <span key={item.type} className="legend-item">
              <span
                className="legend-swatch"
                style={{ backgroundColor: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      </aside>

      <div className="room-canvas-pane" ref={paneRef}>
      <div style={{position:"relative",width:stageSize.width,height:stageSize.height}}>
      <div
        ref={canvasWrapRef}
        className="editor-canvas-wrap"
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDrop={handleAmenityDrop}
      >
        <Stage
          width={stageSize.width}
          height={stageSize.height}
          onMouseDown={handleStageMouseDown}
          onTouchStart={handleStageMouseDown}
          onClick={handleStageClick}
          onTap={handleStageClick}
          style={{ background: "#f8fafc", cursor: "crosshair", display: "block" }}
        >
          <Layer listening={false}>
            {bgImage && bgPlacement && (
              <KonvaImage
                image={bgImage}
                x={bgPlacement.x}
                y={bgPlacement.y}
                width={bgPlacement.width}
                height={bgPlacement.height}
                opacity={bgOpacity}
              />
            )}
            {verticalLines}
            {horizontalLines}
          </Layer>

          <Layer>
            {isClosed && points.length >= 3 && (
              <Line
                points={flatPointsPx}
                closed
                fill={
                  validation.valid
                    ? "rgba(37, 99, 235, 0.08)"
                    : "rgba(220, 38, 38, 0.10)"
                }
                strokeWidth={0}
                listening={false}
              />
            )}

            {walls.map((wall) => {
              const isInvalidWall = invalidWallSet.has(wall.index);
              const isSelectedWall = selectedWallIndex === wall.index;
              const wallColor = isInvalidWall
                ? "#dc2626"
                : getWallColor(wall.type);

              return (
                <Line
                  key={`wall-seg-${wall.startIndex}-${wall.endIndex}`}
                  points={[
                    wall.start.x * pixelsPerMeter,
                    wall.start.y * pixelsPerMeter,
                    wall.end.x * pixelsPerMeter,
                    wall.end.y * pixelsPerMeter,
                  ]}
                  stroke={wallColor}
                  strokeWidth={isInvalidWall || isSelectedWall ? 5 : 3.5}
                  dash={wall.type === "door" ? [10, 6] : undefined}
                  hitStrokeWidth={16}
                  lineCap="round"
                  lineJoin="round"
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "pointer";
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "crosshair";
                  }}
                  onClick={(e) => {
                    e.cancelBubble = true;
                    setEditingWallIndex(null);
                    setSelectedAmenityIndex(null);
                    setSelectedWallIndex(wall.index);
                  }}
                  onTap={(e) => {
                    e.cancelBubble = true;
                    setEditingWallIndex(null);
                    setSelectedAmenityIndex(null);
                    setSelectedWallIndex(wall.index);
                  }}
                />
              );
            })}

            {amenities.map((amenity, index) => {
              const meta = getAmenityMeta(amenity.type);
              const isSelected = index === selectedAmenityIndex;
              const statusColor = getAmenityStatusColor(amenity.status);

              return (
                <Group
                  key={`amenity-${index}-${amenity.type}`}
                  x={amenity.x * pixelsPerMeter}
                  y={amenity.y * pixelsPerMeter}
                  rotation={amenity.rotation || 0}
                  draggable
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "grab";
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "crosshair";
                  }}
                  onClick={(e) => {
                    e.cancelBubble = true;
                    setEditingWallIndex(null);
                    setSelectedWallIndex(null);
                    setSelectedIndex(null);
                    setSelectedAmenityIndex(index);
                  }}
                  onTap={(e) => {
                    e.cancelBubble = true;
                    setEditingWallIndex(null);
                    setSelectedWallIndex(null);
                    setSelectedIndex(null);
                    setSelectedAmenityIndex(index);
                  }}
                  onDragStart={(e) => handleAmenityDragStart(index, e)}
                  onDragEnd={(e) => handleAmenityDragEnd(index, e)}
                >
                  <Rect
                    width={34}
                    height={34}
                    offsetX={17}
                    offsetY={17}
                    cornerRadius={8}
                    fill="#ffffff"
                    stroke={isSelected ? "#ef4444" : meta.color}
                    strokeWidth={isSelected ? 3 : 2}
                    shadowBlur={4}
                    shadowColor="rgba(15, 23, 42, 0.2)"
                  />
                  <Text
                    text={meta.icon}
                    fontSize={16}
                    width={34}
                    height={34}
                    offsetX={17}
                    offsetY={17}
                    align="center"
                    verticalAlign="middle"
                    listening={false}
                  />
                  <Circle
                    x={12}
                    y={-12}
                    radius={4}
                    fill={statusColor}
                    stroke="#ffffff"
                    strokeWidth={1}
                    listening={false}
                  />
                </Group>
              );
            })}

            {points.map((point, index) => {
              const isSelected = index === selectedIndex;
              const isDuplicate = duplicatePointSet.has(index);
              const fillColor = isDuplicate
                ? "#dc2626"
                : isSelected
                  ? "#ef4444"
                  : index === 0
                    ? "#10b981"
                    : "#2563eb";

              return (
                <Circle
                  key={index}
                  x={point.x * pixelsPerMeter}
                  y={point.y * pixelsPerMeter}
                  radius={isSelected ? 7 : 6}
                  fill={fillColor}
                  stroke="#ffffff"
                  strokeWidth={2}
                  hitStrokeWidth={12}
                  draggable
                  dragBoundFunc={(pos) => {
                    const snapStepPx = snapToGrid * pixelsPerMeter;
                    const rawX = snapToGrid
                      ? Math.round(pos.x / snapStepPx) * snapStepPx
                      : pos.x;
                    const rawY = snapToGrid
                      ? Math.round(pos.y / snapStepPx) * snapStepPx
                      : pos.y;
                    return {
                      x: clamp(rawX, 0, stageSize.width),
                      y: clamp(rawY, 0, stageSize.height),
                    };
                  }}
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "grab";
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) stage.container().style.cursor = "crosshair";
                  }}
                  onClick={(e) => {
                    e.cancelBubble = true;
                    setSelectedWallIndex(null);
                    setSelectedAmenityIndex(null);
                    setSelectedIndex(index);
                  }}
                  onTap={(e) => {
                    e.cancelBubble = true;
                    setSelectedWallIndex(null);
                    setSelectedAmenityIndex(null);
                    setSelectedIndex(index);
                  }}
                  onDragStart={(e) => handleDragStart(index, e)}
                  onDragMove={(e) => {
                    const { x, y } = e.target.position();
                    updateLivePoint(index, x, y);
                  }}
                  onDragEnd={(e) => handleDragEnd(index, e)}
                />
              );
            })}

            {scaleMode && scalePoints.length === 2 && (
              <Line
                points={[
                  scalePoints[0].x,
                  scalePoints[0].y,
                  scalePoints[1].x,
                  scalePoints[1].y,
                ]}
                stroke="#0284c7"
                strokeWidth={2.5}
                dash={[6, 4]}
                listening={false}
              />
            )}
            {scaleMode &&
              scalePoints.map((pt, idx) => (
                <Circle
                  key={`scale-pt-${idx}`}
                  x={pt.x}
                  y={pt.y}
                  radius={6}
                  fill="#0284c7"
                  stroke="#ffffff"
                  strokeWidth={2}
                  listening={false}
                />
              ))}
          </Layer>
        </Stage>
      </div>

      <div className="wall-labels-layer" aria-label="Wall controls">
        {walls.map((wall) => {
          if (
            (editingWall && editingWall.index === wall.index) ||
            (selectedWall && selectedWall.index === wall.index)
          ) {
            return null;
          }

          const isInvalidWall = invalidWallSet.has(wall.index);

          return (
            <button
              key={`wall-${wall.startIndex}-${wall.endIndex}`}
              type="button"
              className={`wall-label-btn ${isInvalidWall ? "wall-label-btn-invalid" : ""}`}
              style={{
                left: `${clamp(wall.midPx.x, 48, stageSize.width - 48)}px`,
                top: `${clamp(wall.midPx.y, 24, stageSize.height - 24)}px`,
              }}
              onClick={() => openWallEditor(wall)}
              title="Click label to edit wall length, or click wall line to change wall type"
            >
              <span
                className="wall-label-dot"
                style={{
                  backgroundColor: isInvalidWall
                    ? "#dc2626"
                    : getWallColor(wall.type),
                }}
              />
              {formatLength(wall.lengthMeters, unit)}
            </button>
          );
        })}

        {editingWall && (
          <form
            className="wall-length-form"
            style={{
              left: `${clamp(editingWall.midPx.x, 80, stageSize.width - 80)}px`,
              top: `${clamp(editingWall.midPx.y, 24, stageSize.height - 28)}px`,
            }}
            onSubmit={handleLengthSubmit}
          >
            <input
              ref={lengthInputRef}
              type="number"
              step="any"
              min="0.01"
              className="wall-length-input"
              aria-label={`Wall length in ${unit}`}
              value={draftLength}
              onChange={(e) => setDraftLength(e.target.value)}
              onBlur={handleLengthBlur}
              onKeyDown={handleLengthKeyDown}
            />
            <span className="wall-length-unit">{unit}</span>
          </form>
        )}

        {selectedWall && (
          <div
            className="wall-type-popover"
            style={{
              left: `${clamp(selectedWall.midPx.x, 110, stageSize.width - 110)}px`,
              top: `${clamp(selectedWall.midPx.y, 24, stageSize.height - 32)}px`,
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <span
              className="wall-label-dot"
              style={{ backgroundColor: getWallColor(selectedWall.type) }}
            />
            <select
              className="wall-type-select"
              aria-label="Wall type"
              value={selectedWall.type}
              onChange={(e) => handleWallTypeChange(selectedWall, e.target.value)}
            >
              {WALL_TYPE_OPTIONS.map((option) => (
                <option key={option.type} value={option.type}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="wall-popover-close"
              aria-label="Close wall type menu"
              onClick={() => setSelectedWallIndex(null)}
            >
              ×
            </button>
          </div>
        )}
      </div>
      </div>
      </div>
    </div>
  );
}
