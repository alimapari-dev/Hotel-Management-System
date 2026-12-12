import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import ConnectionStatus from "./components/ConnectionStatus.jsx";
import { ToastProvider } from "./components/ToastProvider.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Dining from "./pages/Dining.jsx";
import FloorPlanImport from "./pages/FloorPlanImport.jsx";
import FrontDesk from "./pages/FrontDesk.jsx";
import GuestView from "./pages/GuestView.jsx";
import HotelMapEditor from "./pages/HotelMapEditor.jsx";
import IssueCatalogAdmin from "./pages/IssueCatalogAdmin.jsx";
import Kitchen from "./pages/Kitchen.jsx";
import Login from "./pages/Login.jsx";
import Room3D from "./pages/Room3D.jsx";
import RoomEditor from "./pages/RoomEditor.jsx";
import Rooms from "./pages/Rooms.jsx";
import SuperAdmin from "./pages/SuperAdmin.jsx";
import Tasks from "./pages/Tasks.jsx";
import { AuthProvider } from "./utils/auth.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <ToastProvider>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<ConnectionStatus />} />
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/super-admin" element={<SuperAdmin />} />
          <Route path="/import" element={<FloorPlanImport />} />
          <Route path="/map-editor" element={<HotelMapEditor />} />
          <Route path="/rooms" element={<Rooms />} />
          <Route path="/room-editor" element={<RoomEditor />} />
          <Route path="/room-editor/:id" element={<RoomEditor />} />
          <Route path="/room-3d" element={<Room3D />} />
          <Route path="/room-3d/:id" element={<Room3D />} />
          <Route path="/catalog" element={<IssueCatalogAdmin />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/frontdesk" element={<FrontDesk />} />
          <Route path="/kitchen" element={<Kitchen />} />
          <Route path="/guest" element={<GuestView />} />
          <Route path="/dining" element={<Dining />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </ToastProvider>,
);
