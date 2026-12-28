import { useEffect, useState } from "react";

export interface PanelTheme {
  readonly isLight: boolean;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceAlt: string;
  readonly border: string;
  readonly text: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentBg: string;
  readonly warn: string;
  readonly warnBg: string;
  readonly danger: string;
  readonly dangerBg: string;
}

const DARK_THEME: PanelTheme = {
  isLight: false,
  bg: "#1a1c20",
  surface: "#22262d",
  surfaceAlt: "#292e37",
  border: "#343a46",
  text: "#ece9e1",
  textMuted: "#9ea4b0",
  accent: "#64c2a6",
  accentBg: "rgba(100, 194, 166, 0.16)",
  warn: "#e2aa54",
  warnBg: "rgba(226, 170, 84, 0.14)",
  danger: "#e07a68",
  dangerBg: "rgba(224, 122, 104, 0.16)",
};

const LIGHT_THEME: PanelTheme = {
  isLight: true,
  bg: "#f5f1e9",
  surface: "#fbf8f2",
  surfaceAlt: "#ede7db",
  border: "#d8cfbf",
  text: "#1e1d1a",
  textMuted: "#666055",
  accent: "#287c66",
  accentBg: "rgba(40, 124, 102, 0.12)",
  warn: "#9c6812",
  warnBg: "rgba(156, 104, 18, 0.12)",
  danger: "#a8382b",
  dangerBg: "rgba(168, 56, 43, 0.11)",
};

export function usePanelTheme(): PanelTheme {
  const [isLight, setIsLight] = useState<boolean>(() => {
    if (typeof globalThis.matchMedia !== "function") {
      return false;
    }
    return globalThis.matchMedia("(prefers-color-scheme: light)").matches;
  });

  useEffect(() => {
    if (typeof globalThis.matchMedia !== "function") {
      return;
    }
    const query = globalThis.matchMedia("(prefers-color-scheme: light)");
    const listener = (ev: MediaQueryListEvent) => setIsLight(ev.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);

  return isLight ? LIGHT_THEME : DARK_THEME;
}
