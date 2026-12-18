<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

<!-- AGENT-MEMORY:BEGIN -->
- Managed social sign-in uses the generated Lovable helper and returns to the public login page; navigate only after the existing auth hook confirms the session to avoid callback redirect loops.
- The courtyard uses a lighter mobile image, stable small-viewport height and compositor-only motion paused offscreen; page scrolling must not be captured by ordinary canvas wheel input.
- The front-page footer is isolated from workspace routes; its CSS-only loop pauses offscreen and in hidden tabs, while page scrolling stays native to avoid input lag.
- Floor-plan rules (audit scoring, geometry, layout types) live in plain TS under src/lib with no React/three imports, so they stay unit-testable (src/test/audit.test.ts).
- Editing constraints and immutable history operations live in src/lib/editing.ts; canvas drag previews commit once on release so undo restores a complete gesture.
- 3D uses vanilla three.js via src/lib/scene3d.ts (createViewer/buildLayoutGroup); the 2D canvas and 3D share the same pixel coordinates (20px = 1m, offset 360/260).
- Projects persist in the `projects` table (ground-floor layout as jsonb columns, upper floors in `floors` jsonb; blueprint scan/export logic is pure TS in src/lib/floors.ts and blueprint-export.ts, owner-only RLS); auth state comes from src/hooks/useAuth.tsx; dashboard/editor routes are ssr:false because the session lives in the browser.
- Window frame and wall cutouts share bounds from src/lib/window-geometry.ts to prevent mismatched openings; split view draws both from one layout and finish choices remain preview-only.
- Use the shared HouseLoader/LoadingStatus for asynchronous waits; house paths share one timeline and fade together so each loop resets cleanly without changing control dimensions.
- Keep `.env` committed (publishable Cloud values only); removing it from git leaves the published build without its backend URL and blanks the live site.
- Loop animations run regardless of OS reduced-motion (owner requires them visible); the footer keeps its pause control.
- Theme is a `.dark` class on <html> managed by src/lib/theme.ts (boot script in the root head, default light); canvas code reads colour tokens at draw time and redraws on `useTheme()`, while blueprint downloads use the fixed `--blueprint-*` paper tokens so they print the same in either theme.
- Lengths are stored in canvas px/metres only; feet-inches is a display/parse layer in src/lib/units.ts chosen by `projects.settings.units`, so stored drawings never change when units switch.
- Per-project choices (units, north angle, city/latitude) live in `projects.settings` jsonb, read through `normalizeSettings` and saved with the layout; north is degrees clockwise from the sheet top and is shared by the 2D compass, 3D compass, audit and blueprint sheet.
- A curved wall is a normal wall with a signed `curve` bulge (src/lib/arcs.ts); every renderer draws it from `wallPoints`, and doors/windows are restricted to straight walls in `openingPosition`.
- Freehand recognition (src/lib/sketch.ts) is pure TS; animate on a separate overlay and cancel settling ink when its base layout/tool changes, so stale sketches cannot overwrite edits or another floor.
- Business details and the Professional/Simple workspace are one `profiles` row per user (not roles); Simple only hides controls in the UI. The logo is a small data URL on that row so sheets and shared pages need no storage bucket.
- View-only sharing uses `projects.share_token` and the SECURITY DEFINER `get_shared_project` RPC, which returns only that project and the owner's public business fields; do not add an anon SELECT policy on projects or profiles.
- UI motion uses the `motion` package with the shared springs in src/components/nirmaan/Motion.tsx; SSR-rendered above-the-fold content uses CSS (`studio-enter`, `press`) so it never waits on JavaScript, and page scrolling stays native (no scroll-hijacking library).
- NIRMAAN's shared Logo and footer use NirmaanSymbol with a CDN alpha-mask in currentColor for theme contrast; derive the local padded favicon from the same uploaded silhouette to keep the identity consistent. Keep the wordmark spacing exception in the base layer beside the global spacing reset so it takes effect without altering other text.
- Dashboard mobile header and project creation use minmax/auto grids with compact, non-shrinking actions; truncate business names so user content cannot crowd the logo or Sign Out.
- Door hinge mirroring comes from src/lib/door-geometry.ts in canvas, SVG and 3D; vertical sheet dimensions rotate along the wall to remain legible.
- Audit enclosure checks require a connected non-zero-area perimeter cycle as well as the minimum wall count; status colours follow passed, not score alone.
- Import validates openings with openingPosition; 3D scale derives from GRID_SIZE and stack elevations clear actual wall heights via storey-geometry.ts.
- Zoomable 3D viewers own touch gestures; editor tools stay sticky.
- 3D detail is procedural (no model downloads); scans call `@lovable.dev/ai-gateway`; rooms and walk collisions live in pure src/lib/rooms.ts.
- House rules are pure src/lib/rules.ts (`checkHouse`/`fixHouse`) shared by Audit, canvas, AI and the shared page; AI exchanges only the room list in src/lib/program.ts to keep answers small.
- `settings.outside` (roof, front, garden, scenery) is built in src/lib/outdoor3d.ts; the viewer draws on demand, so new viewer setters must call `touch`.
- Ready-made houses are room lists in src/lib/presets.ts drawn through `programToFloors`, so presets, AI houses and auto-fix share one builder; whole-building dressings (portico, balconies, castle towers) are `FRONTS` built in outdoor3d.ts from the building height.
<!-- AGENT-MEMORY:END -->
