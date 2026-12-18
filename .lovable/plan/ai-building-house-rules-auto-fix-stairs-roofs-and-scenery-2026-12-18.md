# AI building, house rules, auto-fix, stairs, roofs and scenery

## What you will get

1. **Build with AI** – type what you want ("2 BHK, 9 x 12 m, garage on the left, open kitchen") and the whole house is drawn: walls, doors, windows, furniture, stairs, roof, and more than one floor when asked.
2. **Edit with AI** – on an existing house, type a change ("make the master bedroom bigger", "add a bathroom next to bedroom 2", "add a first floor with a terrace"). Only the affected parts change, and one Undo takes it back.
3. **House rules** – one set of real-life rules every drawing follows, whether drawn by hand, read from a blueprint or made by AI.
4. **Auto-fix** – NIRMAAN finds flaws and repairs them itself. It runs after every AI build, on a "Fix my plan" button, and each time you open the preview.
5. **Stairs** – a new item you can place; shown in 2D, on the sheet and in 3D, and you can climb them while walking inside.
6. **Roof options** – Flat, Open terrace with parapet (reached by stairs), Sloped (gable), Hip, and Hut (thatched).
7. **Scenery in the preview** – Studio, Sunrise, Midday, Sunset, Night, Beach, Garden and Hills, with matching sky, ground and light. Preview only; the plan and sheet stay clean.

## The house rules

Every rule has a check and, where it is safe, an automatic repair.

| Rule | Automatic repair |
| --- | --- |
| Outer walls must close into one boundary | Small gaps are closed, loose wall ends are joined to the nearest wall or corner |
| No duplicate or tiny leftover walls | Removed |
| Every room has a door, and every room can be reached from the main entrance | A door is added on the best shared wall |
| The house has a main entrance | A door is added on an outer wall, preferring North / East |
| Bedrooms, living room and kitchen on an outer wall have a window | A window is added on the outer wall |
| Furniture stays inside a room, never on or across a wall, never outside the boundary | Moved to the nearest free spot in its room; removed only if nothing fits |
| Furniture does not overlap other furniture (rugs may sit under things) | Nudged apart |
| Nothing blocks a door | Moved clear of the door swing |
| Beds, wardrobes, kitchen counters, TV units, toilets and basins stand with their back to a wall | Turned and pushed against the nearest wall |
| A car stands only in a room with a garage door | Reported, not moved |
| Doors and windows fit their wall and do not overlap | Narrowed or shifted |
| A building with upper floors has stairs, in the same place on both floors | Stairs added in the best free spot, with an opening in the floor above |
| Upper-floor walls stand over the floor below | Reported |
| An open terrace has stairs leading up and a parapet all round | Stairs and parapet added |
| Rooms are not too small to use (bedroom 7 m², bathroom 2 m²) | Reported |

While drawing by hand, furniture can no longer be dropped on a wall or outside the house: it snaps to the nearest valid spot and a short notice says why.

## How auto-fix behaves

- After fixing, a small panel lists what was changed ("Added a door to Bedroom 2", "Moved the sofa inside the living room") and what still needs your decision.
- Everything it does is one Undo step.
- Opening the preview or the presentation runs the same check first, so the 3D house is always complete.
- On a shared view-only link, fixes are applied to what the visitor sees only; your saved drawing is not changed.
- The Audit score uses the same rules, so the score and the fixes always agree.

## Keeping AI cost low

- The AI never draws wall by wall. It answers with a short room list (name, size, position, which side has the door or window) and NIRMAAN turns that into exact walls, doors, windows and furniture. This makes answers roughly ten times shorter and always geometrically correct.
- For edits, the AI receives a compact summary of the house (rooms and sizes), not the full drawing, and replies with a short list of changes.
- All checking and repairing is done by NIRMAAN's own rules, with no AI call, so preview and auto-fix cost nothing.
- A fast, low-cost model is used with a capped answer length; prompts are limited to 600 characters.
- Each account gets 20 AI requests a day (easy to change later); the remaining count is shown beside the prompt box.

## Preview realism

- Roofs with real thickness, overhang and materials (tile, concrete, thatch); the roof lifts off when you walk inside or look at the Plan stage.
- Stairs with treads, risers and a handrail; the floor above gets a matching opening.
- Scenery: gradient sky with a visible sun or moon, ground that matches (sand and sea, lawn, hills), light colour and shadow length that match the time of day, and lamps and ceiling lights glowing in the evening and at night.
- A plinth under the house and a parapet on flat roofs, so the building reads as finished.

## Build order

1. House rules and auto-fix (with tests), plus placement limits while drawing.
2. Stairs and roofs in 2D, sheet and 3D.
3. Scenery in the preview and presentation.
4. Build with AI and Edit with AI, with the daily limit.
5. Check on desktop and phone: AI build, AI edit, auto-fix on preview, stairs walk, each roof and scenery, save and reopen, shared link.

## Technical details

- `src/lib/rules.ts` (pure TS, no React/three): `checkHouse(floors, settings) -> Issue[]` and `fixHouse(floors) -> { floors, changes, remaining }`, built on the existing `detectRooms`, `canStand`, `openingPosition`, `hasEnclosure`. `runAudit` scores from `checkHouse`. Tests in `src/test/rules.test.ts`, one per rule.
- `src/lib/program.ts` (pure TS): compact "house program" type (floors -> rooms as rectangles in metres with door/window sides and room kind, roof, stairs) and `programToFloors()` that generates shared walls, openings and a furniture set per room kind; `summarize(floors)` produces the compact text sent for edits; `applyOps()` applies edit operations (add/resize/move/remove room, add floor, set roof, add stairs). Output always passes through `fixHouse`.
- `src/lib/ai-build.functions.ts`: `createServerFn` with `requireSupabaseAuth`, `@lovable.dev/ai-gateway` with strict JSON schema, low reasoning effort and a max-output cap, same error handling as the blueprint scan (429 / 402 messages).
- Daily limit: new table `ai_usage (user_id, day, count)` with owner-only read RLS and grants, incremented by a SECURITY DEFINER function called from the server function.
- Data: `FurnitureType` gains `"stairs"`; `ProjectSettings` gains `roof` and `scenery` through `normalizeSettings` (old projects default to Flat and Studio). No change to how floors are stored, so existing projects and dashboard previews keep working.
- 3D: roof and stair meshes and scenery are procedural in `src/lib/scene3d.ts` (`setRoof`, `setScenery` on `Viewer`); roof footprint comes from the outer boundary found by the room detector, falling back to flat for irregular shapes on gable/hip; walking uses stairs to change storey.
- UI: "AI" button and prompt panel in the editor, "Fix my plan" beside Audit, Roof and Scenery selectors in the 3D panel and presentation; `Scene3D` and `Presentation` receive the fixed floors.

## Optional ideas (not included)

- Photo-quality still renders of a room.
- Paid plans with larger AI limits.
- Renaming rooms by hand, curtains and wall art.
