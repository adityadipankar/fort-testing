# @signal/tokens

The RiggStudio design system: colour, type, spacing, radii, sizes and
elevation for every app (web planner, mobile survey app, PDF report).

The values come from the Figma file's variables and styles: **Color Primitives**,
**Semantic Colors** (Light and Dark), **Spacing & Radius**, the Geist and
JetBrains Mono text styles and the Elevation effects. Tokens marked "code only"
in `src/index.ts` are not in Figma yet; add them there when the design catches up.

## Using it

- **Web:** `main.tsx` injects `tokensCss()` as CSS custom properties, so styles
  read `var(--bg-surface)`, `var(--space-4)`, `var(--radius-md)`,
  `var(--text-caption-size)` and so on. `styles.css` also has type utilities
  (`.text-h4`, `.text-caption`, `.text-mono-xs`, `.eyebrow`, `.w-semibold`).
- **TypeScript / React Native:** import the objects: `colors("light")`, `space`,
  `radius`, `size`, `textStyle`, `fontWeight`, `elevation`.
- Use **semantic** colours (`text-secondary`, `bg-selected`, `border-focus`) in
  components, never palette steps directly.

## The ramps

Every value in every app comes from one of these. If a design needs a value
that isn't here, add a step to the ramp (and to Figma) first, then use it;
never write the number in a component.

| Ramp | Steps | Where it lives |
|---|---|---|
| Colour primitives | primary, neutral, success, warning, error, info, violet: 50…950; azure 500 · 600 (canvas outlines) | `palette` (never used directly in components) |
| Semantic colour | `bg-*`, `text-*`, `border-*`, `line-*`, `icon-*`, `map-*`, `presence-*`, light and dark | `colors(theme)`, `--{name}` |
| Space | 0 · 2 · 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 | `space`, `--space-0`…`--space-12` |
| Dot grid | pitch 36 (a third of the R at splash size) · half 18 · 1 36 · 2 72 · 3 108 · 4 144 · 5 180 · 6 216 · 7 252 · 8 288 · 12 432 | `grid`, `--grid-*` (splash, Mac loading screen, website) |
| Spacing roles | inset xs 4 · sm 8 · md 12 · lg 16 · xl 24 · 2xl 40; gap xs 4 · sm 8 · md 12 · lg 16 · xl 24 · modal-row 16; indent 24 | `inset`, `gap`, `indent` |
| Radius | none 0 · xs 2 · sm 4 · md 8 · lg 12 · xl 16 · 2xl 24 · full | `radius`, `--radius-*` |
| Type (Geist) | display-xl 56/60 · display-lg 44/48 · display 40/44 · h1 32/38 · h2 28/34 · h3 24/30 · h4 20/26 · lede 20/30 · body-lg 18/28 · body 16/24 · body-sm 14/20 · caption 12/16 · label 10/14 | `textStyle`, `--text-{style}-size` / `-line` |
| Type (JetBrains Mono) | mono-body-sm 14/20 · mono-caption 12/16 · mono-caption-sm 11/16 · mono-label 10/14 · mono-micro 8/10 | same |
| Weight | extralight 200 · light 300 · regular 400 · medium 500 · semibold 600 · bold 700 · heavy 800 | `fontWeight`, `--weight-*` |
| Letter spacing | tightest -0.03em · tighter -0.02em · tight -0.01em · normal 0 · ui 0.01em · wide 0.05em; caption, mono, chip, symbol, micro | `letterSpacing`, `tracking`, `--tracking-*` |
| Sizes | icons 10…24, controls 16…44, rows 20…32, tiles 24…40, panels, popovers, modals, measures 640 · 720 · 880, map parts | `size`, `--size-*` |
| Elevation | control · 1 · 2 · hero (light and dark), map card · chip · inset · card-sel | `elevation`, `mapShadow`, `--elevation-*`, `--shadow-map-*` |
| Rings | focus 4 · halo 4 (box-shadow width; the colour is a token) | `ring`, `--ring-*` |
| Motion | instant 50 · fast 75 · normal 150 · slow 300 · spin 700ms · linger 4s; easing standard · out · in; shift menu 3 · dialog 5 | `motion`, `easing`, `shift` |
| Opacity | wash 0.05 (coverage edge) · faint 0.1 (area fills) · tint 0.32 (coverage centre) · disabled 0.4 · muted 0.6 · soft 0.8 (and 0/1) | `opacity`, `--opacity-*` |
| Layers | raised 1 · above 2 · lifted 5 · dragging 6 · follow 20 · cursor 30 · popover-scrim 40 · popover 41 · modal 50 · toast 60 · float 70 · ghost 80 | `layer`, `--layer-*` |
| Breakpoints | phone 599 · narrow 640 · tablet 720 · laptop 960 · desktop 1511 (max-width) | `breakpoint` (media queries write the number) |
| Overlays, backdrop | scrim, hover, sheet; glass blur | `overlay`, `backdrop` |
| Mobile type (Rigg Survey) | micro 10/13 · caption2 11/13 · caption 12/16 · footnote 13/18 · label 14/19 · subhead 15/20 · callout 16/21 · body 17/22 · headline 18/23 · title3 20/25 · title2 22/28 · title1 24/30 · large 26/32 · xl 28/34 · display 30/36; tracking tighter -0.4 · tight -0.3 · wide 0.5 · wider 0.8 | `mobileTextStyle`, `mobileTracking` (via `apps/mobile/src/theme.ts`: `type`, `line`, `weight`, `space`, `size`, `radius`, `opacity`) |
| Print (PDFs) | colours `palette.print` (ink, grey, line, panel, hatch, paper, desk, white) and `palette.label`; type pt micro 6 · caption 7.5 · body 8.5 · emphasis 9 · lead 12 · subtitle 14/16 · title 20 · display 30/34/40 · cover 48/60/64; line 0.95…1.45; spacing mm 1 · 1.5 · 2 · 2.5 · 3 · 4 · 5 · 6 · 7 · 8 · 10 · 12 · 14; rule 0.75pt | `print` |

## Spacing rules

Components never pad or gap with a raw `space-N` step. They use a role, so the
same job always gets the same space:

| Role | xs | sm | md | lg | xl | 2xl |
|---|---|---|---|---|---|---|
| `inset` (padding) | 4 pills, toolbars | 8 top/bottom of rows and cards | 12 sides of components | 16 panel and section edges | 24 pages, modals | 40 top of a centred page |
| `gap` (between siblings) | 4 inside chips, ports | 8 icon and label, stacked items | 12 related blocks | 16 groups | 24 page sections | |

`indent` (24) is one tree level: a caret plus its gap, so a child lines up
under its parent's icon. Text uses its text style's line height, and rows use
the row sizes, so heights stay on the same rhythm.

## Guard

`packages/tokens/test/on-ramp.test.ts` (run by `pnpm test` and in CI on every
pull request) checks every surface:

- **Stylesheets** (`apps/web/src/styles.css`, `apps/site/src/site.css`): after
  `var(--token)` references are removed, no colour, no length over 3px (1-3px
  hairlines are fine), no em/rem/ch, no duration, no numeric weight, opacity,
  z-index or line height, and media queries use a breakpoint value. Every
  `var(--x)` must be a token.
- **Components** (web, site, mobile): no raw colours. Manufacturers' logos
  (`apps/web/src/ui/Logo.tsx`, name tiles in `packages/core/src/brands.ts`) are the one exception.
- **Mobile styles**: no numeric `fontSize`, `lineHeight`, weight, tracking,
  opacity, padding, margin, gap, position, radius or width/height literals in
  components (0 and 1-3pt hairlines aside); name a token from `theme.ts`.
- **PDF report** (`packages/report`): no raw colours; font size, line height,
  tracking, weight, padding, margin and gap in its CSS interpolate the `print`
  ramp. Page geometry (positions, widths, label-sheet specs) isn't checked.

A line can opt out with a `ramp-exempt: <reason>` comment on it or the line
above (used for Google's own logo colours, an SVG viewport and a page-grid
column). Keep these rare and always give the reason.

Drawn geometry that scales with zoom (symbols and labels on the sketch and
flowmap canvases) is computed, not styled, and isn't checked.

`test/pending.json` lists files with known off-ramp values (empty now). A
listed file can't gain new ones; take it off once it's clean.

`apps/web/test/design-system.test.ts` adds web-only rules: no inline type,
colour or spacing styles in components, and padding/margin/gap use the
spacing roles, not raw `space-N` steps.
