import { supabase } from "@/integrations/supabase/client";
import type { Layout } from "./layout-types";
import type { Floor } from "./floors";
import type { ProjectSettings } from "./settings";

export interface Project extends Layout { id: string; name: string; type: string; owner_id: string; created_at: string; updated_at: string; floors?: Floor[]; settings?: unknown; share_token?: string | null }
export interface SharedOwner { business_name: string; city: string; phone: string; registration_no: string; logo: string | null }
export interface SharedProject extends Layout { name: string; floors?: Floor[]; settings?: unknown; updated_at: string; owner: SharedOwner }

// jsonb columns come back as Json; the app owns their shape.
export const toProject = (row: Record<string, unknown>) => row as unknown as Project;

export async function listProjects() {
  const { data, error } = await supabase.from("projects").select("*").order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(toProject);
}
export async function getProject(id: string) {
  const { data, error } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toProject(data) : null;
}
export async function saveProject(id: string, name: string, l: Layout, floors: Floor[] = [], settings?: ProjectSettings) {
  const { error } = await supabase.from("projects").update({
    name, walls: l.walls as never, doors: l.doors as never, windows: l.windows as never, furniture: l.furniture as never, floors: floors as never,
    ...(settings ? { settings: settings as never } : {}),
  }).eq("id", id);
  if (error) throw error;
}

/** Turn the view-only link on (returns its code) or off (null). */
export async function setSharing(id: string, on: boolean) {
  const share_token = on ? crypto.randomUUID().replace(/-/g, "") : null;
  const { error } = await supabase.from("projects").update({ share_token }).eq("id", id);
  if (error) throw error;
  return share_token;
}
/** What anyone holding the link may see; null when the link is wrong or was switched off. */
export async function getSharedProject(token: string) {
  const { data, error } = await supabase.rpc("get_shared_project", { p_token: token });
  if (error) throw error;
  return (data as unknown as SharedProject | null) ?? null;
}
