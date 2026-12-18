import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { ArrowUpRight, Box, Footprints, Layers, Pause, PencilRuler, Play, Presentation as PresentationIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/nirmaan/Logo";
import { ThemeToggle } from "@/components/nirmaan/ThemeToggle";
import { PageLoader } from "@/components/nirmaan/HouseLoader";
import { BlueprintCanvas } from "@/components/nirmaan/BlueprintCanvas";
import { Scene3D, type SceneHandle } from "@/components/nirmaan/Scene3D";
import { Presentation } from "@/components/nirmaan/Presentation";
import { detectRooms } from "@/lib/rooms";
import { formatArea } from "@/lib/units";
import { Compass } from "@/components/nirmaan/Compass";
import { Reveal } from "@/components/nirmaan/Motion";
import { getSharedProject } from "@/lib/projects";
import { floorName, type Floor } from "@/lib/floors";
import { normalizeSettings } from "@/lib/settings";
import type { Units } from "@/lib/units";
import { fixHouse } from "@/lib/rules";

export const Route = createFileRoute("/view/$token")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Shared floor plan — NIRMAAN" },
    { name: "description", content: "A floor plan shared with you: look around it in 2D and 3D." },
    { property: "og:title", content: "Shared floor plan — NIRMAAN" },
    { property: "og:description", content: "A floor plan shared with you: look around it in 2D and 3D." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: SharedView,
});

function SharedView() {
  const { token } = Route.useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["shared", token], queryFn: () => getSharedProject(token), retry: 1 });
  const [active, setActive] = useState(0);
  const [showAll, setShowAll] = useState(true);
  const [orbit, setOrbit] = useState(true);
  const [units, setUnits] = useState<Units | null>(null);
  const [presenting, setPresenting] = useState(false);
  const scene = useRef<SceneHandle>(null);
  // Visitors always see a finished house: the rules repair what they can for this viewing only; the owner's saved drawing is untouched.
  const floors = useMemo<Floor[]>(() => {
    if (!data) return [];
    const saved: Floor[] = [{ id: "ground", name: floorName(0), layout: { walls: data.walls ?? [], doors: data.doors ?? [], windows: data.windows ?? [], furniture: data.furniture ?? [] } }, ...(data.floors ?? [])];
    const st = normalizeSettings(data.settings), fixed = fixHouse(saved.map(f => f.layout), { north: st.north, roof: st.outside.roof }).floors;
    return saved.map((f, i) => ({ ...f, layout: fixed[i] ?? f.layout }));
  }, [data]);
  const stack = useMemo(() => showAll && floors.length > 1 ? floors.map(f => f.layout) : undefined, [showAll, floors]);

  if (isLoading) return <PageLoader label="Opening shared plan" />;
  if (isError) return <Notice title="This plan could not be opened" text="Please check your connection and try again."><Button onClick={() => refetch()}>Try again</Button></Notice>;
  const floor = floors[active];
  if (!data || !floor) return <Notice title="This link is no longer active" text="The owner may have stopped sharing this plan. Ask them for a new link."><Button asChild><Link to="/">Go to NIRMAAN</Link></Button></Notice>;

  const settings = normalizeSettings(data.settings), shown = units ?? settings.units, owner = data.owner, rooms = detectRooms(floor.layout);
  if (presenting) return <Presentation name={data.name} floors={floors} settings={settings} units={shown} business={owner.business_name} logo={owner.logo} onClose={() => setPresenting(false)} />;
  return (
    <div className="min-h-screen bg-canvas">
      <header className="studio-header flex items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {owner.logo && <img src={owner.logo} alt="" className="size-10 shrink-0 rounded-md border border-border bg-popover object-contain" />}
          <div className="min-w-0"><p className="truncate font-medium">{owner.business_name || "Shared floor plan"}</p><p className="truncate font-mono text-[10px] text-muted-foreground">{[owner.city, owner.registration_no && `REG. ${owner.registration_no}`, owner.phone].filter(Boolean).join(" · ") || "VIEW ONLY"}</p></div>
        </div>
        <div className="flex items-center gap-2"><ThemeToggle /><Logo /></div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
          <div><span className="font-mono text-xs text-muted-foreground">VIEW ONLY · UPDATED {new Date(data.updated_at).toLocaleDateString()}</span><h1 className="mt-2 font-display text-4xl sm:text-6xl">{data.name}</h1></div>
          <div className="flex flex-wrap items-center gap-2"><Button onClick={() => setPresenting(true)}><PresentationIcon />Presentation</Button><div role="group" aria-label="Units" className="flex rounded-md border border-border p-0.5">{([["m", "Metres"], ["ft", "Feet & inches"]] as [Units, string][]).map(([u, title]) => <button key={u} type="button" aria-label={title} aria-pressed={shown === u} onClick={() => setUnits(u)} className={`press rounded-[5px] px-3 py-1.5 font-mono text-xs transition-colors ${shown === u ? "bg-secondary text-foreground" : "text-muted-foreground"}`}>{u === "m" ? "m" : "ft·in"}</button>)}</div></div>
        </Reveal>
        {floors.length > 1 && <div className="flex flex-wrap items-center gap-1 py-4" aria-label="Floors"><Layers className="mr-1 size-4 text-muted-foreground" />{floors.map((f, i) => <Button key={f.id} size="sm" variant={i === active ? "secondary" : "ghost"} aria-pressed={i === active} onClick={() => setActive(i)}>{f.name}</Button>)}</div>}
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <Reveal delay={0.05} className="studio-surface overflow-hidden rounded-md">
            <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-mono text-xs text-muted-foreground"><Box className="size-4" />3D · DRAG TO TURN · DOUBLE-CLICK A FLOOR TO WALK IN</h2>
            <div id="shared-model" className="relative"><Scene3D ref={scene} layout={floor.layout} stack={stack} storey={active} preset="oak" autoRotate={orbit} north={settings.north} outside={settings.outside} exterior controls explore className="h-[52dvh] min-h-[340px] w-full" />
              {floors.length > 1 && <Button className="absolute bottom-3 left-3" size="sm" variant={showAll ? "default" : "outline"} aria-pressed={showAll} onClick={() => setShowAll(v => !v)}>{showAll ? "All floors" : "This floor only"}</Button>}
              <Button className="absolute bottom-3 right-3" size="sm" variant="outline" onClick={() => setOrbit(o => !o)} aria-label={orbit ? "Pause orbit" : "Start orbit"}>{orbit ? <Pause /> : <Play />}{orbit ? "Pause" : "Orbit"}</Button>
            </div>
          </Reveal>
          <Reveal delay={0.12} className="studio-surface overflow-hidden rounded-md">
            <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-mono text-xs text-muted-foreground"><PencilRuler className="size-4" />PLAN · {floor.name.toUpperCase()}</h2>
            <div className="relative p-2 sm:p-4"><div className="pointer-events-none"><BlueprintCanvas layout={floor.layout} units={shown} tool="pan" selectedId={null} onSelect={() => {}} onChange={() => {}} zoom={1} onZoom={() => {}} snapEnabled onNotice={() => {}} /></div><Compass angle={settings.north} className="absolute right-4 top-4" /></div>
          </Reveal>
        </div>
        {rooms.rooms.length > 0 && <Reveal delay={0.16} className="mt-8">
          <h2 className="flex items-center justify-between border-b border-border pb-2 font-mono text-xs text-muted-foreground"><span>ROOMS · {floor.name.toUpperCase()}</span><span>CLEAR FLOOR {formatArea(rooms.area, shown)}</span></h2>
          <ol className="grid sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">{rooms.rooms.map((room, i) => <li key={room.id}><button type="button" aria-label={`Walk into ${room.name}`} onClick={() => { scene.current?.walk({ x: room.x, y: room.y }, active); document.getElementById("shared-model")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="press grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border py-3 text-left text-sm hover:bg-secondary/50"><span className="font-mono text-[10px] text-primary">{String(i + 1).padStart(2, "0")}</span><span className="truncate">{room.name}</span><span className="font-mono text-xs text-muted-foreground">{formatArea(room.area, shown)}</span><Footprints className="size-4 text-muted-foreground" /></button></li>)}</ol>
        </Reveal>}
        <Reveal delay={0.18} className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
          <p className="max-w-md text-sm text-muted-foreground">Drawn with NIRMAAN — sketch a floor plan and walk through it in 3D.</p>
          <Button variant="outline" asChild><Link to="/register">Make your own plan <ArrowUpRight /></Link></Button>
        </Reveal>
      </main>
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-background px-6"><div className="max-w-sm space-y-4 text-center"><h1 className="font-display text-4xl">{title}</h1><p className="text-sm text-muted-foreground">{text}</p>{children}</div></div>;
}
