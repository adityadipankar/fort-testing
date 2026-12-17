# @signal/tokens

The Signal Mapping design system: colour, type, spacing, radii, sizes and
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

## Scales

| | Values |
|---|---|
| Space | 0 · 2 · 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 (`space-0`…`space-12`) |
| Radius | none 0 · xs 2 · sm 4 · md 8 · lg 12 · xl 16 · 2xl 24 · full |
| Type (Geist) | display 40/44 · h1 32/38 · h2 28/34 · h3 24/30 · h4 20/26 · body 16/24 · body-sm 14/20 · caption 12/16 · label 10/14 |
| Type (JetBrains Mono) | mono-body-sm 14/20 · mono-caption 12/16 · mono-caption-sm 11/16 · mono-label 10/14 |
| Weight | regular 400 · medium 500 · semibold 600 · bold 700 |
| Icons | xs 12 · sm 16 · md 20 · lg 24 |
| Controls | xs 16 · sm 24 · md 32 · lg 40; rows 20 · 28 · 36 |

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

`apps/web/test/design-system.test.ts` fails if a stylesheet or component uses a
raw colour, font size, weight, radius, spacing value or shadow, pads or gaps
with a raw `space-N` step instead of a spacing role, or uses a custom property
that isn't a token. Brand logo tiles are the one exception.
