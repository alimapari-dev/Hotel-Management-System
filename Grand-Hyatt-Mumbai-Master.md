# Grand Hyatt Mumbai | HMS guest walkthrough

Act as creative director, architectural visualizer and senior React/Three.js engineer. Build and test the guest experience in my existing repository. Deliver one uninterrupted, scroll-directed journey through **Grand Hyatt Mumbai Hotel & Residences, Santacruz** into the signed-in guest’s assigned room. The furnished 3D room becomes the service interface. Give the room reveal the most production time.

## Scope and context economy

Read HANDOFF.md once. Inspect only relevant dependencies, GuestView.jsx, auth, api, useRoomSocket, roomGeometry, RoomMesh, IssueSymbol, seed and related server contracts. Actual code governs. Modify the guest frontend and scoped assets only. JavaScript/JSX, React/Vite, Router, Axios, Three.js, R3F, drei, earcut, Socket.IO. Preserve MERN APIs, role guards, all routes, Konva editor, check-in/out, staff, chef, manager and owner flows. No migrations, destructive seeds, new auth, payment, booking or IoT. Keep the existing guest UI usable during loading and failure.

Use the optional Grand-Hyatt-Mumbai-Shotbook.html programmatically. Parse the JSON inside script#reference-data locally. Read only matching shots, rooms, places and photos by ID. If absent, use the hotel sources below. Avoid pasting galleries, unchanged files or this prompt into replies.

## Reference hierarchy

Hyatt determines architecture. The reels determine framing and motion. Follow their on-screen website, excluding the laptop, captions, price overlays and sales copy.

- https://www.instagram.com/reel/DffuXaiTpgO/ — PRIMARY. Aerial establishing shot, property focus, isolated furnished cutaway, discrete zone pins, mini-plan, thumbnail strip, smooth descent to eye level. Replace sales information with My stay.
- https://www.instagram.com/reel/DffwH61ONlf/ — Thin luminous floor highlight, controlled push toward glazing, architectural overview to habitable interior. Highlight only the assigned floor.
- https://www.instagram.com/reel/DfR0HZjSjHa/ — Warm light, polished surfaces, editorial serif titles, measured pauses.
- https://www.instagram.com/reel/Daul3iCMXAI/ — Forward glide, centered thresholds, layered depth and foreground occlusion.

Use https://www.hyatt.com/grand-hyatt/en-US/mumgh-grand-hyatt-mumbai as the property root. Inspect https://www.click360.co.in/virtualtour/Hyatt/new-2022/GrandHyattMum.html and the hotel’s /gallery, /rooms, /rooms/PRES, /dining and /meetings. Official ballroom drawing https://assets.hyatt.com/content/dam/hyatt/hyattdam/documents/2020/07/31/1007/Grand-Hyatt-Mumbai-Floor-Plan-English.pdf

Create original or licensed assets. Use photos for matching materials and proportions. Match Mumbai’s urban garden setting, hotel massing, façade rhythm, water channels, broad courtyards, lower-lobby art and staircase. No fictional palace, beach, tower substitution or suite infinity pool. Identify the hackathon build as an independent concept.

## Locked shot list

These are scroll keyframes. Interpolate continuously between them. Lenses are approximate full-frame equivalents. P numbers identify Hyatt photo references.

| Progress | Direction |
|---|---|
| 0 → 7% | P618 → P0765. Hold the whole façade, then glide above the reflecting garden at dusk. Small title fades on motion. |
| 14 → 21% | P619 → P652. Approach the front drive, ease to 1.55 m, cross the threshold, pass the artwork. |
| 27 → 33% | P654 → P0873. Follow the staircase diagonal, open onto courtyard reflections. |
| 39 → 45% | P0951. Glimpse Fifty Five East. Brief building locator traces the guest floor in champagne light, then return to the lift. |
| 51 → 57% | Follow the validated corridor to the correct door. Open it. Keep the sill anchored as the camera cranes back and up and the ceiling dissolves. |
| 65 → 72% | **Hero hold.** Float the entire furnished room on a softly defocused, warm neutral background. Start at 40° elevation, 55 mm, three-quarter view, 10% framing margin. Hide only obstructing walls. Show partitions, wall thickness, glazing, furniture, textiles and contact shadows. Hold before controls appear. |
| 80 → 87% | Select a zone. Descend into that same geometry at eye height, 28–35 mm. Restore surfaces after the lens clears them. Reveal contextual service actions. |
| 94 → 100% | Turn toward the real patio or window. Settle on a useful interior view and hand control to the guest. Reverse to the cutaway without resetting state. |

Connect unverified spaces with editorial match cuts or a clearly schematic locator. Never present invented routes as real directions. Keep verticals straight, horizon stable and eye adaptation gentle. One normalized scroll driver, arc-length camera paths, damped orientation and delta-time smoothing. Test fast reversals. Pause tour input while orbiting, using a panel or typing. Support wheel, touch, keyboard, Skip to room, Services, Back, Replay and reduced motion.

## One property model

Use metre-based IDs and transforms for site, levels, zones, portals, accessible edges, room polygons, amenity anchors and published viewpoints. Share them across 3D, searchable 2D map, mini-plan, hotspots and route previews. Tag geometry measured, reference-derived or illustrative. Prefer authorized plans and saved HMS data. Calibrate the ballroom drawing using printed dimensions and a second check. Never infer guest corridors from banquet drawings or calculate wall lengths from area alone.

- Arrival and lobby — gardens, drive, parking, valet, reception, concierge, luggage, accessible facilities, lifts, stairs, restrooms and business services. Place only confirmed connections.
- Dining — Fifty Five East buffet, China House, Celini, Soma, Lobby Lounge, Juniper and in-room dining. Show current published hours and availability.
- Banquet and leisure — courtyard, waterfall, Ballroom Garden, Grand Ballroom and Grand Salon subdivisions, foyers, Mahogany, boardrooms, meeting rooms, Club Oasis spa and fitness, outdoor and children’s pools, pool bar. Include Grand Lawns, Grand Showroom and Grand Alfresco as distinct venues. Restrict Grand Club and residence facilities by eligibility.
- Map controls — floor switch, filters, place details, verified step-free paths, return to room, linked published 2:1 panoramas with pan/zoom and location reporting. Keep staff areas, other interiors, internal alerts and private records outside guest payloads.

Register all 22 published accommodation types. Reuse components across standard, deluxe, courtyard, club, patio, suite and apartment variants. Keep furnishings deterministic by room ID. **Showcase only** — a separate 166 m² Presidential Suite demo with two king bedrooms, lounge, dining, study, kitchenette, bar, bathrooms and patio. Use P1002, P345, P348, P344, P346, P0776 and P0774. A live 38 m² King must remain a 38 m² King. Never force this demo into Room 201.

Triangulate concave polygons in either winding. Use saved wall lengths, wallHeight, doors, windows, washroom/back/balcony/plain tags, rotations and plan x/y → scene x/z. Validate clearances and door swings. Fit beds, linens, desks, wardrobe, safe, tea tray, seating, curtains, lamps, outlets, AC, TV, Wi-Fi, minibar where provided, bath fittings, toiletries and towels. Distinguish decorative props from serviceable IDs and actual status.

## Make the room useful

Show small anchored zone pills, a right-side stay card, green lower-right mini-plan with orientation, dark bottom filmstrip of actual views and short labels. Sync active view and highlights both ways. Collapse cards on mobile. Use restrained glass, sharp typography, readable contrast, touch targets and an equivalent accessible service list. Avoid permanent sales banners and floating clutter.

- Preserve stay-code login, JWT and GET /api/guest/my-room. Trust server assignment only. Clear private data and listeners on expiry, checkout or reassignment. Respect 401/403.
- Tap router → Wi-Fi problem → optional note/photo → confirm → pinned ticket. Cover active catalog, power, cleaning, wardrobe, AC, water, towels and DND conflicts. Respect deduplication and maintenance rules.
- Track open → accepted → in progress → resolved, deadline, elapsed time, escalation and final duration from server timestamps. Show direct owner complaint for unresolved or disputed closures. Reconcile scoped sockets after reconnect. Preserve team routing, staff notifications, red manager highlight until last resolution and owner metrics.
- Tap dining table or restaurant → chef-published breakfast/lunch/dinner → veg/non-veg, alternatives, availability, allergens and prep estimates → quantities, dietary notes, custom request, slot and confirmation. Track preparation, declines, readiness and add-ons with separate queue positions and ETAs.
- Verify contracts first. For absent services isolate adapters, label fixtures in explicit demo mode, disable unsupported live actions and document gaps. Never fake successful submissions.

## Rendering and acceptance

Author hero geometry in Blender where available. Use physically based GLBs, bevels, scale-correct materials, baked indirect light, subtle imperfections, selective reflections, moving foliage, water and soft shadows. Use licensed pre-rendered sequences for fixed travel if beneficial. Match camera, lighting and geometry at the handoff into real-time 3D. No flat zooms, generic block models, AI geometry drift or video-only rooms.

Target 3840×2160 at 60 fps or higher when sustainable. Fit as many in-between frames as time and display refresh allow. The 16 keyframes define compositions, never a 16-image animation. Respect display refresh. Use one canvas, progressive loading, KTX2, mesh compression, LOD, instancing, culling, shader warmup and adaptive resolution. Prioritize stable motion. Provide 2D fallback and immediate services. Never preload every room.

Build and verify the full journey, then finish remaining variants and integrations in the same task. Run production build and tests. Check mobile, desktop, irregular 102/103 rooms, wrong-room denial, checkout, reconnect, duplicates, ticket resolution and dining add-ons. Export 16 clean keyframes at the listed stops, plus a short walkthrough capture if supported. Record actual resolution, device, frame times and missing assets. Never label upscales native 4K. Update HANDOFF.md. Report changed paths, commands, measured results, remaining gaps and a 60-second demo. Do not stop at planning.
