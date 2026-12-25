# Ramps and the guard

## A starting set

These served a dense desktop tool, a phone app and a site. Change the values to suit
the product, but keep the number of steps low.

| Ramp | Steps |
| --- | --- |
| Space (px) | 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 |
| Inset | xs 4, sm 8, md 12, lg 16, xl 24, 2xl 40 |
| Gap | xs 4, sm 8, md 12, lg 16, xl 24 |
| Radius (px) | 0, 2, 4, 8, 12, 16, 24, full |
| Type, web (size/line) | 10/14, 12/16, 14/20, 16/24, 20/26, 24/30, 28/34, 32/38, 40/44 |
| Type, site only | 18/28, 20/30, 44/48, 56/60 |
| Type, phone | its own ramp from 10 to 30, with body at 17/22 |
| Opacity | 0.05, 0.1, 0.32, 0.4 (disabled), 0.6, 0.8 |
| Motion (ms) | 50, 75, 150, 300 |
| Breakpoints (px) | 599, 640, 720, 960, 1200, 1511 |
| Print | type in points, spacing in mm, rules in points |

Also name: weights, letter spacing, line heights inside text styles, fixed component
sizes, shadows, layers (z-index) and cursors.

A phone keeps its own type ramp, because its reading distance and platform habits
differ. Print keeps its own, because pixels mean nothing on paper.

## Dark mode

- An attribute on the root element picks the theme. A small inline script sets it
  before the first paint, or the page flashes.
- Types require that every light token has a dark one.
- Shadows need their own dark set. Raised surfaces get lighter instead.
- Some things stay the same in both: paper, drawings, and brand logos.
- On React Native, read the theme inside each screen. A stylesheet made when the file
  loads keeps the old colors. The native splash screen needs a new build.

## The guard

It reads source files, so it is fast and needs no browser. It fails on:

- a raw color anywhere outside the tokens
- a length over 3 px that isn't a token (hairlines up to 3 px are allowed)
- a weight, family, line height, duration, opacity or layer that isn't a token
- a media query at a width that isn't a breakpoint
- a custom property that no token defines, which catches typing errors
- inline styles, and browser dialogs
- off-ramp literals in React Native styles and print CSS

A line with `ramp-exempt: <reason>` on it or above it is let through.

## Introducing it to an existing product

1. Write the guard and run it. Record the count of problems for each file in
   `pending.json`.
2. The test fails when a file goes above its count. It never asks for all of it at once.
3. Clean one file at a time, looking at the screen before and after, and take it off
   the list.
4. When the list is `{}`, keep the mechanism for the next time a rule is added.

Run it as its own CI job, so a failure names the reason.

After changing a token, restart the dev server if the CSS is generated when it starts.
