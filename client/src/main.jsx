import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import ConnectionStatus from "./components/ConnectionStatus.jsx";
import { ToastProvider } from "./components/ToastProvider.jsx";
import { AuthProvider } from "./utils/auth.jsx";
import "./styles.css";

function loadPage(importPage) {
  return lazy(() => importPage().catch((error) => {
    console.error("Page import failed", error);
    return { default: PageLoadError };
  }));
}

function PageLoadError() {
  return (
    <main role="alert">
      <h1>This page couldn’t load</h1>
      <p>Refresh to retry loading its files.</p>
      <button onClick={() => window.location.reload()}>Refresh</button>{" "}
      <a href="/">Return home</a>
    </main>
  );
}

const Dashboard = loadPage(() => import("./pages/Dashboard.jsx"));
const Dining = loadPage(() => import("./pages/Dining.jsx"));
const FloorPlanImport = loadPage(() => import("./pages/FloorPlanImport.jsx"));
const FrontDesk = loadPage(() => import("./pages/FrontDesk.jsx"));
const GuestView = loadPage(() => import("./pages/GuestView.jsx"));
const HotelMapEditor = loadPage(() => import("./pages/HotelMapEditor.jsx"));
const IssueCatalogAdmin = loadPage(() => import("./pages/IssueCatalogAdmin.jsx"));
const Kitchen = loadPage(() => import("./pages/Kitchen.jsx"));
const Login = loadPage(() => import("./pages/Login.jsx"));
const Room3D = loadPage(() => import("./pages/Room3D.jsx"));
const RoomEditor = loadPage(() => import("./pages/RoomEditor.jsx"));
const Rooms = loadPage(() => import("./pages/Rooms.jsx"));
const SuperAdmin = loadPage(() => import("./pages/SuperAdmin.jsx"));
const Tasks = loadPage(() => import("./pages/Tasks.jsx"));

createRoot(document.getElementById("root")).render(
  <ToastProvider>
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<p role="status">Loading page…</p>}>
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
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  </ToastProvider>,
);
