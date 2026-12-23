import { Platform } from "react-native";

import {
  type Ref,
  breakpoint as breakpointRamp,
  fontWeight,
  mobileTextStyle,
  motion as motionRamp,
  mobileTracking,
  opacity as opacityRamp,
  overlay,
  elevation,
  overlayDark,
  radius as radiusRamp,
  resolve,
  size as sizeRamp,
  space as spaceRamp,
} from "@signal/tokens";

/**
 * Colours for the light and dark appearance, each a primitive from the design
 * tokens (packages/tokens). This is the mobile app's semantic layer: add a key
 * here for a new role, never a hex value in a component.
 */
const refs = {
  canvas: ["neutral.150", "neutral.950"],
  surface: ["neutral.0", "neutral.900"],
  surfaceSubtle: ["neutral.200", "neutral.850"],
  /** The picked option of a segmented control on `surfaceSubtle`. */
  segmentOn: ["neutral.0", "neutral.700"],
  /** Bottom sheets and their footers sit a step off the canvas. */
  sheet: ["neutral.50", "neutral.925"],
  /** Fill of drawn symbols on the plan (outlets, speakers, doors). */
  symbolFill: ["neutral.100", "neutral.850"],
  border: ["neutral.225", "neutral.750"],
  grab: ["neutral.300", "neutral.650"],
  text: ["neutral.900", "neutral.100"],
  textMuted: ["neutral.550", "neutral.350"],
  textFaint: ["neutral.400", "neutral.450"],
  /** The quietest marks: the icon and dashed outline of an empty canvas, a step under `textFaint`. */
  markFaint: ["neutral.300", "neutral.650"],
  /** The dot grid behind the sketch canvas, as on the web (map-grid). */
  mapGrid: ["neutral.250", "neutral.800"],
  brand: ["primary.800", "primary.700"], // selection, primary actions
  brandSoft: ["primary.100", "primary.950"],
  /** Text and icons on brand, danger, warning and dark fills. */
  onBrand: ["neutral.0", "neutral.0"],
  ink: ["info.600", "info.400"], // drawn geometry
  /** Text on `ink` fills (area name tags). */
  onInk: ["neutral.0", "neutral.950"],
  inkSoft: ["info.150", "info.900"],
  hatch: ["info.150", "info.950"],
  /** Area outlines, fill and hatch, as on the web sketch and flowmap (--border-strong). */
  borderStrong: ["neutral.400", "neutral.500"],
  danger: ["error.550", "error.350"],
  dangerSoft: ["warning.100", "error.950"],
  /** File-type tiles, as on the web (KindTile): a sketch is warm paper with dark ink and a hairline border; a flowmap is solid blue. */
  sketchTile: ["warning.100", "warning.100"],
  onSketchTile: ["neutral.900", "neutral.900"],
  flowTile: ["info.600", "info.600"],
  /** Project tile (web .tile.kind-project = bg-stage-project) and the light icon on stage tiles (icon-on-stage). */
  projectTile: ["warning.600", "warning.600"],
  onStageTile: ["neutral.50", "neutral.50"],
  flowIcon: ["info.600", "info.400"],
  /** A set star, as on the web (.star-btn.on = border-selected): the selection green. */
  starOn: ["primary.700", "primary.500"],
  warning: ["warning.700", "warning.450"],
  /** The full-width "Not synced" bar at the top of the screen (web bg-warning-subtle). */
  warningSoft: ["warning.100", "warning.950"],
  /** Dark chips and hints that float over the canvas. */
  dark: ["neutral.900", "neutral.750"],
  /** Accent text on `dark` (e.g. Cancel in the drawing hint). */
  onDarkAccent: ["primary.300", "primary.300"],
  /** Ink-black primary button of the login screen. */
  ink2: ["neutral.900", "neutral.100"],
  onInk2: ["neutral.50", "neutral.950"],
  fieldFill: ["neutral.150", "neutral.850"],
  /** Shadow colour of floating controls. */
  shadow: ["neutral.950", "neutral.950"],
} as const satisfies Record<string, readonly [Ref, Ref]>;

const build = (i: 0 | 1) => ({
  ...(Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, resolve(v[i])])) as Record<keyof typeof refs, string>),
  scrim: i === 0 ? overlay.sheet : overlayDark.sheet,
});

const light = build(0);
const dark: Palette = build(1);

export type Palette = ReturnType<typeof build>;
export type Scheme = "light" | "dark";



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

/**
 * Geist, the web app's typeface, bundled in the app (assets/fonts/geist, OFL) by the expo-font
 * config plugin as one family; `fontWeight` picks the face. Every text style sets it.
 */
export const sans = Platform.select({ ios: "Geist", android: "Geist", default: '"Geist Variable", Geist, system-ui, sans-serif' });
export const mono = Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, monospace" });

/** Radii from the token ramp (radius.md 8, lg 12, xl 16, full). */
export const radius = radiusRamp;
/** Spacing steps from the token ramp: space[3] = 8, space[4] = 12, space[5] = 16… */
export const space = spaceRamp;
/** Fixed sizes from the token ramp (touch targets, thumbs, icon buttons). */
export const size = sizeRamp;
/** Window widths where the layout changes (see lib/layout.ts). */
export const breakpoint = breakpointRamp;
/** Settings, forms and reading screens: full width on a phone, a centred column on an iPad. */
export const column = { width: "100%", maxWidth: sizeRamp["measure-sm"], alignSelf: "center" } as const;
/** Font sizes of the mobile type ramp: `fontSize: type.body`. */
export const type = Object.fromEntries(Object.entries(mobileTextStyle).map(([k, v]) => [k, v.size])) as { [K in keyof typeof mobileTextStyle]: (typeof mobileTextStyle)[K]["size"] };
/** Line heights of the mobile type ramp: `lineHeight: line.body`. */
export const line = Object.fromEntries(Object.entries(mobileTextStyle).map(([k, v]) => [k, v.lineHeight])) as { [K in keyof typeof mobileTextStyle]: (typeof mobileTextStyle)[K]["lineHeight"] };
/** Font weights as React Native wants them ("600"). */
export const weight = Object.fromEntries(Object.entries(fontWeight).map(([k, v]) => [k, String(v)])) as { [K in keyof typeof fontWeight]: `${(typeof fontWeight)[K]}` };
export const tracking = mobileTracking;
export const opacity = opacityRamp;
/** Motion durations in ms (the tokens' "150ms", "4s" as numbers, for Animated). */
export const motion = Object.fromEntries(
  Object.entries(motionRamp).map(([k, v]) => [k, v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000]),
) as { [K in keyof typeof motionRamp]: number };

export const shadow = Platform.select({
  web: { boxShadow: elevation[1] } as object,
  default: { shadowColor: resolve("neutral.950"), shadowOpacity: 0.08, shadowRadius: spaceRamp[3], shadowOffset: { width: 0, height: spaceRamp[1] }, elevation: 3 },
});
