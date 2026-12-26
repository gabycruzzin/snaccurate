import { Capacitor, registerPlugin } from "@capacitor/core";

// Light or dark look, chosen in Settings → Appearance. "system" follows the phone (or computer).
// Remembered on this device. In the iOS app it's also set natively (AppearancePlugin in LabelReader.swift),
// which switches the status bar, pickers and menus along with the page.
export type Appearance = "system" | "light" | "dark";
const KEY = "snaccurate-appearance";
const Native = registerPlugin<{ set(o: { mode: Appearance }): Promise<void> }>("Appearance");

export function loadAppearance(): Appearance {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}

export function applyAppearance(mode: Appearance, save = true) {
  if (mode === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
  if (save) {
    try { localStorage.setItem(KEY, mode); } catch { /* remembered for this visit only */ }
  }
  if (Capacitor.isNativePlatform()) Native.set({ mode }).catch(() => {});
}
