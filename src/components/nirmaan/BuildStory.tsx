import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Layout } from "@/lib/layout-types";
import type { Stage } from "@/lib/scene3d";
import { LoadingStatus } from "./HouseLoader";

// The 3D engine is fetched only when this section comes near the screen, so the front page opens as fast as before.
const Scene3D = lazy(() => import("./Scene3D").then(m => ({ default: m.Scene3D })));

const wall = (i: number, x1: number, y1: number, x2: number, y2: number) => ({ id: `story_wall_${i}`, x1, y1, x2, y2, thickness: 14 });
const item = (i: number, type: Layout["furniture"][number]["type"], x: number, y: number, rotation = 0) => ({ id: `story_item_${i}`, type, x, y, rotation, scale: 1 });
const HOME: Layout = {
  walls: [wall(1, 180, 140, 540, 140), wall(2, 540, 140, 540, 380), wall(3, 540, 380, 180, 380), wall(4, 180, 380, 180, 140), wall(5, 380, 140, 380, 380)],
  doors: [{ id: "story_door_1", wallId: "story_wall_3", x: 280, y: 380, width: 40, swing: "left" }, { id: "story_door_2", wallId: "story_wall_5", x: 380, y: 320, width: 40, swing: "right" }],
  windows: [{ id: "story_win_1", wallId: "story_wall_1", x: 280, y: 140, width: 70 }, { id: "story_win_2", wallId: "story_wall_2", x: 540, y: 250, width: 70 }, { id: "story_win_3", wallId: "story_wall_4", x: 180, y: 260, width: 60 }, { id: "story_win_4", wallId: "story_wall_1", x: 460, y: 140, width: 60 }],
  furniture: [
    item(1, "rug", 280, 250), item(2, "sofa", 280, 300, 180), item(3, "coffee_table", 280, 250), item(4, "tv_unit", 280, 160), item(5, "armchair", 220, 245, 270), item(6, "lamp", 345, 315), item(7, "plant", 205, 165),
    item(8, "bed", 470, 185), item(9, "wardrobe", 420, 362, 180), item(10, "desk", 510, 320, 90), item(11, "plant", 405, 165),
  ],
};
const STEPS: [string, string, string][] = [
  ["01", "Drawn on the ground", "Start with the plan: walls, doors and windows to true lengths, with every room's area worked out for you."],
  ["02", "Raised into structure", "The same lines lift into walls and openings, so proportions and light can be judged before anything is built."],
  ["03", "Finished to live in", "Furnish it, light it, then step inside at eye level and walk from room to room."],
];

/** Scrolling through this section builds a house in three stages: plan, structure, furnished. Scrolling itself stays native. */
export function BuildStory() {
  const section = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [stage, setStage] = useState<Stage>(0);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setNear(!!entry?.isIntersecting), { rootMargin: "300px 0px" });
    observer.observe(el);
    const measure = () => {
      const box = el.getBoundingClientRect(), span = box.height - window.innerHeight;
      const progress = span > 0 ? Math.max(0, Math.min(1, -box.top / span)) : 0;
      setStage(progress < 0.3 ? 0 : progress < 0.64 ? 1 : 2);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); };
  }, []);
  return <section ref={section} id="build-story" aria-label="How a plan becomes a home" className="relative h-[320vh] border-t border-border">
    <div className="sticky top-0 grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-1">
      <div className="flex flex-col justify-center px-6 pb-2 pt-8 sm:px-10 lg:py-10">
        <span className="font-mono text-xs text-muted-foreground">SCROLL TO BUILD</span>
        <h2 className="mt-3 font-display text-4xl sm:text-5xl lg:text-6xl">From a line to a home.</h2>
        <ol className="mt-5 lg:mt-10">{STEPS.map(([n, title, text], i) => <li key={n} data-active={stage === i} className="build-step border-t border-border py-3 lg:py-5">
          <div className="flex items-baseline gap-4"><span className="font-mono text-xs text-primary">{n}</span><h3 className="text-lg sm:text-xl">{title}</h3></div>
          <p className="build-step-text text-sm text-muted-foreground lg:pl-9"><span>{text}</span></p>
        </li>)}</ol>
      </div>
      <div className="relative min-h-0 bg-canvas" data-stage={stage}>
        {near && <Suspense fallback={<div className="grid h-full place-items-center"><LoadingStatus label="Preparing 3D view" /></div>}><Scene3D layout={HOME} preset="oak" autoRotate enableZoom={false} stage={stage} className="h-full w-full" /></Suspense>}
        <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden="true">{STEPS.map(([n], i) => <span key={n} className={`h-1 rounded-full transition-all duration-500 ${stage === i ? "w-8 bg-foreground" : "w-3 bg-border"}`} />)}</div>
      </div>
    </div>
  </section>;
}
