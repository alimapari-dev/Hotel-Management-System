# Project Handoff — Hotel 3D Operations Map

**Workspace:** `c:\Users\Admin\Desktop\hotel-3d-setup`  
**Date:** 2026-12-11  
**Runtime verified:** Node.js `v24.19.0`, npm `11.17.0` (`engines.node >= 22.12.0`)

---

## Recent changes

### 2026-12-14 — Admin operations

- `GET /api/dashboard/summary` reports current room status, unresolved issues by priority, category, location and team, SLA deadlines derived from ticket creation, active staff workload, and kitchen totals for the hotel's local date. Admins with dining permission also see recent kitchen orders. Recent activity is persisted in MongoDB. The legacy simulator requires `ENABLE_OPERATIONS_SIMULATION=true` outside production and belongs on an isolated demo database.
- Guest written requests may include `facilityId` and integer `facilityFloor` from the published guest map. Use the report action in Explore Hotel. The server stores the public facility snapshot with no room reference. Room reports keep their existing map alerts and can include an amenity from the assigned room. New tickets capture their SLA target at creation. For legacy tickets, the target is obtained from the catalog or the hotel default until the next update stores it.
- Admin can reassign accepted or active tickets to available, active staff on the responsible team. Reassignment returns progress to Staff Assigned for the new worker and keeps the original clock. Staff explicitly acknowledge assignment on the task board. Existing clients can continue to acknowledge by recording travel. Management may reopen a resolved ticket with a reason. Reopening resets assignment and progress, resumes the original elapsed/SLA clock, and retains prior resolution durations in history.
- Ticket and kitchen mutations use record versions, server-side authorization, and audit logs. Managers receive the full ticket feed, operational staff receive their own assigned work and eligible unassigned team work, and the room map gives other authorized staff redacted alert markers. Guest payloads stay scoped by stay. Operational permission edits disconnect affected sockets so their memberships are recomputed before live access resumes.
- `/admin/dining` remains the shared Chef and authorized Admin console. It displays order reference, room, service time, dietary information, lifecycle timestamps, guest responses to proposals, and delay. Chef and Admin actions still use the existing kitchen permission and status workflow. Only the stay's guest can accept or decline a proposal.

Run `npm.cmd --prefix server test` for the isolated MongoDB and Socket.IO integration suite. The updated tests cover facility publication and room isolation, eligibility and stale assignments, SLA and reopen history, scoped live events, Chef updates and guest replies, dashboard data, and role revocation.

### 2026-12-14 — Guest Panel and operations integration

The mounted routes use three portals across five workflows. Guests use `/guest/*` for their stay, requests, dining, orders, notifications, and hotel exploration. Admin manages tickets and the live map at `/admin/tickets` and `/admin/map`. Assigned staff work from `/admin/staff`, with team eligibility set by role and department. Front Desk checks guests in and out and can provision a unique login from `/admin/guests`. Chef publishes menus and handles orders at `/admin/dining`. The Super Admin portal inherits management tools and owns guest map publication at `/super-admin/guest-map`.

| Workflow | Backend contract |
| --- | --- |
| Guest identity | `POST /api/auth/guest-login` accepts `{ loginId, password, roomNumber }` or `{ accessCode }`. Front Desk can create a stay login with `POST /api/stays/:id/guest-login`. JWTs authorize only the active stay and its assigned room. Checkout revokes REST access and disconnects the stay's sockets. Set `JWT_SECRET` explicitly in production. |
| Requests | `GET /api/guest/my-room` and `GET /api/issues` return guest-safe data scoped by stay. `POST /api/guest/requests` accepts a written `title` and `description`, a required `submissionKey`, and an optional photo. The server routes clear matches through the issue catalog and sends ambiguous or unmatched requests to the configured Other issue team. An identical retry returns the existing ticket. Reusing a key with edited content returns `409`. Catalog-based `POST /api/issues` remains available for existing clients and operations. `PATCH /api/issues/:id/status` advances workflow stages. Admin uses `PATCH /api/issues/:id` to route and assign accepted tickets. |
| Dining | `GET /api/dining/today` returns published menus and the guest's own orders. `PUT /api/dining/menus` saves a draft or publishes it. `PATCH /api/dining/menus/:id/publish` publishes or unpublishes a saved menu. Outside-service ordering is a separate service with distinct order windows, a cutoff, and fulfillment slots. Kitchen actions use `PATCH /api/dining/preorders/:id`. The guest suggestion response still accepts `{ accept: true/false }`. The guest UI also sends the shown proposal fields for stale-response detection. |
| Notifications | `GET /api/guest/notifications` returns the inbox and unread count. `PATCH /api/guest/notifications/:id/read` records a read for the current stay. Notices are assembled from durable publication and progress records with stable IDs. Socket events refresh the inbox, while reload and reconnect recover stored updates. |
| Guest map | Super Admin saves floor drafts, uploads raster assets and publishes floor snapshots under `/api/super-admin/guest-map`. `GET /api/guest/map` and `GET /api/guest/map/media/:id` expose published content to active stays. Import Hotel Builder geometry per floor or upload a structural JPEG, PNG or WebP. Facility positions are normalized to the displayed floor. Upload 2:1 equirectangular photos for interactive panoramas. Other facility photos appear in the gallery. |

The ticket sequence is `open` (Reported), `accepted`, `assigned`, `on_the_way`, `in_progress`, and `resolved`. Earlier tickets can have assignment and acceptance in the opposite order. Their history remains available, and legacy unassigned work can be claimed by the responsible team. Assigned staff record travel, work, and resolution. Enter a guest-visible resolution on the team task. Existing resolution notes remain private. Staff and manager remediations still appear on the operational map.

#### Safe setup

1. Back up the target database before deployment. The new unique indexes require at most one active stay per room, one active stay per access code, and one account per populated guest login ID. Resolve existing conflicts from verified stay records if index creation fails. Earlier tickets without a stay link remain available to operations and stay out of the guest inbox.
2. Run `npm.cmd run setup:guest` from the repository root against the intended database. This creates or reactivates the seven required catalog entries while retaining configured severity, SLA and routing on matching records. The default team for Other issue and Room service is Front Desk.
3. For the fixed login, use a separate local database in a development shell. Old seeds can already have an active Room 201 stay. The command reports such a conflict and preserves that stay.

   ```powershell
   $env:MONGODB_URI = "mongodb://127.0.0.1:27017/hotel_guest_demo"
   $env:ENABLE_GUEST_DEMO = "true"
   npm.cmd run setup:guest -- --demo
   npm.cmd run dev
   ```

   Open `/guest` and use login ID `user1`, password `12345678`, and room `201`. Keep the demo opt-in in the API process. The setup command and demo sessions are blocked in production. Front Desk can provision real guest accounts separately.

4. Set the property UTC offset under Super Admin System Settings. Dining uses this offset for the hotel date, windows, and cutoffs. Configure the catalog's responsible teams, publish daily menus in Kitchen, and publish each public guest floor in Super Admin. Media changes take effect when that floor is republished. Removing a media reference revokes guest access once the asset is absent from every published floor. Media bytes remain in MongoDB for retained drafts and snapshots.

Run `npm.cmd --prefix server test` with local MongoDB. The suite creates and removes a randomly named database and can take a test server URI via `GUEST_TEST_MONGODB_URI`. Run `node --test client/tests/guest.test.js client/tests/walk.test.js` and `npm.cmd run build` for the client checks. No real room map assets, property photos or panoramas are bundled with the publishing feature. The existing arrival walkthrough remains an architectural preview. The current settings model uses a fixed UTC offset. The existing dining schema has no pricing.

### 2026-12-14 — Guest walkthrough correction

**Current experience.** The guest entry at [local demo /guest](http://localhost:5173/guest) opens the existing six-character stay login. The shared login page also sends successful guest sessions to `/guest/dashboard`. After the validated stay and room response, the guest sees a fullscreen scroll-controlled architectural preview. Scroll down to approach the resort, enter the lobby, open the door and reach the assigned room. Scroll up to reverse. A stationary scroll position holds the corresponding frame. The chapter marks, arrow control, keyboard and Skip walkthrough offer alternatives. Guests with reduced motion start at the concierge and can explicitly replay. The startup commands in the earlier entry still apply.

**Production status.** The scroll engine and eight preview branches are implemented. This is an original, approximate reconstruction for review. The requested verified 4K production film and scanned, individually furnished rooms remain outstanding. Higgsfield showed zero credits and Blender Bridge required a subscription. No paid plan or trial was activated. See the [separate asset manifest, reference inventory and production checklist](client/tools/guest/ASSET_GENERATION.md) for every delivered and missing sequence, scene references, sources, generation prompts, uncertainties and replacement procedures. The app labels the preview. Architectural accuracy and the full photorealism acceptance criteria remain open.

#### Implementation

- `client/src/components/guest/GuestPanel.jsx` keeps the current guest login, protected route, active stay check, logout, Axios calls and Socket.IO hooks. My stay, My room, request reporting, meal menus, preorders, tickets and stay updates open as guest-scoped dialog sheets. `/guest/concierge` bypasses the approach. `/guest/stay` shows profile, check-in and active services. Menu links retain courtyard exploration and housekeeping when listed. Notifications summarize the existing tickets and meal statuses. The previous Journey component remains on disk and supplies optional sound. No backend, seed, database, room assignment, auth provider, operations map or other panel was changed for this correction.
- `Walkthrough.jsx`, `playhead.js` and `walk.css` use GSAP ScrollTrigger on a private scroll container. GSAP is the only new package in this correction. Frame indices come from normalized scroll progress. A short requestAnimationFrame interpolation settles on the exact frame. The stage has no autonomous playback. On input the loader favors nearby frames in the direction of travel, aborts distant work on large seeks, and disposes decoded bitmaps on eviction or teardown. It retains up to 16 wide or 10 compact frames, plus at most five or three pending decodes. Small screens, save-data and lower reported memory select compact assets. A failed frame tries the other resolution, keeps the last visible frame and offers retry. The menu remains available while loading.
- `walkManifest.js`, `templates.js` and `walkSet.js` resolve a room from the existing active stay. Frames 0000–0180 are shared. Frames 0181–0320 belong to one assigned style. Superior and Deluxe select king or twin from configuration, name or multiple mapped beds. Standard defaults to Superior and suite defaults to Junior Suite for previews. Explicit category or named labels can select One Bedroom, Samrat or Villa. Unknown records use a disclosed illustrative Superior preview and retain their own geometry. A category fallback does not establish a real room category or a surveyed route.
- `client/tools/guest/sequence.mjs` and `project.mjs` render the camera track offline through textured geometry, a screen, a real aperture and a door pivot. The interactive handoff in `LookAround.jsx` uses React Three Fiber and Drei with the same bedroom projection and final lens. Drag horizontally to look around. Its limited camera range, baked lighting, approximate pin placement and visible projection stretching are preview limitations. The actual saved geometry, amenities, rotations and walls are in My room via Suite, earcut and the SVG fallback. No-WebGL devices retain frame playback and service actions.
- Hotspots require both a saved amenity and an active catalog category. A washroom action can appear during entry. The room includes bed cleaning, AC, Wi-Fi, power and TV when supported. Wardrobe and other mapped items remain available through My room. Selecting an unsupported object permits a general report. No physical device is controlled. Existing integration details and the backend privacy warning below still apply.

#### Checks after the correction

- `node --test client/tests/guest.test.js client/tests/walk.test.js` passed all eight tests. The new tests cover the seven timeline boundaries, forward and reverse indices, bounded preload lists, all eight styles, mapped data, WebP container integrity and eight distinct end frames per size. `node client/tools/guest/sequence.mjs --proof` passed. `npm.cmd run build` passed with 2,376 modules. Vite still warns about the large shared entry chunk. The build contains 2,602 preview frames plus eight bedroom textures.
- Chrome with the isolated demo API verified both stays. Room 201 selected Superior king. Demo Suite B selected Junior Suite and its saved L-shaped six-point polygon. No other room branch was requested. Verified wheel input, stop, reverse, door opening, return to the exterior, skip, live room pan, six projected map pins, mobile bathroom selection, notifications, logout, dietary filters, preorder form, reduced motion, and no-WebGL fallback. Chrome reported a shader precision warning in the existing room model.
- The Wi-Fi test intercepted the outgoing payload and returned a deliberate 503 to check failure feedback. Blocking both final-frame files still allowed access to Dining. The new checks made no new bookings, issues or orders. The previous end-to-end guest, map, staff and chef results below predate this correction. Physical handset performance, other browsers, exact real-world routes, room-level architectural correspondence and production 4K assets are unverified.

### Earlier guest implementation — historical notes

The public journey, dashboard entry, earlier scene order and five-test count below describe the previous version. The section above supersedes them.

### 2026-12-14 — The Living Resort guest experience

Open `/guest` for the public arrival or `/guest/dashboard` for direct access. This is an independent academic prototype inspired by Radisson Resort & Spa Lonavala. The illustrations, 3D views and demo rooms are approximations. They carry no official endorsement.

#### Running it

- Use Node 22.12+ and the existing MongoDB and server configuration. From the project root run `npm.cmd --prefix client install` if dependencies are missing, then `npm.cmd run dev`. Browse [the guest journey](http://localhost:3000/guest). Keep the existing staff and chef login at `/login`.
- **Do not run seed against an existing property.** The seed script upserts records by name and can replace saved points, walls, amenities and menus. The older seed instructions below apply only to a disposable demo database.
- For a separate demonstration, the local checks used a new MongoDB database called `guest_check_01a27410_8097` on loopback, API port 5101 and [Vite on 5173](http://localhost:5173/guest). No existing hotel records, server source, server configuration or non-guest panels were edited. If these test processes stop, the two PowerShell commands below restart the demo in **separate terminals** from the repository root. No reseed is needed. Use only on this local development machine.

  ```powershell
  $env:MONGODB_URI="mongodb://127.0.0.1:27017/guest_check_01a27410_8097"; $env:PORT="5101"; $env:CLIENT_ORIGIN="http://localhost:5173"; node server/src/index.js
  ```
  ```powershell
  $env:VITE_SERVER_URL="http://127.0.0.1:5101"; npm.cmd --prefix client run dev -- --port 5173
  ```
- Use separate browser profiles for simultaneous guests, management and staff. The existing auth provider shares one JWT per origin across tabs. The guest panel reloads on a cross-tab login change. Access codes come from Front Desk and should stay out of public assets. If testing on a later date, publish today's menus from the chef panel and choose future slots.
- To verify the code, run `node --test client/tests/guest.test.js` and `npm.cmd run build`. No pre-existing automated test command or standalone regression script was present in this checkout.

#### Walking through the demo

1. Scroll through the hillside, pool and lobby. The second scene has a separate interactive courtyard. Drag to orbit and use the slider or wheel to move closer. Sound starts muted. Skip to concierge or any header action is available without completing the film.
2. Sign in at the lobby for the personal sequence or use Guest access to go straight to My stay. Compare demo A (standard Room 201, rectangle) with demo B (Demo Suite B, a separate test suite based on the six-point L-shaped seed polygon). These are local test assignments. The guest frontend contains no room-number lookup table.
3. In My room, select the WiFi router marker and choose Report an issue. Pick Wi-Fi and no signal, optionally attach a photo or add a note, and submit. Confirm the room icon at `/admin/map`. Staff use their existing task workflow to accept, start and resolve. Watch My requests for the server times and resolution. Duplicate submissions use the server's merge response. Household requests, including fresh towels, appear when the catalog offers them.
4. Open Dining, filter the buffet, request a listed or custom meal, select servings and arrival time, and follow Meal orders. The kitchen can suggest another slot. Guests can accept or decline. Kitchen service dates and cutoffs follow the server clock.
5. Check out through the front desk to invalidate a test stay. This ends its code. Sign out through the guest menu if you want to keep the stay active.

#### Changed and new files

| File or directory | Responsibility |
| --- | --- |
| `client/index.html`, `client/src/main.jsx` | Guest-only initial favicon and lazy `/guest/*` route. All previous guest paths and the legacy dining redirect remain. Other route definitions stay intact. |
| `client/package.json`, `client/package-lock.json` | Add locally bundled Cormorant Garamond and Manrope via Fontsource (SIL OFL), and Lucide React icons (ISC and included upstream license). |
| `client/src/components/guest/GuestPanel.jsx` | Public versus authenticated views, access dialog, navigation, stay dashboard, sign-out and session reset. Existing older guest pages remain on disk as references. |
| `Journey.jsx`, `Passage.jsx`, `Courtyard.jsx` in the guest folder | Reversible native scroll, scene controls, opt-in synthesized ambience, masked typography, images, moving timber screens and an orbitable courtyard with a spline camera. Three public scenes expand to eight on authentication. |
| `Room.jsx`, `Suite.jsx`, `templates.js` | On-demand R3F viewer, projected hotspots, camera framing and orbit, cutaway walls, SVG plan, room styling and decorative placement. |
| `stay.js`, `scope.js` | Fetch verified stay and dining data separately. Cancel stale requests, retain only current-stay display fields, recheck on reconnect, visibility, events and every 30 seconds while visible. |
| `Requests.jsx`, `Dining.jsx` | Catalog and photo form, request history and durations, menu scheduling, meal requests, live orders and chef suggestions. |
| `guest.css`, `concierge.css` | Guest-scoped design tokens, type, motion, responsive layout, forms and fallback states. |
| `client/tests/guest.test.js` | Five Node tests for scope, history filtering, styling, concave seating and GLB integrity. |
| `client/tools/guest/build.js`, `client/tools/guest/package.json` | Optional offline Three.js asset builder. From project root, install with `npm.cmd install --prefix client/tools/guest --no-package-lock` then run `node client/tools/guest/build.js` to regenerate the two GLBs. The regular frontend build uses the checked-in assets. |
| `HANDOFF.md` | This update. Historical entries below describe previous versions. |

#### Room and API contracts

- Reuses `AuthProvider.guestLogin` with `POST /api/auth/guest-login`, Axios bearer tokens, `ProtectedRoute`, `useRoomSocket`, toast feedback and issue symbols. A generic guest account needs an active stay code for private details. No management room list is requested by the guest UI.
- `GET /api/guest/my-room` supplies the active stay, assigned room, amenities, catalog and issues. The client checks both IDs and active status, and displays only issues linked to that room and stay. `POST /api/issues` receives room ID, catalog entry ID, optional validated amenity type, note and photo data URL (2 MB file limit). The timeline reads the actual history and dedicated timestamp fields. It never estimates time remaining.
- `GET /api/dining/today` supplies hotel time, published menus and stay-specific preorders. `POST /api/dining/preorders` submits the selected dish or custom request, notes, servings and slot. `POST /api/dining/preorders/:id/respond` uses the boolean `accept`. The older orders page read an object as an array and sent a different field. The new guest routes use the actual response shape and hook names for room, issue, menu, preorder and reconnect events.
- The room uses `getRoomBounds` from RoomMesh, earcut, and `isPointInPolygon` from roomGeometry. Every edge, rotation and hotspot comes from the current room. The camera fits the corners and hands off to OrbitControls at the end of the reveal. Near walls lower to expose the interior while orbiting. Decorative seating requires clearance inside the polygon. The SVG plan and amenity list work without WebGL.
- The schema currently supports standard, deluxe and suite for lodging. They default to Superior, Deluxe and Junior Suite **styling only**. Explicit category metadata or category names in a saved room label can select more specific styles. Unknown types keep the mapped layout. Twin beds rely on a twin configuration or multiple saved bed anchors. A mapped washroom may use a tub treatment and a Presidential template can show a decorative whirlpool on a sufficiently long balcony edge. Villa styling keeps multiple king beds where mapped. These rules cannot supply missing bedrooms, interior partitions, balconies or an exact corridor route. The viewer never creates extra operational amenities.
- Performance choices include lazy chunks, adjacent WebP scenes, capped device pixel ratios, fewer mobile screen details and shadows, demand-driven WebGL frames, cached GLBs and textures, shared geometry, local lighting, Meshopt and component unmount cleanup. Most public establishing shots are still illustrations with parallax. The courtyard, screen passage and assigned room use real geometry. There is no continuous surveyed fly-through, full multi-level villa model, production light bake, adaptive GPU benchmark or full post-processing pipeline.

#### Architectural evidence and asset inventory

| Evidence | What it supports |
| --- | --- |
| [Malik Architecture](https://www.malikarchitecture.com/project/radisson-lonavala/) and [The Plan](https://www.theplan.it/eng/award-2024-hospitality/radisson-resort-spa-created-by-the-rapid-urbanisation-of-the-rural-area-malik-architecture) | Local stone, timber, landscape and shade. Project credits and scales are documented. Publications differ on completion dates. |
| [ArchDaily](https://www.archdaily.com/1022005/radisson-resort-and-spa-malik-architecture) and [ArchEyes](https://archeyes.com/radisson-resort-spa-in-lonavala-by-malik-architecture/) | Ground plan, site and first level, sections, elevation and axonometric references. Interpretive model of the two-part massing, stepped courts, louvered upper rooms and shaded public spaces. No geometry was surveyed or traced to scale. |
| [Official property](https://www.radissonhotels.com/en-us/hotels/radisson-resort-lonavala-spa), [accommodation and gallery](https://www.radissonhotels.com/en-us/hotels/radisson-resort-lonavala-spa/rooms) | Superior 35 m² and Deluxe offer king or twin options. Superior balcony, Deluxe green outlook and bathtub, Junior Suite 50 m², Suite 54 m², Presidential open-deck whirlpool, Four Bedroom Villa 325 m². These published areas are references only. No dimensions are inferred for individual records. |
| [Resort overview brochure](https://radissonhotels.iceportal.com/asset/radisson-resort-and-spa-lonavala/miscellaneous/16256-138817-m32047699.pdf) and [Matterport producer's account](https://adostrophe.com/blog/radisson-lonavala-matterport-tour) | Visual context for gabion walls, pool and Hirkani dining. Tour documentation was available. No independent room-number mapping, licensed scan, navigable tour source data or verified route video was obtained. |

All project assets below live in `client/public/assets/hotel/`. No published resort photography, drawings, branding or third-party guest information was bundled.

- `arrival.webp`, `resort.webp`, `welcome.webp`, `dining.webp` and their `arrival-sm.webp`, `resort-sm.webp`, `welcome-sm.webp`, `dining-sm.webp` counterparts are original built-in imagegen illustrations converted to WebP. Furniture arrangement, views, landscaping and lighting are artistic estimates. Generated media is subject to the account's applicable terms. `crest.svg` is an original line mark.
- `courtyard.glb` and `furniture.glb` are original procedural models with Meshopt compression. The chair was informed by the approved Meshy reference and preview. Reference task `01a2740e-dde4-7644-b1ca-986044ee3572`, T3 Preview + N1 task `01a27410-8097-704a-9dab-746f569b2db6`, requested 8,000 triangles. The task completed without downloadable formats. No Meshy binary or temporary URL is bundled. Higgsfield had zero credits for the requested images and Blender Bridge reported subscription_required. No trial was activated. For a higher-fidelity production release, obtain an authorized property survey, interior and furniture models, actual view photography and baked lighting.
- `sunrise.hdr` is [Spruit Sunrise](https://polyhaven.com/a/spruit_sunrise) by Greg Zaal. `oak-diff.jpg`, `oak-arm.jpg`, `oak-nor_gl.jpg` are optimized diffuse, occlusion/roughness/metallic and normal maps from [Wood Floor Deck](https://polyhaven.com/a/wood_floor_deck). Both sources are Poly Haven CC0.

#### Verification and outstanding work

- Baseline build passed with 805 modules. Final root build passed with 2,365 modules. The pre-existing large shared chunk warning remains. Five new Node tests passed. Rebuilding both GLBs produced matching SHA-256 hashes.
- Chrome desktop and phone emulation used a separate local MongoDB database and the actual Express and Socket.IO server. Verified forward/back scrolling, all eight stops, access-code login, 3D courtyard and room, reset, hotspot zoom, different saved geometries, reduced motion, no-WebGL floor plan, current-stay scoping, a cross-room 403, logout and checkout. Tested offline/reconnect on mobile. No physical handset, Safari, Firefox or frame-rate benchmark was tested.
- A guest Wi-Fi issue reached the existing manager map. Duplicate POST merged with the ticket. The staff API accepted, started and resolved it. The icon cleared and the guest timeline changed live. Tested chef publication, dietary filters, dish and custom preorders, a chef suggestion, guest acceptance and advancement through served. The second guest did not see the first guest's tickets or meals. Admin map console output included a missing favicon and React unmount warnings during its rerenders. Chrome reported a shader precision warning on the 3D view. Checkout produced the expected 401. Other panels were not exhaustively tested. No server fixes were applied.
- **Backend privacy work is required before deployment.** `guestController.getMyRoom` returns the room's full issue history. Guest display filtering cannot secure a network response. Scope and project guest HTTP and socket payloads on the server, remove staff/internal data and prior stays, scope the duplicate lookup by stay, and prevent check-in/out events with populated stays from broadcasting to all sockets. The current stay controller uses global emits. The guest UI does not subscribe to those payloads. Same-type amenities lack stable individual IDs, and duplicate reports may be merged into an earlier stay by the server.
- Kitchen saves currently omit some optional image, availability and dietary-tag fields. Guest orders support dietary notes, while separate allergy acknowledgment needs backend integration. No service is simulated. Checkout while completely offline cannot be confirmed until reconnection.

<details>
<summary>Built-in imagegen prompts for maintaining the four illustrations</summary>

- **arrival** — A breathtaking dawn aerial establishing shot in the lush green Sahyadri hills above Lonavala, Maharashtra, India. Premium cinematic resort travel photography, large format, landscape 16:9 wide. Very deliberate asymmetric composition. From just above treetops look across a deep mist-filled valley towards layers of distinctive steep flat capped Western Ghats basalt escarpments, warm ivory peach sunrise streaming from upper RIGHT, luminous morning haze wrapping the hills in layers, a few birds over the distant valley. Rich deep emerald shadowed forest canopy frames the foreground. A gorgeous contemporary low-rise luxury Indian hill resort is nestled in the trees occupying the mid and lower RIGHT third of frame, close enough to see beautifully detailed layered terraces, long flat roofs covered in gardens, staggered elevated guest wings of honey teak vertical louvers over black basalt stone, glowing warm windows, vines spilling down and an inviting long reflective deep turquoise stepped pool surrounded by tropical planting. Architecture inspired by Malik Architecture Lonavala. Building clearly visible on RIGHT, keep LEFT half a quiet, darker expanse of forested slope and misty soft mountain silhouettes for future lettering. Realistic nuanced green and warm amber color grade, deep dark shadows, atmospheric shafts of light, natural photographic realism, inspiring, serene. No tall towers, no pitched roofs, no people, no text, no symbols, no UI, no logos.

- **resort** — Cinematic 16:9 horizontal full bleed architectural photograph of a luxurious contemporary Indian hill resort inspired by Malik Architecture Lonavala, looking from just above a landscaped kund step pool into a lush green open courtyard. On RIGHT rising above the garden a striking elongated modern floating guest wing with a continuous rhythmic veil of slender honey teak vertical wooden louvers in front of recessed balconies, black basalt rough stacked stone walls below, huge cantilevered flat roof, amber lanterns, stepped terraces overflowing with plants, turquoise water reflects the whole in foreground. Mature tropical trees and shaded foliage at left, Sahyadri green ridgelines behind. Gentle early morning sunlight from upper right, magical sun rays in mist, warm cinematic gold with dark emerald shade. Genuine photo, crisp and sophisticated, Architectural Digest. No text, no signage, no people, no logos.

- **welcome** — Wide landscape 16:9 premium cinematic architectural photography. Inside an exquisite contemporary Indian hill resort lobby inspired by Malik Architecture Lonavala. A soaring indoor-outdoor courtyard atrium, looking through layers of towering charcoal rough stacked basalt gabion walls, tall honey teak batten screens, sunlit open central court with a lush broad-canopied tree and subtle shallow reflective pond. Morning sun through the battens projecting beautiful linear shadows across dark polished stone floor. On the right minimalist warm backlit stone reception desk, two well curated modern cane and ivory teak lounge chairs. Rich deep forest greens, wood, little warm golden lights, calm unoccupied elegance. Shady at left. No people, no text, no logos, photo realism, architectural digest.

- **dining** — Cinematic 16:9 luxury hospitality editorial photograph, breakfast at an elegant open garden resort restaurant in Lonavala India. Foreground on right in sharp focus an inviting teak table beautifully set with white plates of Indian breakfast, small hammered copper bowls of colorful chutneys, crisp golden dosa, idli, papaya, fresh juice and coffee, cream napkins and fresh delicate foliage. Background with gentle depth of field shows dark rough basalt stone pillars, woven cane dining chairs, hanging amber glass pendants and honey teak wooden louvered screens open to lush green hills and planting. Warm dreamy morning sun streaming through early mist from right. Darker and quieter left third. Very high end real travel photography in rich dark emerald and golden tones. No people no lettering no signage.

</details>

### 2026-12-13 — 3-Panel Role-Based Restructuring (Guest / Admin / Super Admin)

- **Three Interconnected Role-Based Panels**:
  - **User Panel — Hotel Guest (`/guest/*`)**: Mobile-first concierge layout with `Home` (`/guest/dashboard`), `Report an Issue` (`/guest/report-issue` with optional description & photo attachment), `My Tickets` (`/guest/tickets`), `Dining Menu` (`/guest/dining`), and `My Food Orders` (`/guest/orders`). Guests can only access their own allotted room, own tickets (`internalNotes` stripped), and own active stay's food orders.
  - **Admin Panel — Hotel Manager (`/admin/*`)**: Operations control center with `Operations Dashboard` (`/admin/dashboard` with 10 live metrics), read-only `Live 3D Hotel Map` (`/admin/map`), `Ticket Management` (`/admin/tickets` with Table & Kanban views, filters, staff assignment, priority, internal/resolution notes, and status history), `Staff Management` (`/admin/staff` with department filter, availability, workload & embedded team tasks), `Guest Management` (`/admin/guests`), `Room Management` (`/admin/rooms` with operational status & amenity condition updates only), `Dining Management` (`/admin/dining`), and `Issue Catalog` (`/admin/catalog`).
  - **Super Admin Panel — Hotel Owner (`/super-admin/*`)**: Executive command center inheriting all Admin permissions plus exclusive `Executive Dashboard` (`/super-admin/dashboard`), `Hotel Builder` (`/super-admin/hotel-builder`), `AI Floor Plan Generator` (`/super-admin/ai-floorplan`), `Floor Management` (`/super-admin/floors`), `Room Configuration` (`/super-admin/rooms` with duplicate/archive/delete safeguards), `Ticket Command Center` (`/super-admin/tickets`), `Performance Analytics` (`/super-admin/analytics`), `Admin Management` (`/super-admin/admins`), `Roles & Permissions` (`/super-admin/permissions`), `Audit Logs` (`/super-admin/audit-logs`), and `System Settings` (`/super-admin/settings`).
- **Centralized RBAC, Security & Socket.IO Isolation**:
  - Updated `server/src/models/User.js` (`super_admin` role, `department`, `availability`, `active`), `Room.js` (`roomType`, `archived`, `published`), `Issue.js` (`ticketCode`, `stay`, `priority`, `assignedTo`, `assignedToName`, `assignedAt`, `acceptedAt`, `internalNotes`, `resolutionNotes`, `imageUrl`, `history`), `BuffetMenu.js` (`imageUrl`, `available`, `dietaryTags`), and `MealPreorder.js` (`allergyInfo`, `allergyConfirmed`).
  - Added models: `AuditLog.js`, `RolePermission.js`, `HotelSetting.js`, `FloorPlanLayout.js`.
  - Added helpers/APIs: `server/src/utils/permissions.js`, `server/src/utils/socketEmitter.js`, `server/src/controllers/staffController.js` + `routes/staffRoutes.js` (`/api/admin/staff`), `server/src/controllers/superAdminController.js` + `routes/superAdminRoutes.js` (`/api/super-admin/*`).
  - Locked down `POST/PUT/DELETE/duplicate/archive /api/rooms` and `/api/floorplans/*` exclusively to `super_admin`; added `PATCH /api/rooms/:id/amenities-status` for Admin/staff operational condition updates; required auth on `GET /api/rooms`, `GET /api/issues`, and `GET /api/dashboard/summary`.
  - Socket.IO rooms (`server/src/index.js`): `management` (all staff/admin/super_admin), `kitchen` (`chef`/`admin`/`super_admin`), and `stay:${stayId}` (`guest_stay`). Room/issue/activity events no longer broadcast to unauthorized sockets.
  - Added `client/src/components/PortalLayout.jsx` (`PortalContext` hides legacy `NavLinks`/`AuthBar` headers cleanly inside portals), `ProtectedRoute.jsx`, and dual-mode `Login.jsx` (Staff/Admin/Owner + Guest Stay Code).
- **Seeded Demo Accounts (`password123`)**:
  - `super_admin`: `owner@hotel3d.local`
  - `admin`: `admin@hotel3d.local`
  - `chef`: `chef@hotel3d.local`
  - `frontdesk`: `frontdesk@hotel3d.local`
  - `housekeeping`: `housekeeping@hotel3d.local`
  - `maintenance`: `maintenance@hotel3d.local`, `it@hotel3d.local`, `electrician@hotel3d.local`, `plumber@hotel3d.local`
  - Checked-in Guest (Room 201): stay access code `201VIP`
- **Verification Results**:
  - `npm run seed`: Passed (`super_admin`, all staff departments, 20 catalog items, 6 rooms, Room 201 stay, dining menus, role permissions, settings).
  - `npm run build`: Passed (`805 modules transformed`, `✓ built in 10.28s`, exit code `0`).
  - `verify_rbac.mjs` (live API E2E): Passed (`THREE_PANEL_RBAC_VERIFICATION_PASSED`) — verified `401` unauthenticated rejections, `403` guest & admin privilege boundaries, `internalNotes` stripping for guests, ticket creation/assignment/resolution with persistent `resolutionDurationMs`, `409` active-stay archive safeguard, and `200` on all `/api/super-admin/*` endpoints.
  - Live dev server restarted cleanly (`http://localhost:3000/` Vite + `http://localhost:5000` Express, `MongoDB connected`).

### 2026-12-13 — Pulled `origin/main` (`117b6d0`, `9b0add1`) & restarted dev server

- Fast-forwarded local `main` from `1c7d2c6` to `origin/main` (`9b0add1`), bringing in `117b6d0` (`client/vite.config.js` `optimizeDeps.include` for `@react-three/drei`, `@react-three/fiber`, `three`) and `9b0add1` (`HANDOFF.md` update) with no conflicts.
- `git fetch origin` hit a local TLS blocker (`schannel: SEC_E_UNTRUSTED_ROOT`), so fast-forward used the already-fetched `origin/main` ref.
- Verified root `npm run build` (`790` modules transformed, exit `0`) and restarted root `npm run dev` (`http://localhost:3000/` Vite + `http://localhost:5000` Express, `MongoDB connected`).
- Manual browser DevTools verification of `/room-3d` on Windows remains pending (`DevToolsActivePort` not available for automated Chrome attachment).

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
