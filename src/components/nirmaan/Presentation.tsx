import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Footprints, Pause, Play, Sun, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Scene3D, type SceneHandle } from "./Scene3D";
import { SOFT_SPRING } from "./Motion";
import type { Floor } from "@/lib/floors";
import type { ProjectSettings } from "@/lib/settings";
import { detectRooms } from "@/lib/rooms";
import { formatArea, type Units } from "@/lib/units";
import { midMonthDay, solarPosition } from "@/lib/sun";
import { directionName } from "@/lib/orientation";
import { OutsidePanel } from "./HouseTools";
import type { Outside } from "@/lib/settings";

interface Props { name: string; floors: Floor[]; settings: ProjectSettings; units: Units; business?: string | undefined; logo?: string | null | undefined; /** Save a change to the roof or surroundings; without it the change lasts for this viewing only. */ onOutside?: ((outside: Outside) => void) | undefined; onClose: () => void }

/** A full-screen briefing of the project: the model, its room schedule with areas, daylight, and a walk into any room. */
export function Presentation({ name, floors, settings, units, business, logo, onOutside, onClose }: Props) {
  const [exterior, setExterior] = useState(true);
  const [local, setLocal] = useState(settings.outside);
  const outside = onOutside ? settings.outside : local;
  const [active, setActive] = useState(0);
  const [orbit, setOrbit] = useState(true);
  const [walking, setWalking] = useState(false);
  const [daylight, setDaylight] = useState(false);
  const [hour, setHour] = useState(10);
  const scene = useRef<SceneHandle>(null);
  const floor = floors[active] ?? floors[0];
  const stack = useMemo(() => floors.length > 1 ? floors.map(f => f.layout) : undefined, [floors]);
  const plans = useMemo(() => floors.map(f => detectRooms(f.layout)), [floors]);
  const plan = plans[active] ?? plans[0];
  const total = plans.reduce((sum, p) => sum + p.area, 0), count = plans.reduce((sum, p) => sum + p.rooms.length, 0);
  const sun = useMemo(() => daylight ? solarPosition(settings.latitude, midMonthDay(new Date().getMonth()), hour) : null, [daylight, settings.latitude, hour]);
  const state = useRef({ walking, onClose }); state.current = { walking, onClose };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !state.current.walking) state.current.onClose(); };
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); document.documentElement.style.overflow = overflow; };
  }, []);
  if (!floor || !plan) return null;
  const stats: [string, string][] = [["Clear floor", formatArea(total, units)], ["Rooms", String(count).padStart(2, "0")], ["Floors", String(floors.length).padStart(2, "0")], ["North", `${Math.round(settings.north)}°`]];
  return <motion.div role="dialog" aria-modal="true" aria-label={`${name} presentation`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="dark presentation fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background text-foreground lg:overflow-hidden">
    <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        {logo && <img src={logo} alt="" className="size-9 shrink-0 rounded-md border border-border bg-foreground object-contain" />}
        <div className="min-w-0"><p className="truncate font-mono text-[10px] text-muted-foreground">{(business || "NIRMAAN").toUpperCase()} · WHOLE-HOUSE PLAN</p><h1 className="truncate font-display text-2xl leading-tight sm:text-3xl">{name}</h1></div>
      </div>
      <Button variant="outline" size="sm" className="shrink-0" onClick={onClose} aria-label="Close presentation"><X /><span className="hidden sm:inline">Close</span></Button>
    </header>
    <div className="presentation-body grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="presentation-stage relative min-h-0">
        <Scene3D ref={scene} layout={floor.layout} stack={stack} storey={active} preset="oak" autoRotate={orbit} north={settings.north} sun={sun} outside={outside} exterior={exterior} controls explore onWalk={setWalking} className="presentation-scene h-[56dvh] min-h-[330px] w-full lg:h-full" />
        {!walking && <Button className="absolute bottom-3 right-3" size="sm" variant="outline" onClick={() => setOrbit(o => !o)} aria-label={orbit ? "Pause orbit" : "Start orbit"}>{orbit ? <Pause /> : <Play />}{orbit ? "Pause" : "Orbit"}</Button>}
      </div>
      <aside className="space-y-6 border-t border-border p-4 sm:p-6 lg:overflow-y-auto lg:border-l lg:border-t-0">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border">{stats.map(([label, value], i) => <motion.div key={label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SOFT_SPRING, delay: 0.15 + i * 0.06 }} className="bg-background p-3"><dt className="font-mono text-[10px] text-muted-foreground">{label.toUpperCase()}</dt><dd className="mt-1 font-display text-2xl">{value}</dd></motion.div>)}</dl>
        {floors.length > 1 && <div role="group" aria-label="Floors" className="flex flex-wrap gap-1">{floors.map((f, i) => <Button key={f.id} size="sm" variant={i === active ? "secondary" : "ghost"} aria-pressed={i === active} onClick={() => setActive(i)}>{f.name}</Button>)}</div>}
        <section aria-label="Space schedule">
          <h2 className="flex items-center justify-between border-b border-border pb-2 font-mono text-[10px] text-muted-foreground"><span>SPACE SCHEDULE · {floor.name.toUpperCase()}</span><span>{formatArea(plan.area, units)}</span></h2>
          {plan.rooms.length ? <ol>{plan.rooms.map((room, i) => <motion.li key={room.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SOFT_SPRING, delay: 0.25 + i * 0.05 }}>
            <button type="button" onClick={() => scene.current?.walk({ x: room.x, y: room.y }, active)} aria-label={`Walk into ${room.name}`} className="press group grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-border py-3 text-left text-sm hover:bg-secondary/50">
              <span className="font-mono text-[10px] text-primary">{String(i + 1).padStart(2, "0")}</span><span className="truncate">{room.name}</span><span className="font-mono text-xs text-muted-foreground">{formatArea(room.area, units)}</span><Footprints className="size-4 text-muted-foreground transition-colors group-hover:text-foreground" />
            </button>
          </motion.li>)}</ol> : <p className="py-4 text-sm text-muted-foreground">No closed rooms on this floor yet. Rooms appear once their walls meet all the way round.</p>}
        </section>
        <OutsidePanel value={outside} onChange={next => (onOutside ? onOutside(next) : setLocal(next))} exterior={exterior} onExterior={setExterior} />
        <section className="space-y-3">
          <label className="flex items-center justify-between gap-3 text-sm"><span className="flex items-center gap-2"><Sun className="size-4 text-primary" />Daylight study</span><Switch checked={daylight} onCheckedChange={setDaylight} aria-label="Daylight study" /></label>
          {daylight && sun && <><div className="flex justify-between text-xs text-muted-foreground"><span>Time of day</span><span className="font-mono text-foreground">{String(Math.floor(hour)).padStart(2, "0")}:{hour % 1 ? "30" : "00"}</span></div><Slider aria-label="Time of day" min={5} max={19} step={0.5} value={[hour]} onValueChange={v => setHour(v[0] ?? hour)} /><p className="font-mono text-[10px] text-muted-foreground">{sun.elevation > 0 ? `SUN IN THE ${directionName(sun.azimuth).toUpperCase()} · ${Math.round(sun.elevation)}° HIGH` : "SUN BELOW THE HORIZON"}{settings.city ? ` · ${settings.city.toUpperCase()}` : ""}</p></>}
        </section>
        <p className="font-mono text-[10px] leading-relaxed text-muted-foreground">AREAS ARE CLEAR FLOOR INSIDE THE WALLS. TAP A ROOM TO STEP INSIDE.</p>
      </aside>
    </div>
  </motion.div>;
}
