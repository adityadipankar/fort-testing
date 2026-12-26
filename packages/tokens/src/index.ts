/**
 * RiggStudio design tokens: the one source of truth for colour, type,
 * spacing, radii, sizes and elevation in every app.
 *
 * Values come from the Figma file's variables and styles ("Color Primitives",
 * "Semantic Colors", "Spacing & Radius", the Geist / JetBrains Mono text styles
 * and the Elevation effects). Tokens marked "code only" are not in Figma yet.
 *
 * Use semantic tokens in components, never primitives. The web app reads them
 * as CSS custom properties (see `tokensCss`); React Native reads the objects.
 */

// ---------------------------------------------------------------- primitives

export const palette = {
  primary: { 50: "#f4fbf9", 100: "#e7f9f3", 150: "#d8f6ec", 200: "#c9f3e5", 250: "#b3eeda", 300: "#9be9cf", 350: "#85e1c2", 400: "#6ed8b5", 450: "#53d7a9", 500: "#29d69c", 550: "#21ca91", 600: "#18bf87", 650: "#13af7b", 700: "#0da06f", 750: "#0c8f63", 800: "#0a7f58", 850: "#0a6e4c", 900: "#095d41", 950: "#063727" },
  neutral: { 0: "#ffffff", 50: "#f9fbfa", 75: "#f4f7f6", 100: "#f0f4f3", 150: "#eef1f0", 200: "#e2e9e7", 225: "#d7e0dd", 250: "#d1d9d6", 300: "#ccd7d3", 350: "#b3c1bc", 400: "#9aaca6", 450: "#879b94", 500: "#748b83", 550: "#647771", 575: "#5f726c", 600: "#5d6f69", 650: "#53645e", 700: "#495a54", 750: "#3a4741", 800: "#313f3a", 825: "#303d38", 850: "#2f3b36", 875: "#28332f", 900: "#212c28", 925: "#1a2320", 950: "#111815" },
  success: { 50: "#f4fbf6", 100: "#e7f9ed", 150: "#d8f6e2", 200: "#c9f3d8", 250: "#b3eec8", 300: "#9be9b7", 350: "#85e1a6", 400: "#6ed895", 450: "#53d77f", 500: "#29d668", 550: "#21ca5e", 600: "#18bf55", 650: "#13af4c", 700: "#0da043", 750: "#0c8f3c", 800: "#0a7f35", 850: "#0a6e2e", 900: "#095d28", 950: "#063718" },
  warning: { 50: "#fbf8f4", 100: "#f9f2e7", 150: "#f6ebd8", 200: "#f3e4c9", 250: "#eed8b2", 300: "#e9cc9b", 350: "#e1be85", 400: "#d8b16e", 450: "#d7a450", 500: "#d69729", 550: "#ca8c21", 600: "#bf8118", 650: "#af7513", 700: "#a06a0d", 750: "#8f5f0c", 800: "#7f540a", 850: "#6e490a", 900: "#5d3e09", 950: "#372506" },
  error: { 50: "#fbf4f4", 100: "#f9e7e7", 150: "#f6d8d8", 200: "#f3c9c9", 250: "#efb2b2", 300: "#e99b9b", 350: "#e18584", 400: "#d86e6e", 450: "#d8514e", 500: "#d62929", 550: "#ca2121", 600: "#bf1818", 650: "#af1313", 700: "#a00d0d", 750: "#8f0c0c", 800: "#7f0a0a", 850: "#6e0a0a", 900: "#5d0909", 950: "#370606" },
  info: { 50: "#f4f7fb", 100: "#e7f0f9", 150: "#d8e7f6", 200: "#c9def3", 250: "#b2d0ee", 300: "#9bc2e9", 350: "#85b2e1", 400: "#6ea3d8", 450: "#4f92d7", 500: "#2980d6", 550: "#2175ca", 600: "#186bbf", 650: "#1361af", 700: "#0d57a0", 750: "#0c4e8f", 800: "#0a457f", 850: "#0a3c6e", 900: "#09335d", 950: "#061f37" },
  /** The canvas selection blue (code only): pure and saturated, so an outline stands out from the drawing. */
  azure: { 500: "#0d99ff", 600: "#007be5" },
  /** Cable labels printed on label printers (code only): pure black on white, grey for secondary text. */
  label: { paper: "#ffffff", ink: "#000000", meta: "#333333" },
  /** PDF reports and proposals (code only): navy ink on white paper, grey secondary text, softer grey rules between lines, pale teal-grey panels; on screen the pages sit on a pale teal desk. */
  print: { white: "#ffffff", paper: "#ffffff", panel: "#eaf1ee", hatch: "#c5d3ce", desk: "#d6e6e0", grey: "#5b6670", line: "#b8bec1", ink: "#061c29" },
  /** The Rigg logo's white cable lines. Its square is primary green (see logo-tile). Code only. */
  logo: { white: "#ffffff" },
  violet: { 50: "#f7f4fb", 100: "#eee7f9", 150: "#e5d8f6", 200: "#dac9f3", 250: "#cbb2ee", 300: "#bb9be9", 350: "#ab85e1", 400: "#9a6ed8", 450: "#884fd7", 500: "#7129d6", 550: "#6721ca", 600: "#5d18bf", 650: "#5413af", 700: "#4a0da0", 750: "#430c8f", 800: "#3b0a7f", 850: "#340a6e", 900: "#2c095d", 950: "#1b0637" },
} as const;

type Family = keyof typeof palette;
/** A primitive reference such as "neutral.100". */
export type Ref = { [F in Family]: `${F}.${keyof (typeof palette)[F] & (string | number)}` }[Family];

export function resolve(ref: Ref): string {
  const [family, step] = ref.split(".") as [Family, string];
  return (palette[family] as Record<string, string>)[step]!;
}

// ------------------------------------------------------------ semantic colour

/**
 * [light, dark] for each semantic colour, named as in Figma ("bg/canvas" → "bg-canvas").
 * Dark tweaks made in code when dark mode shipped (not yet in Figma): bg-surface-subtle
 * is neutral.750 (filled controls sit lighter than raised surfaces) and the bg-*-subtle
 * status fills use the 950 step so banners stay quiet.
 */
const semanticRefs = {
  // Backgrounds
  "bg-canvas": ["neutral.100", "neutral.950"],
  "bg-surface": ["neutral.0", "neutral.900"],
  "bg-surface-raised": ["neutral.0", "neutral.800"],
  "bg-surface-subtle": ["neutral.100", "neutral.750"],
  // Hover and the selected row in lists, trees and menus: a quiet grey, so
  // colour stays for the one primary action and the content (code only).
  "bg-hover": ["neutral.100", "neutral.850"],
  /** The item under the pointer in any dropdown or menu: clearly darker than the menu, in both themes (code only). */
  "bg-menu-hover": ["neutral.200", "neutral.900"],
  /** Hover on the floating canvas toolbars (raised surface), a step darker than bg-hover so it reads. */
  "bg-toolbar-hover": ["neutral.200", "neutral.900"],
  /** A table's column headings: a step away from both its rows and its group rows, in either theme (code only). */
  "bg-table-head": ["neutral.200", "neutral.900"],
  /** The rows that add a table up (subtotal, tax, total): a quiet teal (code only). */
  "bg-table-total": ["primary.50", "neutral.750"],
  "bg-row-selected": ["neutral.150", "neutral.800"],
  "bg-pressed": ["neutral.200", "neutral.750"],
  "bg-rail": ["neutral.225", "neutral.825"],
  "bg-inverse": ["neutral.900", "neutral.50"],
  "bg-auth": ["neutral.0", "neutral.900"], // login and sign-up page (code only)
  "logo-tile": ["primary.800", "primary.800"], // the Rigg mark: the brand green of the primary action (code only)
  "logo-lines": ["logo.white", "logo.white"],
  "device-bezel": ["neutral.900", "neutral.950"], // the phone frame around Rigg Survey screens on the website (code only)
  "site-guide": ["neutral.300", "neutral.800"], // the website's guide lines: the lines that have content on them (code only)
  "paper-dot": ["neutral.200", "neutral.200"], // the dot grid on a white sheet, the same in both themes (code only)
  "site-dot": ["neutral.200", "neutral.850"], // the dot grid of the website and the drawing sheets, quieter than the editors' (code only)
  // The website's four teals, and no others: what can be clicked, points of focus, lines, fills (code only).
  "site-teal": ["primary.800", "primary.300"],
  "site-teal-mid": ["primary.600", "primary.600"],
  "site-teal-light": ["primary.300", "primary.850"],
  "site-teal-faint": ["primary.100", "primary.950"],
  "bg-selected": ["primary.100", "primary.950"],
  "bg-marker": ["neutral.650", "neutral.650"],
  "bg-info": ["info.600", "info.400"],
  "bg-action-primary": ["primary.800", "primary.800"],
  "bg-action-primary-hover": ["primary.900", "primary.900"],
  "bg-action-primary-active": ["primary.950", "primary.950"],
  "bg-action-primary-disabled": ["neutral.200", "neutral.800"],
  // In the dark clearly lighter than bg-surface-raised, or it can't be seen on toolbars and dialogs (Aditya, 2026-12-26; not yet in Figma).
  "bg-action-secondary": ["neutral.200", "neutral.700"],
  "bg-action-secondary-hover": ["neutral.250", "neutral.650"],
  "bg-action-secondary-active": ["neutral.300", "neutral.600"],
  "bg-action-destructive": ["error.600", "error.600"],
  "bg-action-destructive-hover": ["error.700", "error.700"],
  "bg-action-destructive-active": ["error.800", "error.800"],
  "bg-success-subtle": ["success.100", "success.950"],
  "bg-warning-subtle": ["warning.100", "warning.950"],
  "bg-error-subtle": ["error.100", "error.950"],
  "bg-info-subtle": ["info.100", "info.950"],
  "bg-stage-sketch": ["violet.600", "violet.600"],
  "bg-sketch-paper": ["warning.100", "warning.100"], // the sketch file tile: a warm paper colour in both themes (code only)
  "bg-stage-flowmap": ["info.600", "info.600"],
  "bg-stage-billing": ["primary.800", "primary.800"],
  "bg-stage-project": ["warning.600", "warning.600"],
  "bg-stage-proposal": ["info.900", "info.900"], // proposal file tile: the navy ink of the printed proposal
  "bg-desk": ["print.desk", "neutral.950"], // the desk around BOM, proposal and invoice pages on screen: a quiet teal, dark in dark mode (code only)
  "bg-page": ["print.paper", "print.paper"], // the paper of proposals and invoices, where a logo is previewed as it prints: white in both themes (code only)
  // Text
  "text-primary": ["neutral.900", "neutral.50"],
  "text-secondary": ["neutral.600", "neutral.300"],
  "text-tertiary": ["neutral.575", "neutral.400"], // the quietest text that still reads: 4.5:1 or more on the page and on surfaces, in both themes
  "text-disabled": ["neutral.300", "neutral.700"],
  "text-inverse": ["neutral.50", "neutral.900"],
  "text-on-desk": ["neutral.900", "neutral.50"], // headings straight on the desk (code only)
  "text-on-desk-muted": ["neutral.700", "neutral.300"], // hints there (code only)
  "text-on-menu-hover": ["neutral.650", "neutral.300"], // quieter text on bg-menu-hover: 4.5:1 or more in both themes (code only)
  "text-link": ["primary.700", "primary.300"],
  "text-selected": ["primary.900", "primary.300"],
  "text-on-primary": ["neutral.50", "neutral.50"],
  "text-on-destructive": ["neutral.50", "neutral.50"],
  "text-on-marker": ["neutral.50", "neutral.50"],
  "text-success": ["success.800", "success.300"],
  "text-warning": ["warning.800", "warning.300"],
  "text-error": ["error.800", "error.300"],
  "text-error-on-action": ["error.800", "error.200"], // red text on a secondary button's fill, 4.5:1 or more in both themes (code only)
  "text-info": ["info.800", "info.300"],
  "text-canvas": ["azure.600", "azure.500"], // names on the canvas while hovered or selected, to match border-canvas (code only)
  // Borders and lines
  "border-default": ["neutral.150", "neutral.800"],
  "border-subtle": ["neutral.100", "neutral.800"],
  /** Ends a group of rows in a table: seen on a raised surface in dark, quieter than border-strong (code only). */
  "border-group": ["neutral.300", "neutral.600"],
  /** Between rows of a table: the faintest line that still shows on a raised surface in dark (code only). */
  "border-row": ["neutral.100", "neutral.750"],
  "border-strong": ["neutral.400", "neutral.500"],
  "border-focus": ["info.600", "info.400"],
  "border-selected": ["primary.700", "primary.500"],
  /** Hover, selection and drag-box outlines on the flowmap and sketch: a stark blue, as in Figma (code only). */
  "border-canvas": ["azure.500", "azure.500"],
  "border-success": ["success.300", "success.700"],
  "border-warning": ["warning.300", "warning.700"],
  "border-error": ["error.300", "error.700"],
  "border-info": ["info.300", "info.700"],
  "line-subtle": ["neutral.200", "neutral.750"],
  "line-very-subtle": ["neutral.200", "neutral.850"],
  "line-extra-subtle": ["neutral.150", "neutral.850"],
  // Icons
  "icon-default": ["neutral.700", "neutral.300"],
  "icon-muted": ["neutral.400", "neutral.600"],
  "icon-disabled": ["neutral.300", "neutral.700"],
  "icon-on-primary": ["neutral.50", "neutral.50"],
  "icon-on-inverse": ["neutral.50", "neutral.900"],
  "icon-on-stage": ["neutral.50", "neutral.50"],
  "icon-on-paper": ["neutral.900", "neutral.900"], // dark ink on the sketch paper tile (code only)
  "icon-success": ["success.600", "success.400"],
  "icon-warning": ["warning.600", "warning.400"],
  "icon-caution": ["warning.500", "warning.500"], // a small filled mark on a tool that still needs something, yellower than icon-warning (code only)
  "icon-error": ["error.600", "error.400"],
  "icon-info": ["info.600", "info.400"],
  // Site-survey (sketch) stage accents (code only)
  "bg-sketch-subtle": ["violet.100", "violet.900"],
  "text-sketch": ["violet.700", "violet.300"],
  "border-sketch": ["violet.200", "violet.800"],
  // Signal flow map (code only)
  "map-grid": ["neutral.250", "neutral.800"],
  "map-area-fill": ["neutral.100", "neutral.900"],
  "map-area-border": ["neutral.350", "neutral.600"],
  "map-port-active": ["primary.600", "primary.500"],
  // Cables (Figma "Cable" vectors and "Cable Label" 8520:6860): a quiet neutral
  // line at rest, brand green when its object or the cable itself is selected.
  // Web map lines now show status instead: map-cable-missing until defined, map-cable-done after.
  "map-cable": ["primary.600", "primary.500"],
  "map-cable-rest": ["neutral.400", "neutral.600"],
  "map-cable-label": ["neutral.50", "neutral.950"],
  "map-cable-label-bg": ["neutral.400", "neutral.600"],
  "map-cable-label-active-bg": ["success.650", "success.500"],
  "map-cable-missing": ["warning.500", "warning.400"],
  /** A cable with everything defined (product, length where needed, no check flags it). */
  "map-cable-done": ["success.600", "success.400"],
  /** A cable a check marks as wrong (signal mismatch, wrong direction, port used twice). */
  "map-cable-error": ["error.500", "error.400"],
  // Equipment rack (Figma "Equipment Rack" component). Pinned to the Figma
  // primitives so the rack keeps its look if the general surfaces change.
  "map-rack-bg": ["neutral.50", "neutral.900"],
  // Dark mirrors light's depth: slots sit recessed below the rack panel, device cards raised above them.
  "map-rack-body": ["neutral.200", "neutral.950"],
  "map-rack-rail": ["neutral.225", "neutral.925"],
  "map-rack-line": ["neutral.250", "neutral.900"],
  "map-rack-fill": ["neutral.200", "neutral.750"],
  "map-rack-card": ["neutral.0", "neutral.800"],
  "map-rack-card-border": ["neutral.200", "neutral.750"],
  "map-rack-ports": ["neutral.200", "neutral.900"],
  "map-rack-free": ["info.600", "info.400"],
  "map-port-made": ["success.600", "success.400"],
  "map-port-open": ["neutral.300", "neutral.650"],
  // Object card (Figma "Object Card", 7858:16022), pinned like the rack. Same face as a
  // device in a rack (Aditya, 2026-12-21), so a device looks alike wherever it sits.
  "map-card-bg": ["neutral.0", "neutral.800"],
  "map-card-band": ["neutral.75", "neutral.875"],
  "map-card-divider": ["neutral.100", "neutral.750"],
  "map-card-border": ["neutral.400", "neutral.600"],
  "map-port-soft": ["neutral.200", "neutral.700"],
  // Live editing: each teammate on a map gets one of these for their cursor,
  // selection ring and avatar (code only). Mid steps read on light and dark.
  "presence-0": ["violet.500", "violet.400"],
  "presence-1": ["info.550", "info.400"],
  "presence-2": ["warning.550", "warning.450"],
  "presence-3": ["error.450", "error.400"],
  "presence-4": ["primary.750", "primary.550"],
  "presence-5": ["neutral.650", "neutral.400"],
} as const satisfies Record<string, readonly [Ref, Ref]>;

export type ColorToken = keyof typeof semanticRefs;
export type Theme = "light" | "dark";

export function colors(theme: Theme = "light"): Record<ColorToken, string> {
  const i = theme === "light" ? 0 : 1;
  return Object.fromEntries(Object.entries(semanticRefs).map(([k, v]) => [k, resolve(v[i] as Ref)])) as Record<ColorToken, string>;
}

/** Overlay behind modals (code only): neutral.950 at 30%. */
export const overlay = {
  scrim: "rgb(17 24 21 / 0.12)",
  hover: "rgb(17 24 21 / 0.04)",
  /** Behind mobile bottom sheets: deeper, so the sheet reads as modal on a small screen. */
  sheet: "rgba(17, 24, 21, 0.28)",
} as const;
/** Dark theme overlays (code only): a deeper scrim, and hover lightens instead of darkening. */
export const overlayDark = { scrim: "rgb(0 0 0 / 0.5)", hover: "rgb(249 251 250 / 0.06)", sheet: "rgba(0, 0, 0, 0.5)" } as const;

// ------------------------------------------------------------------ spacing

/** Figma "Spacing & Radius" › space/0…12, in px. */
export const space = { 0: 0, 1: 2, 2: 4, 3: 8, 4: 12, 5: 16, 6: 20, 7: 24, 8: 32, 9: 40, 10: 48, 11: 64, 12: 80 } as const;
export type SpaceToken = keyof typeof space;

/**
 * Spacing roles (code only). Components use these, not raw space steps, so the
 * same job always gets the same space:
 * - inset: padding inside something. xs for pills and toolbars, sm for the
 *   vertical padding of compact rows and cards, md for the horizontal padding of
 *   components (cards, buttons, inputs, list and popover rows), lg for the edge
 *   of panels and sections, xl for pages and modals, 2xl for the top of a
 *   centred page.
 * - gap: space between siblings. xs inside chips and ports, sm between an icon
 *   and its label or between stacked items, md between related blocks, lg
 *   between groups, xl between page sections. modal-row is the standard space
 *   between rows of elements in a modal (title, each field, the buttons).
 * - indent: one level of a tree (caret width plus its gap).
 */
export const inset = { xs: space[2], sm: space[3], md: space[4], lg: space[5], xl: space[7], "2xl": space[9] } as const;
export const gap = { xs: space[2], sm: space[3], md: space[4], lg: space[5], xl: space[7], "modal-row": space[5] } as const;
export const indent = space[7];

/** Figma radius/*, in px. 3xl is code only: the corner of the device outline on the website. */
export const radius = { none: 0, xs: 2, sm: 4, md: 8, lg: 12, xl: 16, "2xl": 24, "3xl": 36, full: 9999 } as const;
export type RadiusToken = keyof typeof radius;

// ------------------------------------------------------------------- sizes

/** Fixed component sizes, in px (code only). */
export const size = {
  "icon-xs": 12,
  "icon-sm": 16,
  "icon-md": 20,
  "icon-lg": 24,
  "control-xs": 16,
  "control-sm": 24,
  "control-md": 28,
  "control-lg": 40,
  /** Bottom tool dock buttons (benchmark: Figma and Rayon toolbars, 24px icons). */
  "dock-btn": 36,
  "row-sm": 20,
  "row-md": 28,
  "row-lg": 32,
  /** A table's row-number column: room for three digits. */
  "col-number": 48,
  "tile-sm": 24,
  "tile-row": 28,
  "tile-md": 32,
  "tile-lg": 40,
  topbar: 48,
  /** An editor's header: the file's name over its project's, with inset.md above and below. */
  "editor-head": 60,
  /** The same header floating over the canvas as a card: inset.sm above and below. */
  "editor-head-float": 52,
  "panel-head": 40,
  "panel-w": 300,
  /** The flowmap editor's Site panel: wide enough to read the sketch. */
  "site-panel-w": 420,
  /** How far an editor's side panes can be dragged: Figma's own limits (left 240-450, right 240-500). */
  "pane-min-w": 240,
  /** A pane full of form rows (proposal and invoice settings) stops here, where the rows still fit. */
  "pane-form-min-w": 360,
  /** Below this a right pane's header shows its secondary buttons as icons. */
  "pane-tight-w": 400,
  "pane-left-max-w": 450,
  "pane-right-max-w": 500,
  /** What resizable panes leave free for a canvas, and for a page preview that scales to fit. */
  "canvas-min-w": 720,
  "preview-min-w": 540,
  "sidebar-w": 260,
  "page-w": 880,
  /** Wide data pages (the staff admin dashboard). */
  "page-wide-w": 1200,
  /** Plot height of a small bar chart. */
  "chart-h": 160,
  /** Thickness of a horizontal meter bar. */
  "meter-h": 6,
  "popover-sm": 240,
  "popover-md": 300,
  "popover-w": 360,
  "popover-max-h": 560,
  /** Every ordinary dialog: confirmations, forms, sharing, pricing (Aditya: one standard width, not too wide). */
  "modal-w": 480,
  /** Dialogs that hold a table or two columns: Settings, Revisions, price list import, shortcuts. */
  "modal-wide-w": 720,
  /** A starter template card (picture, name, counts) in the dashboard's template strip. */
  "template-card-w": 180,
  /** The Settings dialog (Account, Notifications, Security tabs): fixed height so tabs don't jump. */
  "settings-modal-h": 640,
  /** Profile picture in Settings > Account. */
  "avatar-lg": 64,
  /** The notifications inbox under the bell. */
  "inbox-w": 400,
  // Signal flow map (unscaled px)
  "map-card-w": 280,
  /** One screen px on the flowmap: the editor sets it to 1/zoom so strokes keep their width at any zoom. */
  "map-stroke": 1,
  "map-symbol": 28,
  // Layers tree row (Figma "Layer Row", Size=Default)
  "map-row": 29,
  "map-logo": 36,
  "map-rack-w": 300,
  "map-rack-radius": 6,
  "map-u": 34,
  "map-u-band": 26,
  "map-dot": 8,
  "map-glyph": 7,
  /** Cables: straight run out of a port before the first bend, space kept from cards they pass, and between parallel cables (fits a label). */
  "map-cable-lead": space[7],
  "map-cable-clear": space[4],
  "map-cable-lane": space[6],
  "map-cable-label-gap": space[3],
  "icon-2xs": 11,
  "icon-3xs": 10,
  /** A small tick or notch drawn as a line (rack U marks). */
  "tick": 4,
  /** Tall buttons on the marketing site. */
  "control-xl": 44,
  /** Login and sign-up form column. */
  "auth-w": 336,
  /** The soft glow behind the login form (an ellipse). */
  "auth-glow-w": 380,
  "auth-glow-h": 420,
  /** Single-column forms (new project). */
  "form-w": 520,
  /** Narrowest a text field may shrink to before wrapping onto its own line. */
  "field-min-w": 220,
  /** Short number fields in a row (a quantity), and the right-aligned amount beside them. */
  "num-field-w": 64,
  "amount-w": 96,
  // Reading widths: short lines (ledes, CTAs), body copy, wide headings.
  "measure-sm": 640,
  measure: 720,
  "measure-lg": 880,
  /** Marketing site: header height and page width. */
  "site-head": 64,
  "site-w": 1512,
  /** Marketing site: the mobile menu button and its dropdown. */
  "site-menu-btn": 36,
  "site-menu-w": 200,
  // Mobile app (Rigg Survey, pt): touch targets and fixed parts from its Figma mockups.
  "m-slot": 22,
  /** Status dots (sync state, surface kind). */
  "status-dot": 7,
  /** A chevron drawn from two borders (select fields). */
  chevron: 7,
  /** The login form column on phones and tablets. */
  "m-panel-w": 380,
  "m-icon-btn": 30,
  "m-pill": 34,
  "m-send": 38,
  "m-undo-btn": 42,
  "m-button": 46,
  "m-input": 50,
  "m-cta": 52,
  /** The logo tile on Log in and Sign up. */
  "m-logo": 60,
  "m-palette-btn": 70,
  "m-tile": 72,
  /** The Rigg mark on the Mac app's loading screen, as big as Rigg Survey's splash (code only). */
  "splash-mark": 144,
  /** The Mac app's tab strip: its height, a tab's width (it shrinks to the minimum before the strip scrolls), and the room for the window's buttons (code only). */
  "tab-strip": 40,
  "tab-w": 200,
  "tab-min-w": 96,
  "tab-lights": 80,
  "m-pill-max": 230,
  /** The size a sketch's plan preview is drawn at, then scaled into a file card's 3:2 sheet. */
  "m-thumb-w": 360,
  "m-thumb-h": 240,
  /** The narrowest a file or project card gets before a tablet's grid drops a column. */
  "m-card-min": 300,
} as const;
export type SizeToken = keyof typeof size;

/**
 * The dot grid (code only): Rigg Survey's splash, the Mac app's loading screen
 * and the website all sit on it. One pitch is a third of the R's height at
 * splash size (the R spans 18 of the mark's 24 units), so the R's edges run
 * along lines of dots. Steps are whole pitches (plus a half), and the website
 * lays out frames, gaps and sections on them.
 */
const PITCH = (size["splash-mark"] * 18) / 24 / 3;
export const grid = {
  half: PITCH / 2,
  1: PITCH,
  2: PITCH * 2,
  3: PITCH * 3,
  4: PITCH * 4,
  5: PITCH * 5,
  6: PITCH * 6,
  7: PITCH * 7,
  8: PITCH * 8,
  12: PITCH * 12,
} as const;
export type GridToken = keyof typeof grid;

/**
 * Breakpoints, in px (code only): the widest viewport each layout applies to.
 * CSS can't read custom properties in media queries, so stylesheets write the
 * number and the guard checks it is one of these.
 */
export const breakpoint = { phone: 599, narrow: 640, tablet: 720, laptop: 960, landscape: 1200, desktop: 1511 } as const;

/**
 * Pointer cursors (code only). `select` is the canvas arrow: an arrowhead
 * without a tail, dark fill with a light outline so it reads on light and
 * dark canvases, hotspot at the tip. `arrow` is the normal system arrow that
 * every other control uses; a canvas swaps it for `select` (see web styles).
 */
const cursorArrowhead = (fill: string, outline: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M3 3 L20 10 L12.5 12.5 L10 20 Z' fill='${fill}' stroke='${outline}' stroke-width='1.5' stroke-linejoin='round'/></svg>`,
  )}") 3 3, default`;
/** The pen nib of vector tools (Figma's pen): same dark fill and light outline, hotspot at the nib's tip, bottom left. */
const cursorPen = (fill: string, outline: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><g transform='translate(3 21) rotate(45)' stroke='${outline}' stroke-width='1.5' stroke-linejoin='round'><path d='M0 0 L-5 -12 L-3 -16 L3 -16 L5 -12 Z' fill='${fill}'/><path d='M-4 -16 h8 v-3 h-8 Z' fill='${fill}'/><path d='M0 -1 V-8' stroke-width='1' fill='none'/><circle cx='0' cy='-9.5' r='1.5' fill='${outline}' stroke='none'/></g></svg>`,
  )}") 3 21, crosshair`;
export const cursor = { arrow: "default", select: cursorArrowhead(palette.neutral[950], palette.neutral[0]), pen: cursorPen(palette.neutral[950], palette.neutral[0]) } as const;

/** Opacity steps (code only): disabled controls, dimmed items, quiet artwork. */
export const opacity = { wash: 0.05, faint: 0.1, tint: 0.32, disabled: 0.4, muted: 0.6, soft: 0.8 } as const;

/**
 * Stacking order (code only). Inside a component, raised/above/lifted order
 * siblings; app-level layers float over everything below them.
 */
export const layer = {
  raised: 1,
  above: 2,
  lifted: 5,
  dragging: 6,
  follow: 20,
  cursor: 30,
  "popover-scrim": 40,
  popover: 41,
  modal: 50,
  toast: 60,
  float: 70,
  ghost: 80,
} as const;

// -------------------------------------------------------------- typography

export const fontFamily = {
  sans: '"Geist Variable", Geist, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
} as const;

export const fontWeight = { extralight: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800 } as const;
export type FontWeightToken = keyof typeof fontWeight;

/** Figma text styles: size and line height in px. Weight is chosen separately. */
export const textStyle = {
  /** Marketing site hero headline (code only). */
  "display-xl": { family: "sans", size: 56, lineHeight: 60 },
  /** Marketing page headlines and prices (code only). */
  "display-lg": { family: "sans", size: 44, lineHeight: 48 },
  display: { family: "sans", size: 40, lineHeight: 44 },
  h1: { family: "sans", size: 32, lineHeight: 38 },
  h2: { family: "sans", size: 28, lineHeight: 34 },
  h3: { family: "sans", size: 24, lineHeight: 30 },
  h4: { family: "sans", size: 20, lineHeight: 26 },
  /** Marketing ledes (code only). */
  lede: { family: "sans", size: 20, lineHeight: 30 },
  /** Marketing body copy and legal prose (code only). */
  "body-lg": { family: "sans", size: 18, lineHeight: 28 },
  body: { family: "sans", size: 16, lineHeight: 24 },
  "body-sm": { family: "sans", size: 14, lineHeight: 20 },
  caption: { family: "sans", size: 12, lineHeight: 16 },
  label: { family: "sans", size: 10, lineHeight: 14 },
  "mono-body-sm": { family: "mono", size: 14, lineHeight: 20 },
  "mono-caption": { family: "mono", size: 12, lineHeight: 16 },
  "mono-caption-sm": { family: "mono", size: 11, lineHeight: 16 },
  "mono-label": { family: "mono", size: 10, lineHeight: 14 },
  /** Cable labels on the map (Figma "Cable Label": JetBrains Mono Medium 8/10). */
  "mono-micro": { family: "mono", size: 8, lineHeight: 10 },
} as const;
export type TextStyleToken = keyof typeof textStyle;

/**
 * The mobile app's type ramp (Rigg Survey, code only). Mobile keeps the
 * iOS-style sizes from its Figma mockups (13 footnote, 15 subhead, 17 body…)
 * rather than the desktop ramp (Aditya, 2026-12-19). Size and line height in pt.
 */
export const mobileTextStyle = {
  micro: { size: 10, lineHeight: 13 },
  caption2: { size: 11, lineHeight: 13 },
  caption: { size: 12, lineHeight: 16 },
  footnote: { size: 13, lineHeight: 18 },
  label: { size: 14, lineHeight: 19 },
  subhead: { size: 15, lineHeight: 20 },
  callout: { size: 16, lineHeight: 21 },
  body: { size: 17, lineHeight: 22 },
  headline: { size: 18, lineHeight: 23 },
  title3: { size: 20, lineHeight: 25 },
  title2: { size: 22, lineHeight: 28 },
  title1: { size: 24, lineHeight: 30 },
  large: { size: 26, lineHeight: 32 },
  xl: { size: 28, lineHeight: 34 },
  display: { size: 30, lineHeight: 36 },
} as const;
export type MobileTextStyleToken = keyof typeof mobileTextStyle;

/**
 * Print ramps for the PDF report, proposal and cable labels (code only). The
 * PDFs follow their own concept-deck look (packages/report), so they get their
 * own scale in print units: type in pt, spacing in mm, unitless line heights.
 */
export const print = {
  type: { micro: 6, caption: 7.5, body: 8.5, emphasis: 9, lead: 12, subtitle: 14, "subtitle-lg": 16, title: 20, "display-sm": 30, display: 34, "display-lg": 40, "cover-sm": 48, cover: 60, "cover-lg": 64 },
  line: { cover: 0.95, solid: 1, title: 1.12, snug: 1.2, normal: 1.3, body: 1.38, loose: 1.45 },
  tracking: { display: "-0.005em", cover: "-0.01em", caps: "0.02em", code: "0.04em" },
  /** Spacing in mm. */
  space: { 1: 1, 2: 1.5, 3: 2, 4: 2.5, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8, 11: 10, 12: 12, 13: 14 },
  /** Hairline rules in pt. */
  rule: 0.75,
  /** Under each page on screen, like a sheet in Apple Preview: a crisp edge and a tight, slightly dropped shadow. Never printed. */
  "page-shadow": "0 0 0 0.5px rgb(6 28 41 / 0.12), 0 1px 3px rgb(6 28 41 / 0.18), 0 4px 12px rgb(6 28 41 / 0.16)",
  /** Darkens the top and bottom of the cover photo so the white type reads. */
  "cover-shade": "linear-gradient(180deg, rgba(6,28,41,.25) 0%, rgba(6,28,41,0) 30%, rgba(6,28,41,0) 55%, rgba(6,28,41,.45) 100%)",
  /** Fades the top and bottom of a hand-sketched cover into the white paper so the dark type reads. */
  "cover-fade": "linear-gradient(180deg, rgba(255,255,255,.92) 0%, rgba(255,255,255,.75) 14%, rgba(255,255,255,0) 30%, rgba(255,255,255,0) 48%, rgba(255,255,255,.9) 72%, rgba(255,255,255,1) 100%)",
  /** How strongly the picture behind a text page shows, so the text reads on it. */
  "backdrop-opacity": 0.22,
} as const;

/**
 * A top-to-bottom fade like `cover-shade`, clear somewhere in the middle, as flat see-through layers
 * for a renderer that can't print one. Each layer reaches from its edge to where the fade gets
 * lighter, so there are no gaps between them to show as lines.
 */
export function fadeSteps(gradient: string, steps = 32): { edge: "top" | "bottom"; height: string; color: string }[] {
  const stops = [...gradient.matchAll(/rgba\(([\d.]+),([\d.]+),([\d.]+),([\d.]+)\) ([\d.]+)%/g)].map((m) => ({ rgb: m.slice(1, 4).join(","), a: Number(m[4]), at: Number(m[5]) }));
  const clear = stops.findIndex((s) => s.a === 0);
  const clearEnd = stops.length - 1 - [...stops].reverse().findIndex((s) => s.a === 0);
  if (clear < 0) return [];
  const alpha = (y: number) => {
    const i = Math.max(1, stops.findIndex((s) => s.at >= y));
    const [p, q] = [stops[i - 1]!, stops[i]!];
    return p.a + ((q.a - p.a) * (y - p.at)) / (q.at - p.at);
  };
  /** Layers from one edge towards the clear middle, the longest and lightest first. */
  const side = (from: number, to: number, edge: "top" | "bottom") => {
    const out: { edge: "top" | "bottom"; height: string; color: string }[] = [];
    let under = 0;
    for (let i = steps - 1; i >= 0 && from !== to; i--) {
      // The colour halfway through the step.
      const a = alpha(from + ((to - from) * (i + 0.5)) / steps);
      const layer = under >= 1 ? 0 : 1 - (1 - a) / (1 - under);
      under = Math.max(under, a);
      if (layer > 0) out.push({ edge, height: ((Math.abs(to - from) * (i + 1)) / steps).toFixed(2), color: `rgba(${stops[0]!.rgb},${layer.toFixed(4)})` });
    }
    return out;
  };
  return [...side(0, stops[clear]!.at, "top"), ...side(100, stops[clearEnd]!.at, "bottom")];
}

/** Mobile letter spacing in pt (code only): tight titles, wide uppercase eyebrows. */
export const mobileTracking = { tighter: -0.4, tight: -0.3, wide: 0.5, wider: 0.8 } as const;

/** Uppercase eyebrow labels (code only). */
export const letterSpacing = { tightest: "-0.03em", tighter: "-0.02em", tight: "-0.01em", normal: "0", ui: "0.01em", wide: "0.05em" } as const;

// --------------------------------------------------------------- elevation

/**
 * Layered shadows for things that float (code only, replacing Figma's centred
 * glows): a half-pixel hairline that stands in for a border, a tight contact
 * shadow and a wide soft one.
 * - control: the raised thumb of a segmented control, a pressed chip.
 * - 1: docks and toolbars over the canvas, a lifted card, small menus.
 * - 2: popovers, menus and modals.
 */
export const elevation = {
  control: "0 0 0 0.5px rgb(17 24 21 / 0.08), 0 1px 2px rgb(17 24 21 / 0.08)",
  1: "0 0 0 0.5px rgb(17 24 21 / 0.04), 0 1px 3px rgb(17 24 21 / 0.06), 0 2px 10px rgb(17 24 21 / 0.08)",
  2: "0 0 0 0.5px rgb(17 24 21 / 0.06), 0 2px 6px rgb(17 24 21 / 0.06), 0 10px 28px rgb(17 24 21 / 0.12)",
  /** Marketing product shots: popover depth plus a long brand-green glow below. */
  hero: "0 0 0 0.5px rgb(17 24 21 / 0.06), 0 2px 6px rgb(17 24 21 / 0.06), 0 10px 28px rgb(17 24 21 / 0.12), 0 40px 80px -40px rgb(10 128 89 / 0.25)",
  /** The same shots inside a card, where a softer lift is enough: lighter and wider than 2, with no glow. */
  soft: "0 0 0 0.5px rgb(17 24 21 / 0.05), 0 2px 8px rgb(17 24 21 / 0.03), 0 12px 48px rgb(17 24 21 / 0.07)",
} as const;

/** Dark theme elevation (code only): soft shadows read as a dark halo plus a faint light edge. */
export const elevationDark: Record<keyof typeof elevation, string> = {
  control: "0 0 0 0.5px rgb(249 251 250 / 0.08), 0 1px 2px rgb(0 0 0 / 0.4)",
  1: "0 0 0 1px rgb(249 251 250 / 0.06), 0 2px 8px rgb(0 0 0 / 0.5)",
  2: "0 0 0 1px rgb(249 251 250 / 0.08), 0 4px 16px rgb(0 0 0 / 0.6)",
  hero: "0 0 0 1px rgb(249 251 250 / 0.08), 0 4px 16px rgb(0 0 0 / 0.6), 0 40px 80px -40px rgb(10 128 89 / 0.25)",
  soft: "0 0 0 1px rgb(249 251 250 / 0.06), 0 12px 48px rgb(0 0 0 / 0.4)",
} as const;

/** Focus and hover rings drawn with box-shadow (code only): ring width, then the colour token. */
export const ring = { focus: 4, halo: 4 } as const;

/** Reading measures in characters (code only): short helper text under empty states and forms. */
export const measure = { short: "46ch" } as const;

/** Frosted glass behind sticky headers (code only). */
export const backdrop = { glass: "saturate(1.4) blur(12px)" } as const;

/** Letter spacing of the small type styles in Figma, as a share of the size (code only). */
export const tracking = { caption: "0.01em", mono: "0.02em", chip: "0.04em", symbol: "-0.04em", micro: "0.03em" } as const;

/** Small shadows of the signal flow map, from the Figma rack component (code only). */
export const mapShadow = {
  card: "0 1px 3px rgb(33 43 41 / 0.06)",
  chip: "0 1px 2px rgb(33 43 41 / 0.05)",
  inset: "inset 0 1px 2px rgb(19 28 25 / 0.05)",
  /** Selected object card: a soft brand-green glow. */
  "card-sel": "0 2px 8px rgb(13 153 255 / 0.18)",
} as const;

/** Dark theme map shadows (code only). */
export const mapShadowDark = {
  card: "0 1px 3px rgb(0 0 0 / 0.4)",
  chip: "0 1px 2px rgb(0 0 0 / 0.35)",
  inset: "inset 0 1px 2px rgb(0 0 0 / 0.3)",
} as const;

/**
 * Motion (code only). Hover and press are near-instant so the UI feels direct;
 * things that appear (menus, tooltips) take `fast`, dialogs and panels
 * `normal`, and only large moves take `slow`. Menus slide 3px from the side
 * they open from; dialogs rise 5px. Every animation stops under
 * prefers-reduced-motion.
 */
export const motion = { instant: "50ms", fast: "75ms", normal: "150ms", slow: "300ms", spin: "700ms", draw: "1500ms", linger: "4s" } as const;
/** How far things travel as they appear (code only): menus slide 3px, dialogs rise 5px. */
export const shift = { menu: 3, dialog: 5 } as const;
export const easing = { standard: "ease-in-out", out: "cubic-bezier(0.33, 0, 0, 1)", in: "cubic-bezier(0.45, 0, 0.2, 1)" } as const;

// ---------------------------------------------------------------- CSS vars

/** Every token as CSS custom properties, light theme on :root and dark on [data-theme="dark"]. */
export function tokensCss(): string {
  const px = (n: number) => (n === 0 ? "0" : `${n}px`);
  const decl = (entries: [string, string][]) => entries.map(([k, v]) => `  --${k}: ${v};`).join("\n");
  const shared: [string, string][] = [
    ...Object.entries(palette).flatMap(([f, steps]) => Object.entries(steps).map(([s, hex]) => [`${f}-${s}`, hex] as [string, string])),
    ...Object.entries(space).map(([k, v]) => [`space-${k}`, px(v)] as [string, string]),
    ...Object.entries(inset).map(([k, v]) => [`inset-${k}`, px(v)] as [string, string]),
    ...Object.entries(gap).map(([k, v]) => [`gap-${k}`, px(v)] as [string, string]),
    ["indent", px(indent)],
    ...Object.entries(radius).map(([k, v]) => [`radius-${k}`, px(v)] as [string, string]),
    ...Object.entries(size).map(([k, v]) => [`size-${k}`, px(v)] as [string, string]),
    ...Object.entries(grid).map(([k, v]) => [`grid-${k}`, px(v)] as [string, string]),
    ["font-sans", fontFamily.sans],
    ["font-mono", fontFamily.mono],
    ...Object.entries(fontWeight).map(([k, v]) => [`weight-${k}`, String(v)] as [string, string]),
    ...Object.entries(textStyle).flatMap(([k, t]) => [
      [`text-${k}-size`, px(t.size)],
      [`text-${k}-line`, px(t.lineHeight)],
    ] as [string, string][]),
    ...Object.entries(letterSpacing).map(([k, v]) => [`tracking-${k}`, v] as [string, string]),
    ...Object.entries(tracking).map(([k, v]) => [`tracking-${k}`, v] as [string, string]),
    ...Object.entries(mapShadow).map(([k, v]) => [`shadow-map-${k}`, v] as [string, string]),
    ...Object.entries(elevation).map(([k, v]) => [`elevation-${k}`, v] as [string, string]),
    ...Object.entries(overlay).map(([k, v]) => [`overlay-${k}`, v] as [string, string]),
    ...Object.entries(motion).map(([k, v]) => [`motion-${k}`, v] as [string, string]),
    ...Object.entries(shift).map(([k, v]) => [`shift-${k}`, px(v)] as [string, string]),
    ...Object.entries(opacity).map(([k, v]) => [`opacity-${k}`, String(v)] as [string, string]),
    ...Object.entries(cursor).map(([k, v]) => [`cursor-${k}`, v] as [string, string]),
    ...Object.entries(layer).map(([k, v]) => [`layer-${k}`, String(v)] as [string, string]),
    ...Object.entries(ring).map(([k, v]) => [`ring-${k}`, px(v)] as [string, string]),
    ...Object.entries(measure).map(([k, v]) => [`measure-${k}`, v] as [string, string]),
    ...Object.entries(backdrop).map(([k, v]) => [`backdrop-${k}`, v] as [string, string]),
    ...Object.entries(easing).map(([k, v]) => [`ease-${k}`, v] as [string, string]),
  ];
  const themed = (t: Theme) => Object.entries(colors(t)) as [string, string][];
  const darkEffects: [string, string][] = [
    ...Object.entries(mapShadowDark).map(([k, v]) => [`shadow-map-${k}`, v] as [string, string]),
    ...Object.entries(elevationDark).map(([k, v]) => [`elevation-${k}`, v] as [string, string]),
    ...Object.entries(overlayDark).map(([k, v]) => [`overlay-${k}`, v] as [string, string]),
  ];
  // color-scheme makes scrollbars, form controls and the caret follow the theme.
  return `:root {\n  color-scheme: light;\n${decl(shared)}\n${decl(themed("light"))}\n}\n[data-theme="dark"] {\n  color-scheme: dark;\n${decl(themed("dark"))}\n${decl(darkEffects)}\n}\n`;
}
