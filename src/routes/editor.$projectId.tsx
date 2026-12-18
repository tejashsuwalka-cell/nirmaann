import { ThemeToggle } from "@/components/nirmaan/ThemeToggle";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HouseLoader, LoadingStatus, PageLoader } from "@/components/nirmaan/HouseLoader";
import { ArrowLeft, BedDouble, Box, Check, ClipboardCheck, DoorOpen, Eraser, Flower2, LayoutGrid, MousePointer2, PencilRuler, RotateCw, Save, Sofa, SquareDashed, Tv, Car, Warehouse, Trash2, Wand2, Undo2, Redo2, Hand, Minus, Plus, Scan, Magnet, Download, Pause, Play, Columns2, Upload, FileDown, Layers, Share2, Spline, Copy, Sun, Armchair, LampFloor, Utensils, CookingPot, Toilet, Droplets, Laptop, Coffee, RectangleHorizontal, Shirt, Shapes, Presentation as PresentationIcon, Footprints, Sparkles, Hammer, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BlueprintCanvas, type Tool } from "@/components/nirmaan/BlueprintCanvas";
import { Scene3D, type SceneHandle } from "@/components/nirmaan/Scene3D";
import { Presentation } from "@/components/nirmaan/Presentation";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { detectRooms } from "@/lib/rooms";
import { AuditDrawer } from "@/components/nirmaan/AuditDrawer";
import { useAuth } from "@/hooks/useAuth";
import { useLayoutHistory } from "@/hooks/useLayoutHistory";
import { getProject, saveProject, setSharing } from "@/lib/projects";
import { emptyLayout, type Layout } from "@/lib/layout-types";
import { presetLayout, GRID_SIZE, DOOR_WIDTH, GARAGE_WIDTH, FURNITURE_LABEL } from "@/lib/geometry";
import { editWall, openingPosition, removeItem } from "@/lib/editing";
import { runAudit, type AuditResult } from "@/lib/audit";
import { FLOOR_PRESETS, MATERIAL_PRESETS, type FloorPreset, type MaterialPreset } from "@/lib/scene3d";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { floorName, planToLayout, type Floor } from "@/lib/floors";
import { blueprintSvg } from "@/lib/blueprint-export";
import { scanBlueprint } from "@/lib/blueprint-scan.functions";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Pill, SOFT_SPRING, SPRING } from "@/components/nirmaan/Motion";
import { Compass } from "@/components/nirmaan/Compass";
import { MODES } from "@/components/nirmaan/ProfileDialog";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DEFAULT_SETTINGS, normalizeSettings, type ProjectSettings } from "@/lib/settings";
import { formatArea, formatLength, formatMetres, parseLength, type Units } from "@/lib/units";
import { isCurved, wallLength } from "@/lib/arcs";
import { CITIES, MONTHS, midMonthDay, solarPosition } from "@/lib/sun";
import { EMPTY_PROFILE, profileKey, saveProfile, useProfile, type WorkspaceMode } from "@/lib/profile";
import { directionName } from "@/lib/orientation";
import { buildPreset, type HousePreset } from "@/lib/presets";
import { AiDialog, OutsidePanel, PresetDialog, ReportDialog, type HouseReport } from "@/components/nirmaan/HouseTools";
import { fixHouse } from "@/lib/rules";
import { describeHouse, programText, programToFloors } from "@/lib/program";
import { aiBuild } from "@/lib/ai-build.functions";
import type { Outside } from "@/lib/settings";

export const Route = createFileRoute("/editor/$projectId")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Blueprint Editor — NIRMAAN" },
    { name: "description", content: "Draft your floor plan in 2D and explore it in 3D." },
    { property: "og:title", content: "Blueprint Editor — NIRMAAN" },
    { property: "og:description", content: "Draft your floor plan in 2D and explore it in 3D." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Editor,
});

const TOOL_BUTTON = "h-12 w-full min-w-0 shrink-0 flex-col gap-0.5 px-0 text-[9px] sm:h-14 sm:w-12 sm:gap-1 sm:text-[10px]";
const TOOLS: { id: Tool; label: string; icon: typeof Sofa }[] = [
  { id: "select", label: "Select", icon: MousePointer2 }, { id: "pan", label: "Pan", icon: Hand },
  { id: "wall", label: "Wall", icon: SquareDashed }, { id: "sketch", label: "Sketch", icon: Spline }, { id: "door", label: "Door", icon: DoorOpen },
  { id: "window", label: "Window", icon: LayoutGrid }, { id: "sofa", label: "Sofa", icon: Sofa },
  { id: "bed", label: "Bed", icon: BedDouble }, { id: "plant", label: "Plant", icon: Flower2 }, { id: "tv_unit", label: "TV unit", icon: Tv }, { id: "car", label: "Car", icon: Car },
];
/** The rest of the furniture library, opened from the More button so the tool bar stays compact. */
const MORE: { id: Tool; icon: typeof Sofa }[] = [
  { id: "armchair", icon: Armchair }, { id: "coffee_table", icon: Coffee }, { id: "rug", icon: RectangleHorizontal }, { id: "lamp", icon: LampFloor },
  { id: "dining", icon: Utensils }, { id: "kitchen", icon: CookingPot }, { id: "wardrobe", icon: Shirt }, { id: "desk", icon: Laptop },
  { id: "toilet", icon: Toilet }, { id: "basin", icon: Droplets }, { id: "stairs", icon: TrendingUp },
];

function Editor() {
  const { projectId } = Route.useParams();
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const history = useLayoutHistory();
  const { layout } = history;
  const [name, setName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"2d" | "3d" | "split">("2d");
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [preset, setPreset] = useState<MaterialPreset>("oak");
  const [floorPreset, setFloorPreset] = useState<FloorPreset>("oak");
  const [autoRotate, setAutoRotate] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const userId = user?.id;
  const [viewRevision, setViewRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [showAll, setShowAll] = useState(true);
  const [active, setActive] = useState(0);
  const [ghostOn, setGhostOn] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [exporting, setExporting] = useState<"svg" | "png" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scene = useRef<SceneHandle>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const scan = useServerFn(scanBlueprint);
  const [settings, setSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharing, setSharingBusy] = useState(false);
  const [sunOn, setSunOn] = useState(false);
  const [hour, setHour] = useState(10);
  const [month, setMonth] = useState(() => new Date().getMonth());
  const qc = useQueryClient();
  const profile = useProfile(userId).data;
  const simple = profile?.workspace_mode === "client";
  const { units } = settings;
  const patchSettings = (patch: Partial<ProjectSettings>) => setSettings(v => ({ ...v, ...patch }));
  const sun = useMemo(() => sunOn ? solarPosition(settings.latitude, midMonthDay(month), hour) : null, [sunOn, settings.latitude, month, hour]);
  const switchWorkspace = async () => {
    if (!userId) return;
    const next = { ...(profile ?? EMPTY_PROFILE), workspace_mode: (simple ? "pro" : "client") as WorkspaceMode };
    qc.setQueryData(profileKey(userId), next);
    try { await saveProfile(userId, next); toast.success(`${simple ? "Professional" : "Simple"} workspace`); }
    catch { qc.setQueryData(profileKey(userId), profile ?? null); toast.error("Could not switch workspace. Please try again."); }
  };
  const share = async (on: boolean) => {
    setSharingBusy(true);
    try { setShareToken(await setSharing(projectId, on)); if (!on) toast.success("Sharing stopped — the old link no longer works"); }
    catch { toast.error("Could not update sharing. Please try again."); }
    finally { setSharingBusy(false); }
  };
  const shareUrl = shareToken ? `${window.location.origin}/view/${shareToken}` : "";
  const allFloors = floors.map((f, i) => (i === active ? { ...f, layout } : f));
  const stack = useMemo(() => showAll && allFloors.length > 1 ? allFloors.map(f => f.layout) : undefined, [showAll, floors, active, layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const latest = useRef({ name, floors: allFloors, settings }); latest.current = { name, floors: allFloors, settings };
  const dirty = loaded && JSON.stringify({ name, floors: allFloors, settings }) !== saved;
  // Whole-house changes (AI and auto-fix). One floor changing is a normal Undo step; anything bigger keeps a copy to go back to.
  const [undoHouse, setUndoHouse] = useState<{ floors: Floor[]; active: number; settings: ProjectSettings } | null>(null);
  const [report, setReport] = useState<HouseReport | null>(null);
  const [exterior, setExterior] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiLeft, setAiLeft] = useState<number | null>(null);
  const build = useServerFn(aiBuild);
  const applyHouse = (layouts: Layout[], outside?: Partial<Outside>) => {
    const others = layouts.length === allFloors.length && layouts.every((l, i) => i === active || JSON.stringify(l) === JSON.stringify(allFloors[i]?.layout));
    const mine = layouts[active];
    if (others && mine && !outside) { history.update(mine); setUndoHouse(null); setSelected(null); return; }
    setUndoHouse({ floors: allFloors, active, settings });
    const next = layouts.map((l, i) => ({ id: allFloors[i]?.id ?? `floor_${Date.now()}_${i}`, name: floorName(i), layout: l }));
    const at = Math.min(active, next.length - 1), shown = next[at];
    if (!shown) return;
    // The floor being edited keeps its own Undo steps; only a floor that no longer exists starts afresh.
    setFloors(next); setActive(at); if (at === active) history.update(shown.layout); else history.reset(shown.layout); setSelected(null); setTool("select");
    if (outside) patchSettings({ outside: { ...settings.outside, ...outside } });
  };
  const undoHouseChange = () => {
    const before = undoHouse?.floors[undoHouse.active];
    if (undoHouse && before) {
      setFloors(undoHouse.floors); setSettings(undoHouse.settings);
      if (undoHouse.active === active && history.canUndo) history.back(); else { setActive(undoHouse.active); history.reset(before.layout); }
      setUndoHouse(null);
    } else history.back();
    setSelected(null); setReport(null); toast.success("Changes undone");
  };
  /** Check the house against the rules and repair what can be repaired. Quiet runs (before a preview) only speak up when something changed. */
  const fixPlan = (quiet: boolean) => {
    if (scanning || !allFloors.some(f => f.layout.walls.length)) { if (!quiet) toast.info("Draw some walls first, then I can check the house."); return; }
    const result = fixHouse(allFloors.map(f => f.layout), { north: settings.north, roof: settings.outside.roof });
    if (result.changes.length) applyHouse(result.floors);
    const next: HouseReport = { title: result.changes.length ? "Plan fixed" : "Plan checked", changes: result.changes, remaining: result.remaining };
    if (!quiet) setReport(next);
    else if (result.changes.length) toast.success(`Finished the plan before previewing: ${result.changes.length} fix${result.changes.length > 1 ? "es" : ""}`, { action: { label: "See changes", onClick: () => setReport(next) } });
  };
  const preview = (next: "3d" | "split") => { if (mode === "2d") fixPlan(true); setMode(next); };
  const askAi = async (prompt: string, fresh: boolean) => {
    if (aiBusy) return;
    setAiBusy(true);
    try {
      const layouts = allFloors.map(f => f.layout), existing = fresh ? null : describeHouse(layouts);
      const usable = existing && existing.program.floors.some(f => f.rooms.length) ? existing : null;
      const res = await build({ data: { prompt, ...(usable ? { current: programText({ ...usable.program, roof: settings.outside.roof }) } : {}) } });
      if (res.remaining !== null) setAiLeft(res.remaining);
      if (res.error || !res.program) { toast.error(res.error ?? "The AI builder could not finish. Please try again."); return; }
      const out = programToFloors(res.program, usable ? { ...usable, floors: layouts } : undefined, settings.north);
      applyHouse(out.floors, { roof: res.program.roof });
      setAiOpen(false); setMode(m => (m === "2d" ? "split" : m));
      const rooms = out.floors.reduce((n, l) => n + detectRooms(l).rooms.length, 0);
      setReport({ title: usable ? "House changed" : "House built", note: res.note || `Drew ${rooms} rooms on ${out.floors.length} floor${out.floors.length > 1 ? "s" : ""}.`, changes: [], remaining: fixHouse(out.floors, { north: settings.north, roof: res.program.roof }).remaining });
    } catch (e) { toast.error(e instanceof Error && e.message.length < 120 ? e.message : "The AI builder could not finish. Please try again."); }
    finally { setAiBusy(false); }
  };
  const [presetOpen, setPresetOpen] = useState(false);
  const loadPreset = (p: HousePreset) => {
    if (scanning) return;
    setPresetOpen(false);
    if (!p.program) { update(presetLayout()); setSelected(null); return; }
    scene.current?.exit(); scene.current?.refit();
    applyHouse(buildPreset(p, settings.north), p.outside);
    setPreset(p.finish); setExterior(true); setMode(m => (m === "2d" ? "split" : m));
    toast.success(`${p.name} is ready. Press the footsteps button to walk inside.`);
  };
  const switchFloor = (i: number) => { const floor = allFloors[i]; if (scanning || i === active || !floor) return; setUndoHouse(null); setFloors(allFloors); setActive(i); history.reset(floor.layout); setSelected(null); setTool("select"); };
  const addFloor = () => { if (scanning) return; setUndoHouse(null); const next = [...allFloors, { id: `floor_${Date.now()}`, name: floorName(allFloors.length), layout: { ...emptyLayout(), walls: layout.walls.map(w => ({ ...w })) } }]; setFloors(next); setActive(next.length - 1); const added = next.at(-1); if (added) history.reset(added.layout); setSelected(null); toast.success("New floor added with the walls of the floor below"); };
  const removeFloor = () => { const floor = allFloors[active]; if (scanning || active === 0 || !floor || !confirm(`Delete ${floor.name}?`)) return; setUndoHouse(null); const next = allFloors.filter((_, i) => i !== active).map((f, i) => i === 0 ? f : { ...f, name: floorName(i) }); setFloors(next); setActive(active - 1); const below = next[active - 1]; if (below) history.reset(below.layout); setSelected(null); };

  useEffect(() => { if (!loading && !user) nav({ to: "/login" }); }, [loading, user, nav]);
  useEffect(() => {
    if (!userId) return;
    let active = true; setLoadError(null); setLoaded(false);
    getProject(projectId).then(p => {
      if (!active) return;
      if (!p) { setLoadError("Project not found or you do not have access"); return; }
      const value = { walls: p.walls ?? [], doors: p.doors ?? [], windows: p.windows ?? [], furniture: p.furniture ?? [] };
      const fl: Floor[] = [{ id: "ground", name: floorName(0), layout: value }, ...(p.floors ?? [])];
      const st = normalizeSettings(p.settings);
      setName(p.name); setFloors(fl); setActive(0); history.reset(value); setSettings(st); setShareToken(p.share_token ?? null); setSaved(JSON.stringify({ name: p.name, floors: fl, settings: st })); setLoaded(true);
    }).catch(() => { if (active) setLoadError("Could not load this project"); });
    return () => { active = false; };
  }, [userId, projectId, retry, history.reset]);

  // Any ordinary edit makes the kept whole-house copy stale, so it is dropped.
  const update = useCallback((value: Layout) => { setUndoHouse(null); history.update(value); }, [history.update]);
  const save = useCallback(async () => {
    if (saving) return;
    const snapshot = latest.current; setSaving(true);
    const cleanName = snapshot.name.trim() || "Untitled Project";
    try {
      const [ground, ...upper] = snapshot.floors;
      if (!ground) throw new Error("No floor to save");
      await saveProject(projectId, cleanName, ground.layout, upper, snapshot.settings);
      if (latest.current.name === snapshot.name) setName(cleanName);
      setSaved(JSON.stringify({ name: cleanName, floors: snapshot.floors, settings: snapshot.settings })); toast.success("Project saved");
    } catch { toast.error("Could not save. Your changes are still here; please try again."); }
    finally { setSaving(false); }
  }, [projectId, saving]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", leave); return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  const selWall = layout.walls.find(w => w.id === selected);
  const selFurn = layout.furniture.find(f => f.id === selected);
  const selOpening = [...layout.doors, ...layout.windows].find(o => o.id === selected);
  const selDoor = layout.doors.find(d => d.id === selected);
  const selWindow = layout.windows.find(w => w.id === selected);
  const deleteSelected = useCallback(() => { if (selected) { update(removeItem(layout, selected)); setSelected(null); } }, [selected, layout, update]);
  const back = () => { if (undoHouse) undoHouseChange(); else history.back(); setSelected(null); setTool("select"); };
  const forward = useCallback(() => { history.forward(); setSelected(null); setTool("select"); }, [history.forward]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (scanning) return;
      const target = e.target as HTMLElement;
      if (target.closest("input,textarea,select,[contenteditable=true]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? forward() : back(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); forward(); return; }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelected(); }
      if (e.key === "Escape") { setSelected(null); setTool("select"); }
      if (e.key.toLowerCase() === "r" && selFurn) update({ ...layout, furniture: layout.furniture.map(f => f.id === selected ? { ...f, rotation: (f.rotation + 45) % 360 } : f) });
      if (!mod && e.key.toLowerCase() === "v") setTool("select");
      if (!mod && e.key.toLowerCase() === "w") setTool("wall");
      if (!mod && e.key.toLowerCase() === "h") setTool("pan");
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [back, forward, save, deleteSelected, selFurn, layout, selected, update, scanning]);
  const resizeOpening = (width: number) => {
    if (!selOpening) return;
    const position = openingPosition(layout, selOpening.x, selOpening.y, width, selOpening.id, selOpening.wallId);
    if (!position) { toast.error("This opening would overlap another or exceed the wall."); return; }
    update({ ...layout, doors: layout.doors.map(d => d.id === selected ? { ...d, ...position, width } : d), windows: layout.windows.map(w => w.id === selected ? { ...w, ...position, width } : w) });
  };
  /** Switch the selected door between a hinged door and a wide overhead garage door, widening it when the wall has room. */
  const toggleGarage = () => {
    if (!selDoor) return;
    const garage = selDoor.kind !== "garage", width = garage ? Math.max(selDoor.width, GARAGE_WIDTH) : Math.min(selDoor.width, DOOR_WIDTH);
    const position = openingPosition(layout, selDoor.x, selDoor.y, width, selDoor.id, selDoor.wallId);
    const { kind: _kind, ...plain } = selDoor;
    update({ ...layout, doors: layout.doors.map(d => d.id !== selDoor.id ? d : { ...plain, ...(position ? { ...position, width } : {}), ...(garage ? { kind: "garage" as const } : { swing: selDoor.swing ?? "left" }) }) });
    if (garage && !position) toast.info("This wall is too short to widen the door — it stays the same width.");
  };
  const exportImage = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Floor plan canvas"]');
    if (!canvas) return;
    const a = document.createElement("a"); a.download = `${name || "floor-plan"}.png`; a.href = canvas.toDataURL("image/png"); a.click();
  };
  const exportBlueprint = async (format: "svg" | "png") => {
    if (exporting) return;
    setExporting(format);
    let url: string | undefined;
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const css = getComputedStyle(document.documentElement);
      const col = (t: string) => {
        const c = document.createElement("canvas").getContext("2d");
        if (!c) throw new Error("Image export unavailable");
        c.fillStyle = css.getPropertyValue(t).trim(); c.fillRect(0, 0, 1, 1);
        const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return `rgb(${r},${g},${b})`;
      };
      const floor = allFloors[active];
      if (!floor) return;
      const { svg, width, height } = blueprintSvg(layout, { title: name || "Untitled Project", floor: floor.name, date: new Date().toLocaleDateString(), units, north: settings.north, brand: { name: profile?.business_name, registration: profile?.registration_no, phone: profile?.phone, logo: profile?.logo } }, { paper: col("--blueprint-paper"), ink: col("--blueprint-ink"), faint: col("--blueprint-faint") });
      const file = `${(name || "blueprint").replace(/[^\w-]+/g, "-")}-${floor.name.replace(/\s+/g, "-").toLowerCase()}`;
      url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const download = (href: string, ext: string) => { const a = document.createElement("a"); a.download = `${file}.${ext}`; a.href = href; a.click(); };
      if (format === "svg") { download(url, "svg"); return; }
      const img = new Image();
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error("Could not prepare the blueprint")); img.src = url ?? ""; });
      const c = document.createElement("canvas"); c.width = width * 3; c.height = height * 3;
      const ctx = c.getContext("2d"); if (!ctx) throw new Error("Image export unavailable");
      ctx.scale(3, 3); ctx.drawImage(img, 0, 0); download(c.toDataURL("image/png"), "png");
    } catch { toast.error("Could not export this blueprint. Please try again."); }
    finally { if (url) { const source = url; setTimeout(() => URL.revokeObjectURL(source), 1000); } setExporting(null); }
  };
  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast.error("Only a house blueprint image works here — please upload a PNG, JPG or WebP of your floor plan."); return; }
    if (file.size > 4_000_000) { toast.error("Please use a blueprint image under 4 MB."); return; }
    setScanning(true);
    try {
      const image = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Could not open this image. Please try again.")); r.readAsDataURL(file); });
      const { plan, error } = await scan({ data: { image } });
      if (error || !plan) { toast.error(error ?? "Could not read this blueprint."); return; }
      const next = planToLayout(plan);
       if (!next.walls.length) { toast.error("This doesn't look like a house blueprint — please upload a clear floor plan image."); return; }
      if (layout.walls.length && !confirm("Replace this floor with the scanned plan? You can undo this.")) return;
      update(next); setSelected(null); setMode(m => m === "3d" ? "split" : m);
      const garages = next.doors.filter(d => d.kind === "garage").length, items = next.furniture.length;
      toast.success(`Drew ${next.walls.length} walls, ${next.doors.length - garages} doors, ${next.windows.length} windows${garages ? `, ${garages} garage door${garages > 1 ? "s" : ""}` : ""}${items ? ` and ${items} furnishing${items > 1 ? "s" : ""}` : ""} — check the lengths`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read this blueprint."); }
    finally { setScanning(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  if (loadError) return <div className="grid min-h-screen place-items-center"><div className="space-y-5 text-center"><h1 className="text-2xl">{loadError}</h1><Button onClick={() => setRetry(r => r + 1)}>Retry</Button><Button variant="outline" asChild><Link to="/dashboard">Your projects</Link></Button></div></div>;
  if (!loaded) return <PageLoader label="Loading project" />;

  const toolButton = (t: (typeof TOOLS)[number]) => <Button key={t.id} variant="ghost" disabled={mode === "3d"} aria-label={t.label} aria-pressed={tool === t.id} title={t.id === "select" ? "Select — tap an item, then drag it to move it" : t.id === "pan" ? "Pan — drag to move around the drawing" : t.label} className={`relative isolate hover:bg-transparent ${TOOL_BUTTON}`} onClick={() => { setTool(t.id); setSelected(null); }}>{tool === t.id && <Pill group="tool" />}<t.icon />{t.label}</Button>;
  const selectedLabel = selWall ? "Wall" : selDoor ? (selDoor.kind === "garage" ? "Garage door" : "Door") : selWindow ? "Window" : selFurn ? FURNITURE_LABEL[selFurn.type] : "Project";
  const rooms = detectRooms(layout);
  const moreTool = MORE.find(m => m.id === tool);
  return <div className="editor-shell bg-background">
    <header className="studio-header flex flex-wrap items-center gap-2 px-3 py-3">
      <Button variant="ghost" size="icon" aria-label="Back to Dashboard" onClick={() => { if (!dirty || confirm("Leave without saving your changes?")) nav({ to: "/dashboard" }); }}><ArrowLeft /></Button>
      <Input aria-label="Project name" value={name} onChange={e => setName(e.target.value)} className="w-40 flex-1 border-0 bg-transparent font-medium shadow-none sm:max-w-64" />
      <span className="text-xs text-muted-foreground">{saving ? <span className="flex items-center gap-1"><HouseLoader label="Saving project" />Saving…</span> : dirty ? "Unsaved" : <span className="flex items-center gap-1"><Check className="size-3 text-success" />Saved</span>}</span>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1" inert={scanning}>
        <ThemeToggle />
        <Button variant="ghost" size="sm" aria-label={`Workspace: ${simple ? "Simple" : "Professional"}. Switch`} title={`Switch to the ${simple ? "Professional" : "Simple"} workspace`} onClick={switchWorkspace}>{MODES.find(m => m.id === (simple ? "client" : "pro"))?.short}</Button>
        <Button variant="outline" onClick={save} disabled={saving} aria-label="Save layout">{saving ? <HouseLoader label="Saving" /> : <Save />}<span className="hidden sm:inline">Save</span></Button>
        <Button variant="outline" onClick={() => setShareOpen(true)} aria-label="Share"><Share2 /><span className="hidden sm:inline">Share</span></Button>
        <Button variant="outline" onClick={() => setAiOpen(true)} aria-label="Build with AI" title="Describe a house and have it drawn, or change this one, in your own words"><Sparkles /><span className="hidden sm:inline">AI</span></Button>
        <Button variant="outline" onClick={() => fixPlan(false)} aria-label="Fix my plan" title="Find unfinished walls, rooms without doors, misplaced furniture and missing stairs, and repair them"><Hammer /><span className="hidden sm:inline">Fix my plan</span></Button>
        <Button variant="outline" onClick={() => { fixPlan(true); setPresenting(true); }} aria-label="Present" title="Full-screen presentation with room areas and a walk inside"><PresentationIcon /><span className="hidden sm:inline">Present</span></Button>
        <Button onClick={() => setAudit(runAudit(layout, settings.north))} aria-label="Audit"><ClipboardCheck />Audit</Button>
      </div>
    </header>
    <div className="studio-header flex flex-wrap items-center justify-between gap-2 px-4 py-2">
      <div className="flex flex-wrap gap-1">{([["2d", "2D Blueprint", PencilRuler], ["3d", "3D Perspective", Box], ["split", "Split view", Columns2]] as const).map(([id, text, Icon]) => <Button key={id} size="sm" variant="ghost" className="relative isolate hover:bg-transparent" aria-pressed={mode === id} onClick={() => (id === "2d" ? setMode(id) : preview(id))}>{mode === id && <Pill group="mode" />}<Icon />{text}</Button>)}</div>
      <div className="flex max-w-full flex-wrap items-center gap-1"><div role="group" aria-label="Units" className="mr-1 flex rounded-md border border-border p-0.5">{([["m", "Metres"], ["ft", "Feet & inches"]] as [Units, string][]).map(([u, title]) => <button key={u} type="button" title={title} aria-label={title} aria-pressed={units === u} onClick={() => patchSettings({ units: u })} className={`press relative isolate rounded-[5px] px-2.5 py-1 font-mono text-xs ${units === u ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{units === u && <Pill group="units" className="rounded-[5px] bg-secondary" />}{u === "m" ? "m" : "ft·in"}</button>)}</div>{mode !== "3d" && <>{!simple && <Button size="icon" variant="ghost" title="Grid snapping" aria-label="Grid snapping" aria-pressed={snapEnabled} className={snapEnabled ? "text-primary" : "text-muted-foreground"} onClick={() => setSnapEnabled(s => !s)}><Magnet /></Button>}<Button size="icon" variant="ghost" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}><Minus /></Button><span className="w-12 text-center font-mono text-xs">{Math.round(zoom * 100)}%</span><Button size="icon" variant="ghost" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, z + 0.25))}><Plus /></Button><Button size="icon" variant="ghost" aria-label="Reset view" title="Reset view" onClick={() => { setZoom(1); setViewRevision(v => v + 1); }}><Scan /></Button><Button size="icon" variant="ghost" aria-label="Export PNG" title="Export PNG" onClick={exportImage}><Download /></Button></>}</div>
    </div>
    <div className="studio-header flex flex-wrap items-center gap-1 px-4 py-2" aria-label="Floors">
      <Layers className="mr-1 size-4 text-muted-foreground" />
      {allFloors.map((f, i) => <Button key={f.id} size="sm" disabled={scanning} variant="ghost" className="relative isolate hover:bg-transparent" aria-pressed={i === active} onClick={() => switchFloor(i)}>{i === active && <Pill group="floor" />}{f.name}</Button>)}
      <Button size="sm" variant="outline" disabled={scanning} onClick={addFloor}><Plus />Add floor</Button>
      {active > 0 && <>{!simple && <Button size="sm" variant="ghost" aria-pressed={ghostOn} className={ghostOn ? "text-primary" : "text-muted-foreground"} onClick={() => setGhostOn(g => !g)}>Show floor below</Button>}<Button size="sm" variant="ghost" className="text-destructive" disabled={scanning} onClick={removeFloor}><Trash2 />Delete floor</Button></>}
      <div className="ml-auto flex flex-wrap gap-1">
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Blueprint image" onChange={e => onUpload(e.target.files?.[0])} />
        <Button size="sm" variant="outline" disabled={scanning} onClick={() => fileRef.current?.click()}>{scanning ? <HouseLoader label="Reading blueprint" /> : <Upload />}{scanning ? "Reading plan…" : "Upload blueprint"}</Button>
        {!simple && <Button size="sm" variant="outline" disabled={!!exporting || scanning} onClick={() => exportBlueprint("svg")}>{exporting === "svg" ? <HouseLoader label="Exporting blueprint" /> : <FileDown />}Blueprint SVG</Button>}
        <Button size="sm" variant="outline" disabled={!!exporting || scanning} onClick={() => exportBlueprint("png")}>{exporting === "png" ? <HouseLoader label="Exporting blueprint" /> : <FileDown />}Blueprint PNG</Button>
      </div>
    </div>
    <div className="relative" aria-busy={scanning}><main className="editor-grid" inert={scanning}>
      <nav className="editor-tools" aria-label="Drawing tools"><div className="editor-toolbar">
        {TOOLS.slice(0, 6).map(toolButton)}
        <Button variant="ghost" title="Undo (Ctrl/⌘ Z)" aria-label="Undo" disabled={!history.canUndo} className={TOOL_BUTTON} onClick={back}><Undo2 />Undo</Button>
        <Button variant="ghost" title="Redo (Ctrl/⌘ Shift Z)" aria-label="Redo" disabled={!history.canRedo} className={TOOL_BUTTON} onClick={forward}><Redo2 />Redo</Button>
        {TOOLS.slice(6).map(toolButton)}
        <Popover open={moreOpen} onOpenChange={setMoreOpen}><PopoverTrigger asChild><Button variant="ghost" disabled={mode === "3d"} aria-label="More furniture" aria-pressed={!!moreTool} title="More furniture: dining, kitchen, bathroom, rugs and lamps" className={`relative isolate hover:bg-transparent ${TOOL_BUTTON}`}>{moreTool && <Pill group="tool" />}{moreTool ? <moreTool.icon /> : <Shapes />}More</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-2"><p className="px-2 pb-2 pt-1 font-mono text-[10px] text-muted-foreground">FURNITURE LIBRARY</p><div className="grid grid-cols-2 gap-1">{MORE.map(m => <Button key={m.id} variant={tool === m.id ? "secondary" : "ghost"} size="sm" className="justify-start gap-2" aria-pressed={tool === m.id} onClick={() => { setTool(m.id); setSelected(null); setMoreOpen(false); }}><m.icon />{FURNITURE_LABEL[m.id as keyof typeof FURNITURE_LABEL]}</Button>)}</div></PopoverContent>
        </Popover>
        <Button variant="ghost" title="Delete the selected item (Delete key)" aria-label="Delete selected" disabled={!selected || mode === "3d"} className={`${TOOL_BUTTON} text-destructive`} onClick={deleteSelected}><Trash2 />Delete</Button>
        <Button variant="ghost" title="Load a ready-made house" aria-label="Preset" className={TOOL_BUTTON} onClick={() => setPresetOpen(true)}><Wand2 />Preset</Button>
        <Button variant="ghost" title="Clear layout" aria-label="Clear" className={`${TOOL_BUTTON} text-destructive`} onClick={() => { if (confirm("Clear this layout? You can undo this.")) { update(emptyLayout()); setSelected(null); } }}><Eraser />Clear</Button>
      </div></nav>
      <section className={`editor-stage relative min-w-0 ${mode === "split" ? "editor-split" : ""}`}>
        {mode !== "3d" && <div className="min-w-0 p-2 sm:p-6"><div className="relative"><BlueprintCanvas units={units} key={viewRevision} layout={layout} below={allFloors[active - 1]?.layout} onChange={update} tool={tool} selectedId={selected} onSelect={setSelected} zoom={zoom} onZoom={setZoom} snapEnabled={snapEnabled} onNotice={toast.error} ghost={active > 0 && ghostOn ? allFloors[active - 1]?.layout : undefined} /><Compass angle={settings.north} onChange={north => patchSettings({ north })} className="absolute right-2 top-2" /></div><div className="mt-3 flex justify-between border-t border-border pt-3 font-mono text-[10px] text-muted-foreground"><span>PLAN / {String(active).padStart(2, "0")} · {allFloors[active]?.name}</span><span>1 GRID = {formatLength(GRID_SIZE, units, 0)}</span><span>N {Math.round(settings.north)}°</span></div></div>} {mode !== "2d" && <motion.div initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={SOFT_SPRING} className="relative min-w-0"><Scene3D ref={scene} layout={layout} stack={stack} storey={active} preset={preset} floorPreset={floorPreset} autoRotate={autoRotate} north={settings.north} sun={sun} outside={settings.outside} exterior={exterior} controls explore className={mode === "split" ? "split-scene w-full" : "h-[58dvh] min-h-[340px] w-full sm:h-[70dvh] sm:min-h-[380px]"} />{allFloors.length > 1 && <Button className="absolute bottom-4 left-4" variant={showAll ? "default" : "outline"} onClick={() => setShowAll(v => !v)} aria-pressed={showAll}>{showAll ? "All floors" : "This floor only"}</Button>}<Button className="absolute bottom-4 right-4" variant="outline" onClick={() => setAutoRotate(a => !a)} aria-label={autoRotate ? "Pause orbit" : "Start orbit"}>{autoRotate ? <Pause /> : <Play />}{autoRotate ? "Pause" : "Orbit"}</Button></motion.div>}
      </section>
      <aside className="studio-panel space-y-5 p-5">
        <AnimatePresence mode="wait" initial={false}><motion.div key={`${selected ?? "overview"}-${mode === "3d" ? "3d" : "plan"}`} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10, transition: { duration: 0.12 } }} transition={SPRING} className="space-y-5">
        <div className="flex items-center justify-between"><h2 className="text-lg capitalize">{selectedLabel}</h2><span className="font-mono text-[10px] text-muted-foreground">{selected ? "PROPERTIES" : "OVERVIEW"}</span></div>
        {mode !== "2d" && <div className="space-y-3 border-b border-border pb-5">
          <label className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2"><Sun className="size-4 text-primary" />Sun study</span><Switch checked={sunOn} onCheckedChange={setSunOn} aria-label="Sun study" /></label>
          {sunOn && sun && <>
            <div className="space-y-2 text-xs text-muted-foreground"><div className="flex justify-between"><span>Time of day</span><span className="font-mono text-foreground">{String(Math.floor(hour)).padStart(2, "0")}:{hour % 1 ? "30" : "00"}</span></div><Slider aria-label="Time of day" min={5} max={19} step={0.5} value={[hour]} onValueChange={v => setHour(v[0] ?? hour)} /></div>
            <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Month</span><select aria-label="Month" className="studio-select" value={month} onChange={e => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></label>
            <label className="block space-y-1.5 text-xs text-muted-foreground"><span>City</span><select aria-label="City" className="studio-select" value={CITIES.some(c => c.name === settings.city) ? settings.city : ""} onChange={e => { const c = CITIES.find(c => c.name === e.target.value); if (c) patchSettings({ city: c.name, latitude: c.latitude }); else patchSettings({ city: "" }); }}>{CITIES.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}<option value="">Other (enter latitude)</option></select></label>
            {!CITIES.some(c => c.name === settings.city) && <NumberField label="Latitude (°)" value={settings.latitude} min={-66} max={66} step={0.5} onChange={latitude => patchSettings({ latitude })} />}
            <p className="font-mono text-[10px] leading-relaxed text-muted-foreground">{sun.elevation > 0 ? `SUN IN THE ${directionName(sun.azimuth).toUpperCase()} · ${Math.round(sun.elevation)}° HIGH` : "SUN BELOW THE HORIZON"}</p>
          </>}
        </div>}
        {mode !== "2d" && <div className="border-b border-border pb-5"><OutsidePanel value={settings.outside} onChange={outside => { patchSettings({ outside }); if (outside.roof !== settings.outside.roof || outside.scenery !== settings.outside.scenery || outside.front !== settings.outside.front) setExterior(true); if (outside.roof === "terrace" && settings.outside.roof !== "terrace") toast.info("An open terrace needs stairs — press Fix my plan to add them."); }} exterior={exterior} onExterior={setExterior} /></div>}
        {mode !== "2d" && <div className="space-y-2"><h3 className="text-xs text-muted-foreground">Wall finish</h3>{(Object.keys(MATERIAL_PRESETS) as MaterialPreset[]).map(k => <Button key={k} variant={preset === k ? "secondary" : "outline"} className="w-full justify-start" onClick={() => setPreset(k)}>{MATERIAL_PRESETS[k].label}</Button>)}<h3 className="pt-3 text-xs text-muted-foreground">Floor finish</h3>{(Object.keys(FLOOR_PRESETS) as FloorPreset[]).map(k => <Button key={k} variant={floorPreset === k ? "secondary" : "outline"} className="w-full justify-start" onClick={() => setFloorPreset(k)}>{FLOOR_PRESETS[k].label}</Button>)}</div>} {mode !== "3d" && <>
          {selWall && <>
            <LengthField units={units} label={isCurved(selWall) ? "Span" : "Length"} value={Math.hypot(selWall.x2-selWall.x1,selWall.y2-selWall.y1)/GRID_SIZE} min={0.25} max={36} onChange={v => { const a = Math.atan2(selWall.y2-selWall.y1,selWall.x2-selWall.x1); update(editWall(layout, selWall.id, { x2: selWall.x1+Math.cos(a)*v*GRID_SIZE, y2: selWall.y1+Math.sin(a)*v*GRID_SIZE })); }} />
            <LengthField units={units} label="Curve" value={(selWall.curve ?? 0)/GRID_SIZE} min={-Math.hypot(selWall.x2-selWall.x1,selWall.y2-selWall.y1)/GRID_SIZE/2} max={Math.hypot(selWall.x2-selWall.x1,selWall.y2-selWall.y1)/GRID_SIZE/2} onChange={v => { const next = editWall(layout, selWall.id, { curve: Math.abs(v) < 0.02 ? undefined : v*GRID_SIZE }); if (next === layout && v) toast.error("Remove this wall's doors and windows before curving it."); else update(next); }} />
            {isCurved(selWall) && <p className="font-mono text-[10px] text-muted-foreground">ALONG THE CURVE {formatLength(wallLength(selWall), units)}</p>}
            {!simple && <><LengthField units={units} label="Thickness" value={selWall.thickness/GRID_SIZE} min={0.1} max={1} onChange={v => update(editWall(layout,selWall.id,{thickness:v*GRID_SIZE}))} />
            <LengthField units={units} label="Height" value={(selWall.height ?? 56)/GRID_SIZE} min={2.3} max={6} onChange={v => update(editWall(layout,selWall.id,{height:v*GRID_SIZE}))} /></>}
          </>}
          {selOpening && <LengthField units={units} label="Width" value={selOpening.width/GRID_SIZE} min={0.5} max={6} onChange={v => resizeOpening(v*GRID_SIZE)} />}
          {selWindow && !simple && <><LengthField units={units} label="Window height" value={(selWindow.height ?? 26)/GRID_SIZE} min={0.2} max={2} onChange={v => update({ ...layout, windows: layout.windows.map(w => w.id === selected ? { ...w, height: v*GRID_SIZE } : w) })} /><LengthField units={units} label="Sill height" value={(selWindow.sillHeight ?? 18)/GRID_SIZE} min={0.1} max={1.5} onChange={v => update({ ...layout, windows: layout.windows.map(w => w.id === selected ? { ...w, sillHeight: v*GRID_SIZE } : w) })} /></>}
          {selDoor && selDoor.kind !== "garage" && <Button variant="outline" className="w-full" onClick={() => update({ ...layout, doors: layout.doors.map(d => d.id === selected ? { ...d, swing: d.swing === "right" ? "left" : "right" } : d) })}><RotateCw />Flip swing</Button>}
          {selDoor && <Button variant="outline" className="w-full" onClick={toggleGarage}><Warehouse />{selDoor.kind === "garage" ? "Make standard door" : "Make garage door"}</Button>}
          {selFurn && <><NumberField label="Rotation (°)" value={selFurn.rotation} min={0} max={360} step={15} onChange={v => update({ ...layout, furniture: layout.furniture.map(f => f.id === selected ? { ...f, rotation: v } : f) })} /><NumberField label="Scale" value={selFurn.scale} min={0.5} max={4} onChange={v => update({ ...layout, furniture: layout.furniture.map(f => f.id === selected ? { ...f, scale: v } : f) })} /></>}
          {selected && <Button variant="outline" className="w-full text-destructive" onClick={deleteSelected}><Trash2 />Delete {selectedLabel}</Button>}
        </>}
        </motion.div></AnimatePresence>
        {!selected && <NumberField label="North direction (°)" value={settings.north} min={0} max={359} step={5} onChange={north => patchSettings({ north })} />}
        {!selected && <section aria-label="Rooms" className="border-t border-border pt-5">
          <h3 className="flex items-center justify-between font-mono text-[10px] text-muted-foreground"><span>ROOMS</span><span>{rooms.rooms.length ? formatArea(rooms.area, units) : "—"}</span></h3>
          {rooms.rooms.length ? <ol className="mt-2">{rooms.rooms.map(room => <li key={room.id}><button type="button" disabled={mode === "2d"} onClick={() => scene.current?.walk({ x: room.x, y: room.y })} aria-label={mode === "2d" ? `${room.name}, ${formatArea(room.area, units)}` : `Walk into ${room.name}`} title={mode === "2d" ? undefined : "Step inside this room in 3D"} className="press grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md px-1 py-1.5 text-left text-sm enabled:hover:bg-secondary"><span className="truncate">{room.name}</span><span className="font-mono text-xs text-muted-foreground">{formatArea(room.area, units)}</span>{mode !== "2d" && <Footprints className="size-3.5 text-muted-foreground" />}</button></li>)}</ol> : <p className="mt-2 text-xs text-muted-foreground">Rooms and their areas appear here once walls close all the way round.</p>}
          {rooms.rooms.length > 0 && mode === "2d" && <p className="mt-2 text-xs text-muted-foreground">Open 3D or Split view and tap a room to step inside it.</p>}
        </section>}
        <dl className="space-y-3 border-t border-border pt-5 text-sm">{[["Walls",layout.walls.length],["Doors",layout.doors.length],["Windows",layout.windows.length],["Furniture",layout.furniture.length]].map(([label,count]) => <div key={label} className="flex justify-between"><dt className="text-muted-foreground">{label}</dt><dd className="font-mono">{count}</dd></div>)}</dl>
      </aside>
    </main>{scanning && <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/90 pt-20"><LoadingStatus label="Reading blueprint" /></div>}</div>
    <AuditDrawer result={audit} onClose={() => setAudit(null)} />
    <AiDialog open={aiOpen} onOpenChange={setAiOpen} busy={aiBusy} left={aiLeft} hasHouse={allFloors.some(f => f.layout.walls.length > 0)} canEdit={!!describeHouse(allFloors.map(f => f.layout))?.program.floors.some(f => f.rooms.length)} onSubmit={askAi} />
    <PresetDialog open={presetOpen} onOpenChange={setPresetOpen} hasHouse={allFloors.some(f => f.layout.walls.length > 0)} onPick={loadPreset} />
    <ReportDialog report={report} onClose={() => setReport(null)} onUndo={undoHouseChange} canUndo={!!undoHouse || (!!report?.changes.length && history.canUndo)} />
    {presenting && <Presentation name={name || "Untitled Project"} floors={allFloors} settings={settings} onOutside={outside => patchSettings({ outside })} units={units} business={profile?.business_name} logo={profile?.logo} onClose={() => setPresenting(false)} />}
    <Dialog open={shareOpen} onOpenChange={setShareOpen}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle className="font-display text-3xl font-medium">Share with a client</DialogTitle><DialogDescription>Anyone with the link can look around this plan in 2D and 3D on their phone or computer. They cannot change it and need no account.</DialogDescription></DialogHeader>
      {shareToken ? <div className="space-y-4">
        <div className="flex gap-2"><Input readOnly aria-label="Share link" value={shareUrl} className="font-mono text-xs" onFocus={e => e.currentTarget.select()} /><Button aria-label="Copy link" onClick={async () => { try { await navigator.clipboard.writeText(shareUrl); toast.success("Link copied"); } catch { toast.error("Could not copy — select the link and copy it."); } }}><Copy />Copy</Button></div>
        <p className="text-xs text-muted-foreground">{dirty ? "You have unsaved changes — people see the last saved version." : "People see the last saved version, with your business name if you added one to your profile."}</p>
        <Button variant="ghost" className="text-destructive" disabled={sharing} onClick={() => share(false)}>{sharing && <HouseLoader label="Updating sharing" />}Stop sharing</Button>
      </div> : <Button disabled={sharing} onClick={() => share(true)}>{sharing ? <HouseLoader label="Creating link" /> : <Share2 />}Create view-only link</Button>}
    </DialogContent></Dialog>
  </div>;
}

/** A length the person can type in the project's units; `value` and `onChange` are always metres. */
function LengthField({ label, value, min, max, units, onChange }: { label: string; value: number; min: number; max: number; units: Units; onChange: (metres: number) => void }) {
  const shown = units === "m" ? value.toFixed(2) : formatMetres(value, "ft");
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const name = `${label} (${units === "m" ? "m" : "ft-in"})`;
  const apply = () => { const n = parseLength(draft, units); if (n === null) setDraft(shown); else { onChange(Math.max(min, Math.min(max, n))); setDraft(shown); } };
  return <label className="block space-y-2 text-xs text-muted-foreground"><span>{name}</span><Input aria-label={name} className="font-mono text-foreground" inputMode={units === "m" ? "decimal" : "text"} value={draft} onChange={e => setDraft(e.target.value)} onBlur={apply} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>;
}

function NumberField({ label, value, min, max, step = 0.1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(value.toFixed(2));
  useEffect(() => setDraft(value.toFixed(2)), [value]);
  const apply = () => { const n = Number(draft); if (draft.trim() && Number.isFinite(n)) onChange(Math.max(min, Math.min(max,n))); else setDraft(value.toFixed(2)); };
  return <label className="block space-y-2 text-xs text-muted-foreground"><span>{label}</span><Input aria-label={label} className="font-mono text-foreground" type="number" min={min} max={max} step={step} value={draft} onChange={e => setDraft(e.target.value)} onBlur={apply} onKeyDown={e => { if(e.key === "Enter") e.currentTarget.blur(); }} /></label>;
}
