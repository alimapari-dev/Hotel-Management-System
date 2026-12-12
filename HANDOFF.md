# Project Handoff — Hotel 3D Operations Map

**Workspace:** `c:\Users\Admin\Desktop\hotel-3d-setup`  
**Date:** 2026-12-11  
**Runtime verified:** Node.js `v24.19.0`, npm `11.17.0` (`engines.node >= 22.12.0`)

---

## Recent changes

### 2026-12-12 — Isolate homepage from page import failures

- `client/src/main.jsx` loads each page on navigation. A failed import now offers refresh and home links.
- In Chromium at `http://localhost:3000/`, simulating HTTP 504 for the optimized Drei module previously left home and login blank. With the change, both rendered and the 3D route showed recovery controls.
- The production build passed. With normal module requests and the API offline, home, 3D map, map editor and guest screens rendered. Windows and database-backed flows remain unverified.

### 2026-12-12 — Vite 3D dependency pre-bundling (`117b6d0`)

- Windows development reported `504 Outdated Optimize Dep` for `@react-three_drei.js` and a separate `404`.
- `client/vite.config.js` now explicitly pre-bundles `@react-three/drei`, `@react-three/fiber`, and `three` at dev-server startup. Dependency versions and the lockfile were left as they were.
- Verified on Linux with Node 24.24.0. The project-root `npm run build` passed, optimized 3D modules returned HTTP 200 on cold and cached starts, and Chromium loaded the `/room-3d`, `/map-editor`, and `/guest` page shells.
- Windows verification is pending. From the project root, restart with `npm run dev`, reload `/room-3d`, and check that `@react-three_drei.js` returns HTTP 200 in DevTools. If the `404` persists, record its request URL separately.

---

## 1. System Overview

**Hotel 3D Operations Map** is a full-stack Hotel Management System (HMS) extension for importing architectural floor plans (PDF, PNG, JPG), automatically detecting walls/rooms/corridors/room numbers, editing the 2D hotel layout with Figma-style controls, rendering the multi-floor hotel in interactive 3D, tracking live room statuses and issue timers in real time over Socket.IO, managing guest stays, and reviewing all active and completed tickets in a Super Admin view.

### How the Pieces Connect
1. **Authentication (`/login` and `/guest`)**:
   - Staff (`admin`, `frontdesk`, `housekeeping`, `maintenance`, `guest`) sign in with email and password via `POST /api/auth/login`.
   - Checked-in hotel guests sign in on `/guest` with a 6-character access code via `POST /api/auth/guest-login`.
   - Both receive a signed JWT that `client/src/utils/api.js` attaches automatically (`Authorization: Bearer <token>`) to every request.
2. **Automatic Floor Plan Import (`/import`)**:
   - Admins upload multi-page PDFs (`pdfjs-dist` renders each page and extracts vector PDF text) or PNG/JPG images, assign pages to floors, run local image processing + OCR (`sharp` + `tesseract.js`, plus optional server-side `GEMINI_API_KEY`), review flagged uncertain detections, link to existing HMS rooms, and commit to MongoDB (`POST /api/floorplans/commit`).
3. **Figma-Style 2D Map Editor (`/map-editor`) & Single-Room Editor (`/room-editor`)**:
   - Admins pan/zoom, snap to grid, undo/redo, drag rooms/corridors, drag wall midpoint handles to move walls, drag corner handles to resize room boundaries, correct labels, add doors/windows, calibrate real-world scale, and see a live 3D preview side by side.
4. **Live 3D Hotel Map (`/room-3d` & `/room-3d/:id`)**:
   - Shows the complete multi-floor hotel (with `All Floors` / `F1` / `F2` isolation controls), colors any room with at least one unresolved ticket **red**, shows live ticking timers on active tickets when clicked, and returns the room to its normal status color only when its last active ticket is resolved.
5. **Super Admin & Operations (`/super-admin`, `/dashboard`, `/frontdesk`, `/tasks`, `/catalog`)**:
   - Front Desk checks guests in/out; Staff accept/start/resolve team tasks; Super Admin views live elapsed timers for active tickets and total resolution durations for completed tickets with filters by floor, room, topic, status, and date.

---

## 2. New Features, Underlying Logic & Integration

### 1. Automatic Floor Plan Import (`FloorPlanImport.jsx`, `floorplanAnalyzer.js`, `floorplanController.js`, `floorplanRoutes.js`)

#### How PDF, PNG & JPG Upload Works
- **Client (`client/src/pages/FloorPlanImport.jsx`)**:
  - Uses `pdfjs-dist` in the browser to convert each page of an uploaded `.pdf` into a PNG canvas image **and** extract embedded PDF text items with normalized `(normX, normY)` coordinates.
  - Accepts `.png` and `.jpg` files directly, and includes a **Load 2-Floor Sample Plan** button (`GET /api/floorplans/sample`) that generates a crisp 2-floor architectural drawing for immediate testing.
  - Admins assign a floor number (`Floor 1`, `Floor 2`, etc.) to each page/image before clicking **Analyze & Detect Layout**.

#### How Local Wall, Room, Corridor & OCR Detection Works (`server/src/services/floorplanAnalyzer.js`)
1. **Image Normalization (`sharp`)**: Converts the image to grayscale and normalizes it to max `960 px` width.
2. **Text Filtering & Doorway Gap Closing (`buildWallMasks`)**:
   - Thresholds dark pixels (`gray < 160`) and keeps connected components spanning at least `22 px` (so small printed numbers like `101` or `201` are excluded from the wall mask while horizontal, vertical, and diagonal walls are preserved).
   - Scans horizontal and vertical runs (`>= 12 px` on both sides) and bridges gaps up to `60 px` (`MAX_DOOR_GAP_PX = 60`). This cleanly closes doorway openings without merging separate rooms or corridors across hallways.
3. **Exterior Flood-Fill & Region Extraction**:
   - Flood-fills from the 4 outer image borders to separate the exterior background from interior rooms/corridors.
   - Extracts every enclosed interior region (`area >= 1000 px²`).
   - Rectangular regions (`fillRatio >= 0.82`) become clean 4-point rectangles; concave/L-shaped or 5-sided regions run Moore-neighbor boundary tracing (`traceRegionContour`) + Ramer-Douglas-Peucker polygon simplification (`simplifyRDP`).
   - Long narrow regions (`aspect >= 2.5`) or regions labeled `Corridor` / `Lobby` / `Hall` are classified as `kind: "corridor"`; others are `kind: "room"`.
   - Each polygon edge is checked against the unbridged wall mask (`detectEdgeDoorOrPlain`) to automatically tag doorway openings as `door`.
4. **Room Number OCR & Uncertain Flagging (`tesseract.js`)**:
   - Checks embedded PDF text first; otherwise crops and upscales (`2x`) each room's interior and runs `tesseract.js` (`eng.traineddata` cached locally in `server/` for offline speed).
   - Optionally enhances labels if `GEMINI_API_KEY` is configured in `server/.env` (kept strictly server-side; disabled by default).
   - Any room without a readable room number or with OCR confidence `< 60` is flagged **`uncertain: true`** with a clear `uncertaintyReason` so the admin can review and fix it before generating the map.
5. **Linking to Existing HMS Rooms (`POST /api/floorplans/commit`)**:
   - Pre-matches detected rooms against existing `Room` records by name + floor and lets the admin pick **Create new room** or link to an existing HMS room (`linkedRoomId`), preserving existing `status` and `amenities` when updating linked records.

---

### 2. Figma-Style 2D Hotel Map Editor (`client/src/pages/HotelMapEditor.jsx`)

- **Pan & Zoom**: Mouse wheel zooms toward the cursor (`0.3x`–`3.5x`); **Pan** tool (or holding `Space`) pans the Konva `Stage`; `+`, `-`, and `Reset View` controls adjust the viewport.
- **Snap-to-Grid & Undo/Redo**: `0.5 m` snap toggle and `{ past, present, future }` history stack (`Ctrl+Z` / `Ctrl+Y`), committing one step per drag.
- **Direct Structure Controls**:
  - **Drag Object**: Drag any room or corridor fill polygon to move it on the floor.
  - **Move Walls**: Select a room and drag any orange midpoint circle along a wall to push/pull that wall while keeping corners connected.
  - **Resize Room Boundaries**: Drag any blue corner vertex handle (`Circle`).
  - **Add Doors / Windows**: Select **+ Door** or **+ Window** in the toolbar and click any wall segment (or edit in the right Inspector).
  - **Correct Room Labels**: Edit label, type (`room` / `corridor`), `wallHeight`, or mark uncertain detections verified in the right Inspector.
  - **Set Scale**: Click **Set Scale**, click 2 points on the floor image, and enter the real distance in meters (`pixelsPerMeter = pixelDistance / realMeters`), rescaling the floor layout accurately.
  - **Live 3D Preview & Save**: Side-by-side 3D `<Canvas>` renders directly from the same live `floorRooms` state, and **Save Floor** persists all changes to MongoDB (`POST /api/floorplans/commit`) and broadcasts `'floorplan:updated'`.

---

### 3. Active Issues in Red & Independent Ticket Timers (`RoomMesh.jsx`, `Room3D.jsx`, `Issue.js`, `issueController.js`)

- **Red Room Override (`client/src/components/RoomMesh.jsx`)**:
  - Whenever `openIssues.length > 0` on a room, `RoomMesh` overrides the normal status color with **red (`#ef4444`)**.
  - When its last active ticket is resolved (`openIssues.length === 0`), the room immediately returns to its normal status color (`ready` green, `occupied` blue, etc.) over Socket.IO.
- **Server-Persisted Ticket Timers (`server/src/models/Issue.js`, `issueController.js`)**:
  - `startedAt` is stored when `POST /api/issues` creates a ticket.
  - `resolvedAt` and `resolutionDurationMs` (`resolvedAt - startedAt`) are computed and stored on the server when `PATCH /api/issues/:id/status` marks a ticket `resolved`.
  - Refreshing the browser preserves exact elapsed and completed durations.
  - Simultaneous tickets with different issue topics (e.g., `no signal` + `no electricity`) on the same room are tracked independently; resolving only the first leaves the second active and keeps the room red.
- **3D Map Floor Isolation & Inspection (`client/src/pages/Room3D.jsx`)**:
  - Toolbar floor switcher (`All Floors`, `F1`, `F2`, ...) lets admins view the stacked multi-floor hotel or isolate a single floor.
  - Uses actual floor `(x, y)` layout coordinates when rooms do not overlap (so 2D edits appear 1-to-1 in 3D), with automatic fallback grid spacing if rooms overlap.
  - Clicking a room displays its **Active Tickets** with each issue topic, status, live ticking elapsed timer (`mm:ss` / `hh:mm:ss`), and a **Resolve** button.

---

### 4. Super Admin View (`client/src/pages/SuperAdmin.jsx`)

- Route `/super-admin` (for `admin` / owner):
  - Displays every active and completed ticket (`GET /api/issues` without `activeOnly`) with **Room**, **Floor**, **Issue Topic**, **Status**, **Start Time**, **Resolution Time**, and **Total Duration** (live ticking timer while active; retained `resolutionDurationMs` once resolved).
  - Retains completed tickets across browser refreshes for review.
  - Filters by **Floor**, **Room**, **Issue Topic**, **Status**, and **Date** (`YYYY-MM-DD`), with real-time Socket.IO updates.

---

### 5. Existing HMS Features Preserved & Integrated
- **2D Single-Room Detail Editor (`/room-editor`, `RoomEditor.jsx`)**: Unlimited meter-based vertices, `m`/`ft` toggle, `A → B` wall length editing, Shoelace area & perimeter, polygon/self-intersection validation, wall type tags + legend, draggable amenity palette inside polygon, and floor plan image tracing + scaling.
- **Auth & RBAC (`User.js`, `authMiddleware.js`, `authController.js`, `Login.jsx`)**: `bcrypt` + JWT for `admin`, `chef`, `frontdesk`, `housekeeping`, `maintenance`, `guest`, plus 6-char guest stay codes (`Stay.js`, `FrontDesk.jsx`, `GuestView.jsx`).
- **Issue Catalog, Staff Tasks, Escalation & Manager Dashboard (`/catalog`, `/tasks`, `/dashboard`)**: Curated 20-item catalog, team task queue, 30-second server escalation timer, simulation mode, live activity feed, toast alerts, and `Reconnecting...` banner with auto re-sync.

---

### 6. Dining & Buffet Preorders (`Kitchen.jsx`, `Dining.jsx`, `BuffetMenu.js`, `MealPreorder.js`)

#### Screens & Routes
- **`/kitchen` (`client/src/pages/Kitchen.jsx`)**: Staff **Kitchen** page (for `chef` and `admin`) with:
  - **Buffet Menu Builder**: Create, edit, and publish one menu per `(date, service)` (`breakfast`, `lunch`, `dinner`), configure service hours (`HH:MM`), preorder cutoff time, selectable arrival slots, and dishes (`name`, `Vegetarian` / `Non-Vegetarian`, optional description and allergens).
  - **Preorder Queue**: Grouped by service (`Breakfast`, `Lunch`, `Dinner`) and sorted by arrival time. Shows room number, guest name, dish or custom request, servings, dietary notes, requested/confirmed time, and status. Chefs can **Confirm**, **Suggest Time** (from menu slots), **Decline** (with reason), and advance confirmed orders through **Preparing → Ready → Served**.
- **`/dining` (`client/src/pages/Dining.jsx`)**: Mobile-friendly guest buffet & preorder portal (linked from **Dining** in the `/guest` header and `/`):
  - Displays today's published menus with **Breakfast**, **Lunch**, and **Dinner** tabs, service hours, cutoff banner when closed, and a **Vegetarian only** filter.
  - **Preorder a meal**: Select a listed buffet dish or switch to **Custom Request** (surfaced prominently whenever Vegetarian filter has no matching dishes), enter servings, dietary notes, and choose an arrival slot.
  - **My preorders**: Displays live status (`Pending`, `Suggested`, `Confirmed`, `Preparing`, `Ready`, `Served`, `Declined`), confirmed arrival time, any chef decline reason, and **Accept Time / Decline** buttons when the chef suggests an alternative time.

#### Models, Permissions & Local-Time Validation
- **`server/src/models/BuffetMenu.js`**: Unique `{ date, service }` index; stores `serviceStartTime`, `serviceEndTime`, `preorderCutoffTime`, `availableSlots`, `dishes [{ name, dietary, description, allergens }]`, `published`, `publishedAt`.
- **`server/src/models/MealPreorder.js`**: Linked to `menu`, `stay`, and `room`; snapshots `roomName`, `guestName`, `requestType` (`dish` | `custom`), `dishName`, `dishDietary`, `servings`, `dietaryNotes`, `requestedTime`, `suggestedTime`, `confirmedTime`, and status timestamps (`requestedAt`, `suggestedAt`, `confirmedAt`, `preparingAt`, `readyAt`, `servedAt`, `declinedAt`) so kitchen orders stay readable even if a menu is edited later.
- **`server/src/utils/hotelTime.js`**: Server-side validation using the hotel's local time (`getHotelNow()`), rejecting past dates, orders submitted after `preorderCutoffTime`, slots outside `availableSlots` or service hours, and slots already in the past.
- **Permissions (`server/src/routes/diningRoutes.js`, `server/src/controllers/diningController.js`)**:
  - Mounted under `/api/dining`.
  - Menu writes/publishing (`PUT /api/dining/menus`, `PATCH /api/dining/menus/:id/publish`), kitchen queue (`GET /api/dining/preorders`), and chef order actions (`PATCH /api/dining/preorders/:id`) require `chef` or `admin`.
  - Guest dining overview (`GET /api/dining/today`), own preorders (`GET /api/dining/my-preorders`), creating preorders (`POST /api/dining/preorders`), and responding to suggested times (`POST /api/dining/preorders/:id/respond`) require an active `guest_stay` session and derive `stay`, `room`, and `guestName` strictly from the verified JWT + active `Stay` in MongoDB. `GET /api/dining/preorders/:id` blocks (`403`) any guest trying to view another stay's order.
  - Preorders route strictly to the kitchen queue and never trigger 3D room map red issue alerts or room issue timers.

#### Scoped Socket.IO Events
- **`server/src/index.js` & `client/src/utils/useRoomSocket.js`**:
  - Socket connections authenticate via `socket.handshake.auth.token` (and `auth:refresh` on login/logout): `chef` and `admin` join room `kitchen`; `guest_stay` joins only `stay:${stayId}`.
  - `dining:menu_updated` — broadcast when a menu is saved/published.
  - `dining:preorder_created` — emitted ONLY to `kitchen` and `stay:${stayId}`.
  - `dining:preorder_updated` — emitted ONLY to `kitchen` and `stay:${stayId}` on confirm, suggest, guest response, decline, and `Preparing → Ready → Served` transitions. Both `Kitchen.jsx` and `Dining.jsx` reload current data on refresh or Socket.IO reconnect.

---

## 3. Complete File Inventory

### Root (`c:\Users\Admin\Desktop\hotel-3d-setup`)
| Path | Purpose |
| :--- | :--- |
| `.gitignore` | Ignores `node_modules/`, `dist/`, `.env`, and `*.traineddata`. |
| `README.md` | Fresh-clone setup guide, env vars, seed commands, test logins, and demo checklist. |
| `HANDOFF.md` | This comprehensive handoff document. |

### Client (`client/`)
| Path | Purpose |
| :--- | :--- |
| `client/package.json`, `client/package-lock.json` | ESM React + Vite app (`react@19.3.1`, `react-konva@19.3.2`, `konva@10.14.0`, `three@0.182.0`, `@react-three/fiber@9.8.2`, `@react-three/drei@10.7.9`, `earcut@3.2.4`, `pdfjs-dist@6.5.438`, `socket.io-client@4.8.4`, `axios@1.22.0`, `react-router-dom@7.18.7`, `vite@6.4.6`). |
| `client/vite.config.js` | Vite dev server pinned to port `3000` with explicit 3D dependency pre-bundling. |
| `client/index.html` | HTML entry point. |
| `client/src/main.jsx` | Mounts `ToastProvider`, `AuthProvider`, and `BrowserRouter` routes (`/`, `/login`, `/import`, `/map-editor`, `/super-admin`, `/dashboard`, `/rooms`, `/room-editor`, `/room-editor/:id`, `/room-3d`, `/room-3d/:id`, `/catalog`, `/tasks`, `/frontdesk`, `/guest`). |
| `client/src/styles.css` | Styles for all pages, floor plan importer, Figma map editor, 3D HUD/rings/pulse animations, Super Admin table, toasts, and mobile breakpoints. |
| `client/src/components/ConnectionStatus.jsx` | `/` health & Socket.IO status page with links to all views. |
| `client/src/components/ToastProvider.jsx` | Global toast context and stack. |
| `client/src/components/AuthBar.jsx` | `AuthBar`, `NavLinks`, and `ReconnectingBanner`. |
| `client/src/components/IssueSymbol.jsx` | Custom SVG issue symbols (`power`, `wifi`, `cleaning`, `wardrobe`, `ac`, `water`) and severity helpers. |
| `client/src/components/RoomMesh.jsx` | Reusable 3D room mesh (`earcut` floor, extruded walls, amenities, red active-ticket override, `cleaning_requested` pulse, floating `<Html>` status + issue symbols). |
| `client/src/pages/FloorPlanImport.jsx` | Multi-floor PDF/PNG/JPG importer, OCR review, uncertain flags, and HMS room linking. |
| `client/src/pages/HotelMapEditor.jsx` | Figma-style 2D floorplan editor (pan/zoom, drag rooms, move walls, resize vertices, door/window tools, scale calibration, live 3D preview). |
| `client/src/pages/SuperAdmin.jsx` | Owner/Super Admin ticket & SLA log with live timers, retained durations, and 5-way filters. |
| `client/src/pages/Room3D.jsx` | 3D Hotel Map & Single Room view with floor isolation, active-ticket timers, issue raising/resolving, and live updates. |
| `client/src/pages/RoomEditor.jsx` | Single-room 2D Konva floorplan & amenity editor. |
| `client/src/pages/Rooms.jsx` | Saved rooms directory with live status controls. |
| `client/src/pages/Dashboard.jsx` | Manager dashboard with metrics, live activity feed, and admin Simulation toggle. |
| `client/src/pages/Login.jsx` | Staff login page with quick-login demo role buttons. |
| `client/src/pages/IssueCatalogAdmin.jsx` | Admin UI for managing issue catalog entries. |
| `client/src/pages/Tasks.jsx` | Staff task board (`Accept`, `Start`, `Resolve`) with team filters. |
| `client/src/pages/FrontDesk.jsx` | Guest check-in (6-char access code) and check-out manager. |
| `client/src/pages/GuestView.jsx` | Mobile-friendly guest portal with 3D room view, issue/service reporting, and Dining link. |
| `client/src/pages/Kitchen.jsx` | Chef buffet menu builder/publisher and live preorder queue (`/kitchen`). |
| `client/src/pages/Dining.jsx` | Mobile-friendly guest buffet menu, Vegetarian filter, custom preorder form, and My Preorders tracker (`/dining`). |
| `client/src/utils/api.js` | Shared Axios client with JWT interceptor and error formatter. |
| `client/src/utils/auth.jsx` | `AuthProvider` (`login`, `guestLogin`, `logout`, `chef`/role helpers). |
| `client/src/utils/roomGeometry.js` | Polygon math, unit conversion, validation, self-intersection, point-in-polygon, and catalogs. |
| `client/src/utils/useRoomSocket.js` | Authenticated Socket.IO hook joining `kitchen` or `stay:<id>` rooms with reconnect sync. |

### Server (`server/`)
| Path | Purpose |
| :--- | :--- |
| `server/package.json`, `server/package-lock.json` | ESM Node 22+ Express server (`express@5.3.0`, `mongoose@8.24.13`, `cors@2.8.6`, `socket.io@4.8.4`, `bcrypt@6.0.0`, `jsonwebtoken@9.0.3`, `multer@2.5.0`, `sharp@0.35.6`, `tesseract.js@7.0.0`). Scripts: `dev` (`--watch-path=src`), `start`, `seed`. |
| `server/.env`, `server/.env.example` | `MONGODB_URI`, `PORT=5000`, `CLIENT_ORIGIN=http://localhost:3000`, `JWT_SECRET`, optional `GEMINI_API_KEY`. |
| `server/src/index.js` | Express + Socket.IO (scoped `kitchen` & `stay:<id>` rooms) + Mongoose bootstrap, route mounts (`/api/dining`, etc.), and 30s escalation interval. |
| `server/src/seed.js` | Seeds 6 users (including `chef`), 20 catalog entries, 6 hotel rooms across 2 floors, Room 201 demo stay (`201VIP`), and today's Breakfast/Lunch/Dinner buffet menus. |
| `server/src/services/floorplanAnalyzer.js` | Local `sharp` wall/room/corridor/doorway detection, Moore contour + RDP polygon extraction, `tesseract.js` OCR, optional Gemini Vision hook, and 2-floor sample generator. |
| `server/src/utils/activityFeed.js` | Ring-buffer activity log & `'activity:new'` Socket.IO emitter. |
| `server/src/utils/hotelTime.js` | Hotel local time date/HH:MM helpers for slot and cutoff validation. |
| `server/src/middleware/authMiddleware.js` | `resolveUserFromToken`, `optionalAuth`, `requireAuth` (including active `Stay` check), and `requireRole`. |
| `server/src/models/User.js`, `Room.js`, `IssueCatalog.js`, `Issue.js`, `Stay.js`, `BuffetMenu.js`, `MealPreorder.js` | Mongoose schemas for HMS + Dining & Buffet Preorders. |
| `server/src/controllers/` & `routes/` | `health`, `auth`, `room`, `catalog`, `issue`, `stay`, `guest`, `dashboard`, `floorplan`, and `dining` controllers & routers. |

---

## 4. Verification & Testing Results

| Check | Result | What Was Verified |
| :--- | :--- | :--- |
| `client/` `npm run build` | Passed | Built 790 modules cleanly into `client/dist/` (`pdfjs-dist` worker bundled cleanly). |
| Dining & Buffet Preorders Verification (`DINING_DEMO_VERIFICATION_PASSED`) | Passed | Verified chef publishing non-veg Dinner menu, Room 201 guest (`201VIP`) ordering 2 servings of custom `"Paneer and rice"` for `19:30`, second guest blocked (`403`) from viewing/listing Room 201's order and receiving zero Socket.IO events, chef confirming → preparing → ready with real-time Socket.IO delivery to Room 201, late preorder rejection (`400`) past cutoff in hotel local time, and zero red room-issue records created on Room 201. |
| Local Analyzer & OCR (`test_analyzer.mjs`) | Passed | On the 2-floor sample plan: Floor 1 detected 6 regions (`Room 101`, `Room 102`, `Room 103`, `Corridor`, `Room 104`, and `Unlabeled 1 (F1)` flagged `uncertain: true`); Floor 2 detected 5 regions (`Room 201`–`204` + `Corridor`) with doorways tagged `door`. |
| End-to-End Hackathon Demo Checkpoint (`DEMO_CHECKPOINT_PASSED`) | Passed | Uploaded & analyzed 2-floor sample plan, corrected uncertain label, committed to MongoDB, edited wall type (`window`) & name (`PUT /api/rooms/:id`), raised 2 simultaneous tickets (`no signal` + `no electricity`) on the same room, verified 1 open ticket remains after resolving the first (keeping the room red), verified 0 open tickets remain after resolving the second (returning room to normal), and verified Super Admin `GET /api/issues` filters (`floor`, `room`, `topic`, `status`, `date`) returned both tickets with `startedAt`, `resolvedAt`, and `resolutionDurationMs >= 1000`. |
| Prior Phases 4–7 & Geometry Suites | Passed | `ALL_PHASES_4_TO_7_API_PASSED`, `GEOMETRY_CHECKS_PASSED`, `VALIDATION_CHECKS_PASSED`, `LSHAPE_EARCUT_AND_AMENITY_CHECKS_PASSED`. |

---

## 5. How to Run & Demo Step-by-Step

1. **Seed the database** (safe to re-run anytime):
   ```powershell
   npm run seed
   ```
2. **Start both backend (`http://localhost:5000`) and frontend (`http://localhost:3000`) from the project root**:
   ```powershell
   npm run dev
   ```
   *(Or run `npm run dev` separately inside `server/` and `client/`.)*
3. **Run the Demo Checkpoint in Chrome** (`http://localhost:3000`):
   1. Open `http://localhost:3000/login` and click **admin** (`admin@hotel3d.local` / `password123`).
   2. Go to **Import Plan** (`/import`), click **Load 2-Floor Sample Plan** (or upload your own PDF/PNG/JPG and assign pages to floors), then click **Analyze & Detect Layout**.
   3. Notice the uncertain region flagged in amber on Floor 1 — enter a room label (e.g., `Room 105`), optionally link any detected room to an existing HMS room, and click **Generate & Open 2D Map Editor**.
   4. In `/map-editor`, pan/zoom, move a wall handle or resize a corner, tag a door/window, or rename a room while watching the **Live 3D Preview** update; click **Save Floor**.
   5. Open **3D Map** (`/room-3d`) — switch between **All Floors**, **F1**, and **F2** to verify your edited room in 3D.
   6. Click a room and click **+ Ticket** twice to raise two different issues (e.g., `no signal` and `no electricity`). Watch the room turn **red** with floating symbols.
   7. Click the room and resolve the first ticket — confirm the room **stays red** because the second ticket is still active. Resolve the second ticket and confirm the room **returns to its normal color**.
   8. Open **Super Admin** (`/super-admin`), refresh the page, and verify both tickets appear with their issue topics, start times, resolution times, and total resolution durations, and filter by floor, room, topic, status, or date.

5. **Run the Dining & Buffet Preorders Demo (Two Browser Windows)**:
   1. **Window 1 (Chef)**: Open `http://localhost:3000/login`, click **chef** (`chef@hotel3d.local` / `password123`) to open `/kitchen`. Select the **DINNER** tab (seeded with all non-vegetarian mains) and click **Publish Menu**.
   2. **Window 2 (Guest in Room 201)**: Open `http://localhost:3000/dining` (or `/guest` → **Dining**), enter stay access code `201VIP`, switch to the **Dinner** tab, and toggle **Vegetarian only** — notice no buffet dishes match and **Request a Custom Vegetarian Meal** appears.
   3. Under **Preorder a Meal → Custom Request**, type `Paneer and rice`, set **Servings** to `2`, pick `7:30 PM`, and click **Send Preorder**. It appears under **My Preorders** as **Pending**.
   4. **Window 1 (Kitchen)**: Watch the order arrive live in the Dinner queue. Click **Confirm**, then **Mark Preparing**, then **Mark Ready**.
   5. **Window 2 (Guest)**: Watch the status update in real time from `pending` → `confirmed` → `preparing` → `ready` without refreshing, showing `Confirmed: 7:30 PM`.
