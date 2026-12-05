import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
export const THEME_KEY = "nirmaan-theme";
/** Runs in <head> before first paint so a saved dark theme never flashes light. */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage blocked: theme lasts for this visit only */ }
  listeners.forEach(l => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    read,
    () => "light",
  );
}
