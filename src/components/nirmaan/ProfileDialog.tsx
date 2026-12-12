import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Briefcase, Home, ImagePlus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HouseLoader } from "./HouseLoader";
import { EMPTY_PROFILE, fileToLogo, profileKey, saveProfile, type Profile, type WorkspaceMode } from "@/lib/profile";

export const MODES: { id: WorkspaceMode; label: string; short: string; text: string; icon: typeof Home }[] = [
  { id: "pro", label: "Professional", short: "Pro", text: "For architects, designers and contractors. Every measurement, finish and export control.", icon: Briefcase },
  { id: "client", label: "Simple", short: "Simple", text: "For planning your own home. A calmer workspace with only the essentials.", icon: Home },
];

interface Props { userId: string; profile: Profile | null; open: boolean; onOpenChange: (open: boolean) => void }

/** Business details and workspace choice. Everything is optional; one account can switch views at any time. */
export function ProfileDialog({ userId, profile, open, onOpenChange }: Props) {
  const qc = useQueryClient();
  const welcome = !profile;
  const [form, setForm] = useState<Profile>(profile ?? EMPTY_PROFILE);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) setForm(profile ?? EMPTY_PROFILE); }, [open, profile]);
  const save = useMutation({
    mutationFn: (value: Profile) => saveProfile(userId, value),
    onSuccess: (_d, value) => { qc.setQueryData(profileKey(userId), value); onOpenChange(false); },
    onError: () => toast.error("Could not save your profile. Please try again."),
  });
  const set = (patch: Partial<Profile>) => setForm(f => ({ ...f, ...patch }));
  const field = (key: "business_name" | "phone" | "city" | "registration_no", label: string, placeholder: string, max: number) => (
    <div className="space-y-1.5"><Label htmlFor={`profile-${key}`}>{label}</Label><Input id={`profile-${key}`} value={form[key]} maxLength={max} placeholder={placeholder} onChange={e => set({ [key]: e.target.value })} /></div>
  );
  return (
    <Dialog open={open} onOpenChange={next => { if (next) onOpenChange(true); else if (welcome && !save.isPending) save.mutate(form); else onOpenChange(false); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-medium">{welcome ? "How will you use NIRMAAN?" : "Your profile"}</DialogTitle>
          <DialogDescription>{welcome ? "Pick a workspace. You can switch between them whenever you like — it is the same account." : "Shown on your blueprint sheets and on plans you share. Every field is optional."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={e => { e.preventDefault(); save.mutate({ ...form, business_name: form.business_name.trim(), phone: form.phone.trim(), city: form.city.trim(), registration_no: form.registration_no.trim() }); }}>
          <div role="radiogroup" aria-label="Workspace" className="grid gap-2 sm:grid-cols-2">
            {MODES.map(m => <button key={m.id} type="button" role="radio" aria-checked={form.workspace_mode === m.id} onClick={() => set({ workspace_mode: m.id })} className={`press rounded-md border p-4 text-left transition-colors ${form.workspace_mode === m.id ? "border-primary bg-secondary" : "border-border hover:bg-muted"}`}>
              <m.icon className="size-5 text-primary" /><span className="mt-3 block font-medium">{m.label}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{m.text}</span>
            </button>)}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("business_name", "Business or trade name", "e.g. Sharma Construction & Interiors", 80)}</div>
            {field("phone", "Phone", "+91 …", 24)}
            {field("city", "City", "e.g. Kota", 60)}
            <div className="sm:col-span-2">{field("registration_no", "Registration number (if you have one)", "Leave blank if not applicable", 40)}</div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-muted">{form.logo ? <img src={form.logo} alt="Your logo" className="size-full object-contain" /> : <ImagePlus className="size-5 text-muted-foreground" />}</div>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Logo picture" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { set({ logo: await fileToLogo(f) }); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not use this picture."); } }} />
            <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>{form.logo ? "Change logo" : "Add logo or visiting card"}</Button>
            {form.logo && <Button type="button" variant="ghost" size="icon" aria-label="Remove logo" onClick={() => set({ logo: null })}><X /></Button>}
          </div>
          <DialogFooter><Button type="submit" disabled={save.isPending}>{save.isPending && <HouseLoader label="Saving profile" />}{welcome ? "Enter the studio" : "Save profile"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
