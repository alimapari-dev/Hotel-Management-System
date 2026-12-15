import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import PortalLayout from "../components/PortalLayout.jsx";
import HotelMapEditor from "./HotelMapEditor.jsx";
import RoomEditor from "./RoomEditor.jsx";

export default function HotelBuilder() {
  const [searchParams] = useSearchParams();
  const hasRoomParam = Boolean(searchParams.get("roomId"));
  const [tab, setTab] = useState(hasRoomParam ? "room" : "floor");

  return (
    <PortalLayout
      panel="super_admin"
      title="Hotel Structure Builder"
      subtitle="Design hotel floors, custom room polygons, wall tags, and amenities"
      actions={
        <div className="segmented-toggle">
          <button
            type="button"
            className={tab === "floor" ? "is-active" : ""}
            onClick={() => setTab("floor")}
          >
            Full-Floor 2D/3D Map Editor
          </button>
          <button
            type="button"
            className={tab === "room" ? "is-active" : ""}
            onClick={() => setTab("room")}
          >
            Single-Room Polygon & Amenity Editor
          </button>
        </div>
      }
    >
      <div className="builder-embed">
        {tab === "floor" ? <HotelMapEditor /> : <RoomEditor />}
      </div>
    </PortalLayout>
  );
}
