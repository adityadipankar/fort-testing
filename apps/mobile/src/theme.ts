import { Platform } from "react-native";

/**
 * Colours for the light and dark appearance. Light comes from the Figma
 * mockups; dark follows the design tokens' dark semantic colours
 * (packages/tokens: neutral.950 canvas, neutral.900 surfaces, and so on).
 */
const light = {
  canvas: "#eef1ef",
  surface: "#ffffff",
  surfaceSubtle: "#e4e9e6",
  /** The picked option of a segmented control on `surfaceSubtle`. */
  segmentOn: "#ffffff",
  /** Bottom sheets and their footers sit a step off the canvas. */
  sheet: "#f6f8f7",
  /** Fill of drawn symbols on the plan (outlets, speakers, doors). */
  symbolFill: "#f3f5f4",
  border: "#dde3df",
  grab: "#c9d2cd",
  text: "#1d2421",
  textMuted: "#68756f",
  textFaint: "#97a29c",
  brand: "#13845a", // selection, primary actions
  brandSoft: "#dcefe6",
  /** Text and icons on brand, danger, warning and dark fills. */
  onBrand: "#ffffff",
  ink: "#1565c0", // drawn geometry
  /** Text on `ink` fills (area name tags). */
  onInk: "#ffffff",
  inkSoft: "#dbe8f8",
  hatch: "#d6e0ea",
  danger: "#c62828",
  dangerSoft: "#faf1e6",
  sketchIcon: "#6d3fd1",
  flowIcon: "#1f6fd1",
  warning: "#b45309",
  /** Dark chips and hints that float over the canvas. */
  dark: "#1f2623",
  /** Accent text on `dark` (e.g. Cancel in the drawing hint). */
  onDarkAccent: "#9fe3c4",
  /** Ink-black primary button of the login screen. */
  ink2: "#212c28",
  onInk2: "#f9fbfa",
  fieldFill: "#eef1ef",
  scrim: "rgba(20,28,24,0.28)",
};

export type Palette = typeof light;
export type Scheme = "light" | "dark";

const dark: Palette = {
  canvas: "#111815",
  surface: "#212c28",
  surfaceSubtle: "#2f3b36",
  segmentOn: "#495a54",
  sheet: "#1a2320",
  symbolFill: "#2f3b36",
  border: "#3a4741",
  grab: "#53645e",
  text: "#f0f4f3",
  textMuted: "#b3c1bc",
  textFaint: "#879b94",
  brand: "#13a571",
  brandSoft: "#0b3a2a",
  onBrand: "#ffffff",
  ink: "#6ea3d8",
  onInk: "#111815",
  inkSoft: "#10304f",
  hatch: "#2a3d50",
  danger: "#e5807f",
  dangerSoft: "#3a2020",
  sketchIcon: "#ab85e1",
  flowIcon: "#6ea3d8",
  warning: "#d8a050",
  dark: "#3a4741",
  onDarkAccent: "#9fe3c4",
  ink2: "#f0f4f3",
  onInk2: "#111815",
  fieldFill: "#2f3b36",
  scrim: "rgba(0,0,0,0.5)",
};

export const palettes: Record<Scheme, Palette> = { light, dark };

/**
 * The colours of the current scheme. This object is updated in place when the
 * scheme changes (see ThemeProvider), so read it during render, never copy it
 * into module-level constants. Styles that use it go through `themed`.
 */
export const colors: Palette = { ...light };

let current: Scheme = "light";
export const currentScheme = () => current;

/** Switches `colors` (and every `themed` style sheet) to a scheme. */
export function applyScheme(scheme: Scheme) {
  if (scheme === current) return;
  current = scheme;
  Object.assign(colors, palettes[scheme]);
}

/**
 * A style sheet that follows the scheme: `themed(() => StyleSheet.create({...}))`.
 * The factory runs once per scheme, reading `colors`, and each style is looked
 * up when it is used, so components pick up the new colours when they re-render.
 */
export function themed<T extends object>(make: () => T): T {
  const cache: Partial<Record<Scheme, T>> = {};
  const get = () => (cache[current] ??= make());
  return new Proxy({} as T, {
    get: (_, key) => (get() as Record<PropertyKey, unknown>)[key],
    has: (_, key) => key in get(),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(get(), key),
  });
}

export const mono = Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, monospace" });

export const radius = { s: 8, m: 12, l: 16, pill: 999 };

export const shadow = Platform.select({
  web: { boxShadow: "0 2px 10px rgba(20,30,25,0.10)" } as object,
  default: { shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
});
