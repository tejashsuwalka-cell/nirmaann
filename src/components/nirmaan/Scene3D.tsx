import { useEffect, useRef, useState } from "react";
import type { Layout } from "@/lib/layout-types";
import { createViewer, type FloorPreset, type MaterialPreset, type Viewer } from "@/lib/scene3d";
import { LoadingStatus } from "./HouseLoader";
import { Compass } from "./Compass";
import type { SunPosition } from "@/lib/sun";
import { Minus, Plus, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props { layout: Layout; preset: MaterialPreset; floorPreset?: FloorPreset; autoRotate: boolean; stack?: Layout[] | undefined; parallax?: boolean; enableZoom?: boolean; className?: string; /** Show a compass that turns with the camera; the number is where north sits on the plan. */ north?: number | undefined; /** Light the model from this sun position instead of the studio light. */ sun?: SunPosition | null | undefined; /** Show zoom and reset buttons over the model. */ controls?: boolean }

export function Scene3D({ layout, preset, floorPreset = "oak", autoRotate, stack, parallax, enableZoom, className, north, sun, controls }: Props) {
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const fitted = useRef(false);
  const rose = useRef<SVGGElement>(null);
  const heading = useRef({ north: north ?? 0, camera: 0 });
  const point = () => { if (rose.current) rose.current.style.transform = `rotate(${heading.current.north + heading.current.camera}deg)`; };
  heading.current.north = north ?? 0;
  useEffect(point, [north]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let v: Viewer;
    try { v = createViewer(el, { autoRotate, enableZoom, onReady: () => { el.setAttribute("data-scene-ready", "true"); setReady(true); }, onTurn: a => { heading.current.camera = a; point(); } }); }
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
  useEffect(() => {
    try {
      viewer.current?.setLayout(layout, preset, !fitted.current, floorPreset, stack);
      fitted.current = true;
    } catch { setError(true); }
  }, [layout, preset, floorPreset, stack]);


  useEffect(() => { viewer.current?.setAutoRotate(autoRotate); }, [autoRotate]);
  const azimuth = sun?.azimuth, elevation = sun?.elevation;
  useEffect(() => { viewer.current?.setSun(azimuth === undefined || elevation === undefined ? null : { azimuth, elevation }, north ?? 0); }, [azimuth, elevation, north]);

  return <div className={`relative ${className ?? ""}`} aria-busy={!ready && !error}><div ref={ref} className="h-full w-full" />{north !== undefined && <Compass live angle={north} roseRef={rose} className="pointer-events-none absolute right-3 top-3" />}{controls && ready && !error && <div className="absolute left-3 top-3 flex flex-col gap-1">{([["Zoom in 3D", Plus, () => viewer.current?.zoomBy(0.75)], ["Zoom out 3D", Minus, () => viewer.current?.zoomBy(1.33)], ["Reset 3D view", Scan, () => viewer.current?.resetView()]] as const).map(([name, Icon, act]) => <Button key={name} type="button" size="icon" variant="outline" className="size-9 bg-popover/90" aria-label={name} title={name} onClick={act}><Icon /></Button>)}</div>}{!ready && !error && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background"><LoadingStatus label="Preparing 3D view" /></div>}{error && <div role="alert" className="absolute inset-0 grid place-items-center bg-background p-6 text-center text-muted-foreground">3D is unavailable on this device. Your 2D plan remains editable.</div>}</div>;
}
