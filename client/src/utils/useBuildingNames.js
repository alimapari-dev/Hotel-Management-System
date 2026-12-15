import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";

// A building prefix disambiguates matching room numbers without renaming rooms.
// Staff without map access can continue to use their permitted operations.
export function useBuildingNames() {
  const [names, setNames] = useState(new Map());
  const reloadNames = useCallback(async () => {
    try {
      const { data } = await api.get("/api/rooms/buildings");
      setNames(new Map(data.map(b => [b._id,b.name])));
    } catch {
      setNames(new Map());
    }
  }, []);
  useEffect(() => { reloadNames(); }, [reloadNames]);
  const prefix = useCallback(room => {
    const name = room && names.size > 1 && names.get(room.buildingId || "main");
    return name ? name + " · " : "";
  }, [names]);
  return { prefix, reloadNames };
}
