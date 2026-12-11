import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type WorkspaceMode = "pro" | "client";
export interface Profile { business_name: string; phone: string; city: string; registration_no: string; logo: string | null; workspace_mode: WorkspaceMode }
export const EMPTY_PROFILE: Profile = { business_name: "", phone: "", city: "", registration_no: "", logo: null, workspace_mode: "pro" };

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from("profiles").select("business_name, phone, city, registration_no, logo, workspace_mode").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, workspace_mode: data.workspace_mode === "client" ? "client" : "pro" } : null;
}
export async function saveProfile(userId: string, profile: Profile) {
  const { error } = await supabase.from("profiles").upsert({ id: userId, ...profile });
  if (error) throw error;
}

export const profileKey = (userId: string | undefined) => ["profile", userId] as const;
/** `data` is null for someone who has not chosen how they use the studio yet. */
export const useProfile = (userId: string | undefined) => useQuery({ queryKey: profileKey(userId), queryFn: () => getProfile(userId ?? ""), enabled: !!userId, staleTime: 60_000 });

/** Shrink a chosen picture to a small logo that travels with the profile. */
export async function fileToLogo(file: File, size = 160): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Please choose a PNG, JPG or WebP picture.");
  if (file.size > 5_000_000) throw new Error("Please choose a picture under 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error("Could not open this picture.")); img.src = url; });
    const k = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Could not prepare this picture.");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}
