---
name: design-system-ramps
description: Set up and enforce design tokens for color, type, spacing, radius, size and motion across web, mobile, site and print. Use when starting a design system, adding dark mode, adding a CI check for off-ramp values, or building or reviewing any interface.
---

# Design system on ramps

Every color, size and space in the product comes from a short list of allowed
values, a ramp. One package holds them, every surface reads them, and a test fails
when a value is made up. Consistency then doesn't depend on anyone's memory.

## Set up

1. **One package** holds the ramps. The web gets them as CSS custom properties, and
   mobile, site and PDF code import the same objects.
2. **Three levels.** Palette (`green.600`), then meaning (`text-muted`, `bg-raised`),
   then component where it has to differ. Components use meaning, never the palette.
3. **Roles for spacing.** Components use `inset` (inside), `gap` (between) and
   `indent`, not raw steps, so the same job always gets the same space.
4. **A guard** in tests and CI, with a list of old problems that may only shrink.
5. **Dark mode** from the start. Adding it later means touching every color.

Values and the guard's rules: [references/ramps-and-guard.md](references/ramps-and-guard.md).

## When a design needs a value that isn't there

1. Look for the nearest step. Most differences of a pixel or two are accidents.
2. If the design truly needs it, add a named step to the ramp, with a comment on what
   it is for. Then use it.
3. Exempt a line only for something that isn't yours to choose, such as another
   company's brand color, and write the reason beside it.

## Interface rules

- **Show people only what they can edit.** Hide a control they have no rights to;
  don't gray it out. A disabled control is for something they can make possible now.
- **Look at spacing after every interface change.** Check each pair of stacked
  elements. Resets take margins away, so touching elements are the most common flaw.
  Fix it with a rule for the container, not a margin on one element.
- Never use the browser's `alert`, `confirm` or `prompt`.
- Show "Saved" with an icon at most. Use words when saving fails.
- Interface text can't be selected, unless it is something people copy.
- Hover responds at once, pressed is a step darker, disabled is faded, and keyboard
  focus is always visible.
- Menus, dialogs and headers are shared components. A second version of one is a bug.
- Use the same word for the same thing everywhere, including emails and help.
- Labels are regular weight unless the hierarchy needs more.

## Before calling interface work done

- [ ] Seen on screen in light and dark, at the narrowest and widest supported width
- [ ] Empty, loading, error, very long text and no-rights states
- [ ] Spacing between every pair of neighbors
- [ ] Letters with tails (g, y, p) not cut off
- [ ] Works by keyboard, with focus visible
- [ ] The guard passes with nothing added to the pending list

## Learning from products you admire

Measure what they do: type sizes, line heights, spacing, how many colors, how fast
things move. Turn that into your own ramps. Don't copy their assets, icons or text.

## Worked example

`packages/tokens/src/index.ts`, `packages/tokens/README.md`,
`packages/tokens/test/lint.ts`, `packages/tokens/test/on-ramp.test.ts`,
`apps/web/test/design-system.test.ts`, `.github/workflows/design-system.yml`.
