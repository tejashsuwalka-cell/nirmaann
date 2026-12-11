import { useRef, type Ref } from "react";
import { cn } from "@/lib/utils";

interface Props {
  /** Degrees north is turned clockwise from the top. */
  angle: number;
  /** Given: the compass can be dragged or nudged with the arrow keys to set north. */
  onChange?: ((angle: number) => void) | undefined;
  className?: string | undefined;
  /** The turning part, for callers that rotate it directly while a camera moves. */
  roseRef?: Ref<SVGGElement> | undefined;
  /** Follows a moving camera, so it must not ease between angles. */
  live?: boolean | undefined;
}

const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

/** Architectural compass rose: N/E/S/W, the four Vastu corners, and a north needle. */
export function Compass({ angle, onChange, className, roseRef, live }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const turn = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !onChange) return;
    const a = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    onChange((Math.round(a / 5) * 5 + 360) % 360);
  };
  const interactive = onChange ? {
    role: "slider", tabIndex: 0, "aria-label": "North direction", "aria-valuemin": 0, "aria-valuemax": 359, "aria-valuenow": Math.round(angle), "aria-valuetext": `North at ${Math.round(angle)} degrees`,
    title: "Drag to turn north",
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); turn(e); },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) turn(e); },
    onKeyDown: (e: React.KeyboardEvent) => { const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0; if (step) { e.preventDefault(); onChange((angle + step + 360) % 360); } },
  } : { role: "img", "aria-label": `Compass, north at ${Math.round(angle)} degrees` };
  return (
    <div ref={box} {...interactive} {...(live ? { "data-live": "" } : {})} className={cn("compass size-[76px] select-none rounded-full", onChange && "cursor-grab touch-none active:cursor-grabbing", className)}>
      <svg viewBox="-50 -50 100 100" className="size-full" aria-hidden="true">
        <circle r="48" className="fill-popover/90 stroke-border" strokeWidth="1" />
        <g ref={roseRef} style={{ transform: `rotate(${angle}deg)` }}>
          {TICKS.map(t => <line key={t} y1={-44} y2={t % 90 === 0 ? -37 : t % 45 === 0 ? -39 : -41.5} transform={`rotate(${t})`} className="stroke-muted-foreground" strokeWidth={t % 45 === 0 ? 1.2 : 0.6} />)}
          <path d="M0 -34 L6 0 L0 -5 L-6 0 Z" className="fill-primary" />
          <path d="M0 34 L6 0 L0 5 L-6 0 Z" className="fill-muted-foreground/45" />
          <circle r="2.2" className="fill-popover stroke-foreground" strokeWidth="1" />
          {[["N", 0], ["E", 90], ["S", 180], ["W", 270]].map(([l, a]) => <text key={l} transform={`rotate(${a}) translate(0 -24)`} textAnchor="middle" dominantBaseline="central" className={l === "N" ? "fill-primary" : "fill-foreground"} fontSize={l === "N" ? 12 : 9} fontWeight={600} fontFamily="'IBM Plex Mono', monospace">{l}</text>)}
          {[["NE", 45], ["SE", 135], ["SW", 225], ["NW", 315]].map(([l, a]) => <text key={l} transform={`rotate(${a}) translate(0 -29)`} textAnchor="middle" dominantBaseline="central" className="fill-muted-foreground" fontSize={5.5} fontFamily="'IBM Plex Mono', monospace">{l}</text>)}
        </g>
      </svg>
    </div>
  );
}
