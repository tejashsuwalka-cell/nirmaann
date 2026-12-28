import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { Layout } from "@/lib/layout-types";
import { createViewer, type FloorPreset, type MaterialPreset, type Stage, type Viewer } from "@/lib/scene3d";
import { LoadingStatus } from "./HouseLoader";
import { Compass } from "./Compass";
import type { SunPosition } from "@/lib/sun";
import { DEFAULT_OUTSIDE, type Outside } from "@/lib/settings";
import { ArrowDown, ArrowUp, CornerUpLeft, CornerUpRight, Footprints, Minus, Plus, Scan, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "motion/react";
import { Pill, SPRING } from "./Motion";

/** What a parent can ask the 3D view to do. */
export interface SceneHandle { /** Step inside at a plan point (canvas px); without one, the largest room. */ walk: (at?: { x: number; y: number } | null, storey?: number) => void; exit: () => void; /** Frame the whole model again the next time it is redrawn (after a different house is loaded). */ refit: () => void }

interface Props { layout: Layout; preset: MaterialPreset; floorPreset?: FloorPreset; autoRotate: boolean; stack?: Layout[] | undefined; parallax?: boolean; enableZoom?: boolean; className?: string; /** Show a compass that turns with the camera; the number is where north sits on the plan. */ north?: number | undefined; /** Light the model from this sun position instead of the studio light. */ sun?: SunPosition | null | undefined; /** Show zoom and reset buttons over the model. */ controls?: boolean; /** Let people walk inside and step through plan, structure and furnished stages. */ explore?: boolean; /** Which floor of a stacked building a walk starts on. */ storey?: number; /** Set the building stage from outside (for example from scrolling); hides the stage buttons. */ stage?: Stage | undefined; onWalk?: ((walking: boolean) => void) | undefined; /** Roof, front, garden, road, trees and scenery around the house. */ outside?: Outside | undefined; /** Show the house finished from outside, roof on. Off keeps it open from above. */ exterior?: boolean | undefined; ref?: Ref<SceneHandle> }

const STAGES: [Stage, string][] = [[0, "Plan"], [1, "Structure"], [2, "Furnished"]];
const PAD: [string, typeof ArrowUp, number, number][] = [["Turn left", CornerUpLeft, 0, -1], ["Walk forward", ArrowUp, 1, 0], ["Walk back", ArrowDown, -1, 0], ["Turn right", CornerUpRight, 0, 1]];

export function Scene3D({ layout, preset, floorPreset = "oak", autoRotate, stack, parallax, enableZoom, className, north, sun, controls, explore, storey = 0, stage: stageProp, onWalk, outside = DEFAULT_OUTSIDE, exterior = false, ref: handle }: Props) {
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [walking, setWalking] = useState(false);
  const [chosen, setChosen] = useState<Stage>(2);
  const stage = stageProp ?? chosen;
  const ref = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const fitted = useRef(false);
  const rose = useRef<SVGGElement>(null);
  const heading = useRef({ north: north ?? 0, camera: 0 });
  const walked = useRef(onWalk); walked.current = onWalk;
  const point = () => { if (rose.current) rose.current.style.transform = `rotate(${heading.current.north + heading.current.camera}deg)`; };
  heading.current.north = north ?? 0;
  useEffect(point, [north]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let v: Viewer;
    try { v = createViewer(el, { autoRotate, enableZoom, intro: explore || stageProp !== undefined, onReady: () => { el.setAttribute("data-scene-ready", "true"); setReady(true); }, onTurn: a => { heading.current.camera = a; point(); }, onWalk: on => { el.setAttribute("data-walking", String(on)); setWalking(on); if (on) setChosen(s => (s === 0 ? 2 : s)); walked.current?.(on); } }); }
    catch { setError(true); return; }
    viewer.current = v;
    fitted.current = false;
    let onMove: ((e: PointerEvent) => void) | null = null;
    if (parallax) {
      onMove = (e) => v.setParallax((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
      window.addEventListener("pointermove", onMove);
    }
    return () => { if (onMove) window.removeEventListener("pointermove", onMove); v.dispose(); viewer.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stacked = !!stack;
  useEffect(() => { fitted.current = false; }, [stacked]);
  const outsideKey = JSON.stringify(outside);
  // Set before the model is built, so the roof and stair openings are right the first time.
  useEffect(() => { try { viewer.current?.setOutside(outside, exterior); } catch { setError(true); } }, [outsideKey, exterior]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
      viewer.current?.setLayout(layout, preset, !fitted.current, floorPreset, stack);
      fitted.current = true;
    } catch { setError(true); }
  }, [layout, preset, floorPreset, stack]);

  useEffect(() => { viewer.current?.setAutoRotate(autoRotate && !walking); }, [autoRotate, walking]);
  useEffect(() => { viewer.current?.setStage(stage); }, [stage]);
  const azimuth = sun?.azimuth, elevation = sun?.elevation;
  useEffect(() => { viewer.current?.setSun(azimuth === undefined || elevation === undefined ? null : { azimuth, elevation }, north ?? 0); }, [azimuth, elevation, north]);
  const level = stacked ? storey : 0;
  useImperativeHandle(handle, () => ({ walk: (at, floor) => viewer.current?.walk(at, floor ?? level), exit: () => viewer.current?.exitWalk(), refit: () => { fitted.current = false; } }), [level]);

  const steer = (forward: number, turn: number) => viewer.current?.steer(forward, turn);
  const shown = ready && !error;
  return <div className={`relative ${className ?? ""}`} aria-busy={!ready && !error}>
    <div ref={ref} className="h-full w-full" />
    {north !== undefined && <Compass live angle={north} roseRef={rose} className="pointer-events-none absolute right-3 top-3" />}
    {controls && shown && <div className="scene-controls absolute left-3 top-3 flex flex-col gap-1">
      {walking
        ? <Button type="button" size="sm" className="h-9 gap-1.5 px-3" aria-label="Leave walk" onClick={() => viewer.current?.exitWalk()}><X />Exit</Button>
        : <>{([["Zoom in 3D", Plus, () => viewer.current?.zoomBy(0.75)], ["Zoom out 3D", Minus, () => viewer.current?.zoomBy(1.33)], ["Reset 3D view", Scan, () => viewer.current?.resetView()]] as const).map(([name, Icon, act]) => <Button key={name} type="button" size="icon" variant="outline" className="size-9 bg-popover/90" aria-label={name} title={name} onClick={act}><Icon /></Button>)}
          {explore && <Button type="button" size="icon" className="size-9" aria-label="Walk inside" title="Walk inside at eye level (or double-click a floor)" onClick={() => viewer.current?.walk(null, level)}><Footprints /></Button>}</>}
    </div>}
    {explore && shown && stageProp === undefined && !walking && <div role="group" aria-label="Building stage" className="absolute left-1/2 top-3 flex -translate-x-1/2 rounded-md border border-border bg-popover/90 p-0.5">
      {STAGES.map(([id, text]) => <button key={id} type="button" aria-pressed={stage === id} onClick={() => setChosen(id)} className={`press relative isolate rounded-[5px] px-2 py-1.5 font-mono text-[10px] uppercase sm:px-3 ${stage === id ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{stage === id && <Pill group="stage" className="rounded-[5px] bg-secondary" />}{text}</button>)}
    </div>}
    <AnimatePresence>{walking && shown && <motion.div key="walk" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }} transition={SPRING} className="pointer-events-none absolute inset-x-0 bottom-14 flex flex-col items-center gap-2">
      <p className="rounded-md bg-popover/90 px-2.5 py-1 font-mono text-[10px] uppercase text-muted-foreground">Drag to look · tap the floor to move</p>
      <div className="pointer-events-auto flex gap-1 rounded-md border border-border bg-popover/90 p-1">{PAD.map(([name, Icon, forward, turn]) => <Button key={name} type="button" size="icon" variant="ghost" className="size-10 touch-none select-none" aria-label={name} title={name} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); steer(forward, turn); }} onPointerUp={() => steer(0, 0)} onPointerCancel={() => steer(0, 0)} onLostPointerCapture={() => steer(0, 0)} onContextMenu={e => e.preventDefault()}><Icon /></Button>)}</div>
    </motion.div>}</AnimatePresence>
    {!ready && !error && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background"><LoadingStatus label="Preparing 3D view" /></div>}
    {error && <div role="alert" className="absolute inset-0 grid place-items-center bg-background p-6 text-center text-muted-foreground">3D is unavailable on this device. Your 2D plan remains editable.</div>}
  </div>;
}
