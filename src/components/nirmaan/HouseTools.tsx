import { useEffect, useState } from "react";
import { CheckCircle2, Sparkles, TriangleAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HouseLoader } from "./HouseLoader";
import { supabase } from "@/integrations/supabase/client";
import { FRONTS, GARDENS, ROOFS, SCENERIES, TREES, type Outside } from "@/lib/settings";
import type { Issue } from "@/lib/rules";
import { HOUSE_PRESETS, type HousePreset } from "@/lib/presets";

export interface HouseReport { title: string; note?: string | undefined; changes: string[]; remaining: Issue[] }

const IDEAS = ["2 bedroom house, 9 x 11 m, open kitchen and a garage", "Small hut with one bedroom, a bathroom and a thatched roof", "Two-floor villa: living, kitchen and study below, 3 bedrooms above, roof terrace"];

/** Type what you want; the house is drawn or changed for you. */
export function AiDialog({ open, onOpenChange, busy, hasHouse, canEdit, onSubmit, left }: { open: boolean; onOpenChange: (open: boolean) => void; busy: boolean; /** Something is already drawn. */ hasHouse: boolean; /** The drawn house can be changed in place (straight walls, closed rooms). */ canEdit: boolean; onSubmit: (prompt: string, fresh: boolean) => void; /** Requests left today, when known after a request. */ left: number | null }) {
  const [prompt, setPrompt] = useState("");
  const [fresh, setFresh] = useState(false);
  const [counted, setCounted] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    supabase.from("ai_usage").select("count").eq("day", new Date().toISOString().slice(0, 10)).maybeSingle().then(({ data, error }) => { if (live && !error) setCounted(Math.max(0, 20 - (data?.count ?? 0))); });
    return () => { live = false; };
  }, [open]);
  const remaining = left ?? counted, replace = hasHouse && (fresh || !canEdit), text = prompt.trim();
  return <Dialog open={open} onOpenChange={v => { if (!busy) onOpenChange(v); }}><DialogContent className="sm:max-w-lg">
    <DialogHeader><DialogTitle className="font-display text-3xl font-medium">{hasHouse && !replace ? "Change this house with AI" : "Build a house with AI"}</DialogTitle><DialogDescription>{hasHouse && !replace ? "Say what to change. Rooms you don't mention stay exactly as they are." : "Describe the house in your own words. Walls, doors, windows, stairs and furniture are drawn for you."}</DialogDescription></DialogHeader>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (text.length >= 3 && !busy) onSubmit(text, replace); }}>
      <textarea aria-label="Describe your house" value={prompt} onChange={e => setPrompt(e.target.value.slice(0, 600))} rows={4} disabled={busy} placeholder={hasHouse && !replace ? "Make the master bedroom bigger and add a first floor with a terrace" : IDEAS[0]} className="block w-full resize-none rounded-md border border-input bg-background p-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring" />
      {!(hasHouse && !replace) && <div className="flex flex-wrap gap-1.5">{IDEAS.map(idea => <button key={idea} type="button" disabled={busy} onClick={() => setPrompt(idea)} className="press rounded-full border border-border px-3 py-1 text-left text-xs text-muted-foreground hover:text-foreground">{idea}</button>)}</div>}
      {hasHouse && canEdit && <label className="flex items-center justify-between gap-3 text-sm"><span>Start a new house instead</span><Switch checked={fresh} onCheckedChange={setFresh} disabled={busy} aria-label="Start a new house instead" /></label>}
      {replace && <p className="text-xs text-muted-foreground">{canEdit ? "This replaces everything drawn in this project." : "This plan has slanted, curved or unclosed walls, so AI will draw a new house in its place."} You can undo it.</p>}
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] text-muted-foreground">{remaining === null ? "20 AI REQUESTS A DAY" : `${remaining} OF 20 AI REQUESTS LEFT TODAY`} · {text.length}/600</span>
        <Button type="submit" disabled={busy || text.length < 3 || remaining === 0}>{busy ? <HouseLoader label="Planning the house" /> : <Sparkles />}{busy ? "Planning…" : hasHouse && !replace ? "Change" : "Build"}</Button>
      </div>
    </form>
  </DialogContent></Dialog>;
}

/** What auto-fix or the AI just did, and what still needs the owner's decision. */
export function ReportDialog({ report, onClose, onUndo, canUndo }: { report: HouseReport | null; onClose: () => void; onUndo?: (() => void) | undefined; /** Whether there is something to go back to. */ canUndo: boolean }) {
  const flaws = report?.remaining.filter(i => i.severity === "flaw") ?? [], advice = report?.remaining.filter(i => i.severity === "advice") ?? [];
  return <Dialog open={!!report} onOpenChange={v => { if (!v) onClose(); }}><DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-md">
    {report && <>
      <DialogHeader><DialogTitle className="font-display text-3xl font-medium">{report.title}</DialogTitle><DialogDescription>{report.note || (report.changes.length ? "Here is what was changed to make the house complete." : flaws.length ? "Nothing could be fixed automatically." : "This house follows every rule. Nothing needed fixing.")}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        {report.changes.length > 0 && <section aria-label="Changes made"><h3 className="mb-2 font-mono text-[10px] text-muted-foreground">FIXED · {report.changes.length}</h3><ul className="space-y-1.5">{report.changes.map((c, i) => <li key={i} className="flex gap-2 text-sm"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /><span>{c}</span></li>)}</ul></section>}
        {flaws.length > 0 && <section aria-label="Needs your decision"><h3 className="mb-2 font-mono text-[10px] text-muted-foreground">NEEDS YOUR DECISION · {flaws.length}</h3><ul className="space-y-1.5">{flaws.map((c, i) => <li key={i} className="flex gap-2 text-sm"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" /><span>{c.message}</span></li>)}</ul></section>}
        {advice.length > 0 && <section aria-label="Suggestions"><h3 className="mb-2 font-mono text-[10px] text-muted-foreground">SUGGESTIONS · {advice.length}</h3><ul className="space-y-1 text-sm text-muted-foreground">{advice.map((c, i) => <li key={i}>{c.message}</li>)}</ul></section>}
      </div>
      <div className="flex justify-end gap-2 pt-2">{onUndo && canUndo && <Button variant="outline" onClick={onUndo}><Undo2 />Undo these changes</Button>}<Button onClick={onClose}>Done</Button></div>
    </>}
  </DialogContent></Dialog>;
}

const pickers = [["roof", "Roof", ROOFS], ["front", "House front", FRONTS], ["scenery", "Scenery", SCENERIES], ["garden", "Garden", GARDENS], ["trees", "Trees", TREES]] as const;
/** Roof, front design, scenery, garden, trees and road. These dress the 3D preview only. */
export function OutsidePanel({ value, onChange, exterior, onExterior }: { value: Outside; onChange: (next: Outside) => void; exterior: boolean; onExterior: (on: boolean) => void }) {
  return <section aria-label="Outside the house" className="space-y-3">
    <label className="flex items-center justify-between gap-3 text-sm"><span>Show roof and outside</span><Switch checked={exterior} onCheckedChange={onExterior} aria-label="Show roof and outside" /></label>
    <div className="grid grid-cols-2 gap-2">{pickers.map(([key, text, options]) => <label key={key} className="block space-y-1.5 text-xs text-muted-foreground"><span>{text}</span><select aria-label={text} className="studio-select" value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value } as Outside)}>{Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>)}
      <label className="flex items-end justify-between gap-2 pb-2 text-xs text-muted-foreground"><span>Road in front</span><Switch checked={value.road} onCheckedChange={road => onChange({ ...value, road })} aria-label="Road in front" /></label>
    </div>
  </section>;
}

/** A small drawing of a preset's ground floor, straight from its room list. */
function MiniPlan({ preset }: { preset: HousePreset }) {
  const rooms = preset.program?.floors[0]?.rooms ?? [{ k: "living" as const, x: 0, y: 0, w: 7, h: 6 }];
  const w = Math.max(...rooms.map(r => r.x + r.w)), h = Math.max(...rooms.map(r => r.y + r.h));
  return <svg viewBox={`-1 -1 ${w + 2} ${h + 2}`} aria-hidden="true" className="h-24 w-full text-foreground">{rooms.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.k === "hall" ? "none" : "currentColor"} fillOpacity={0.06} stroke="currentColor" strokeWidth={0.28} />)}</svg>;
}

/** Ready-made houses: pick one and it is drawn on every floor, furnished, with its roof and surroundings. */
export function PresetDialog({ open, onOpenChange, hasHouse, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; /** Something is already drawn. */ hasHouse: boolean; onPick: (preset: HousePreset) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-2xl">
    <DialogHeader><DialogTitle className="font-display text-3xl font-medium">Ready-made houses</DialogTitle><DialogDescription>Pick a house and it is drawn on every floor with doors, windows, stairs and furniture. Walk inside it, then change anything you like.{hasHouse ? " This replaces what is drawn in this project; you can undo it." : ""}</DialogDescription></DialogHeader>
    <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto sm:grid-cols-2">{HOUSE_PRESETS.map(p => {
      const floors = p.program?.floors.length ?? 1, rooms = p.program?.floors.reduce((n, f) => n + f.rooms.length, 0) ?? 1;
      return <button key={p.id} type="button" onClick={() => onPick(p)} aria-label={`Load ${p.name}`} className="press rounded-md border border-border p-3 text-left hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-ring">
        <MiniPlan preset={p} />
        <span className="mt-2 flex items-baseline justify-between gap-2"><span className="font-display text-xl">{p.name}</span><span className="shrink-0 font-mono text-[10px] text-muted-foreground">{rooms} {rooms > 1 ? "ROOMS" : "ROOM"} · {floors} {floors > 1 ? "FLOORS" : "FLOOR"}</span></span>
        <span className="mt-1 block text-xs text-muted-foreground">{p.about}</span>
      </button>;
    })}</div>
  </DialogContent></Dialog>;
}
