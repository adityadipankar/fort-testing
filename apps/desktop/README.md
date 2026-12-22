# RiggStudio for Mac

An Electron shell around the live web app at https://app.rigg.design. It ships
no copy of the web app, so every web deploy reaches Mac users straight away
(the web app's own "new version" prompt covers open windows). The shell only
needs a new release for changes in this folder.

What the shell adds: Dock icon, tabs, native menu (Cmd+N new window, Cmd+[ / Cmd+]
back and forward, Cmd+Shift+H home, Cmd+, team settings, zoom, full screen),
remembered window size, an offline page that reconnects by itself, and a
persistent sign-in. Link rules live in `src/links.ts`: the app's hosts stay
in the window, everything else opens in the browser.

This folder is **not** in the pnpm workspace (Electron would land in every web,
API and CI install). It has its own `package-lock.json`, and borrows esbuild,
TypeScript and vitest from the repo root, so run `pnpm install` at the root
first.

```sh
cd apps/desktop
npm install
npm start                                   # against app.rigg.design
RIGG_APP_URL=http://localhost:5173/ npm start  # against a local web app
npm test && npm run typecheck
npm run dist                                # universal .dmg + .zip in release/ (macOS only)
```

## Tabs

The window's own page is the tab strip (`src/strip.*`), in place of the title
bar. Each tab is a `WebContentsView` of the web app below it (`src/window.ts`),
so a file keeps its zoom, selection and undo while another is in front. The
first tab is Home (the dashboard); every file opens in a tab of its own. The
rules are in `src/tabs.ts`: a file that is already open is shown rather than
opened twice, a tab made with + turns into the file picked in it, and a file's
links to the dashboard go to Home.

The web app takes part through `window.riggDesktop.tabs`
(`apps/web/src/desktopTabs.ts`): its router asks the shell when a link leaves
the file on screen, and pages say their file's name, the theme and who is
signed in. A deployed web app without that still works, with links staying in
their tab.

Tabs are kept in `window-state.json` and load when first shown. Before a tab or
window closes, its pages get up to three seconds to finish saving; after that
the app asks. Switching team or logging out closes the open files.

Shortcuts: Cmd+T new tab, Cmd+W close, Cmd+Shift+T reopen, Ctrl+Tab and
Ctrl+Shift+Tab (or Cmd+Shift+] and [) next and previous, Cmd+1 Home, Cmd+2 to
Cmd+8 the tabs after it, Cmd+9 the last.

## Sign in with Google

Google breaks sign-in inside an app's own window, so "Continue with Google"
opens in the default browser. The browser ends on the web app's
`/desktop-auth` page, which opens `riggstudio://auth` with a one-time code, and
the app swaps that for its session (`src/signin.ts`). The scheme is registered
in `electron-builder.yml`. Apps before 1.0.3 can't do this; in them the web app
offers the update instead of the Google button (`apps/web/src/desktopApp.ts`).

## Releasing

`.github/workflows/desktop-release.yml` builds on GitHub's Mac runners for
every pull request that touches this folder (download it from the run's
artifacts). On `main`, bump `version` in `package.json` to publish: the
workflow creates release `desktop-v<version>` and refreshes `desktop-latest`,
which https://rigg.design/download/mac redirects to.

## Signing and notarization

Without an Apple Developer ID the app is ad-hoc signed, and macOS asks the
user to allow it once (System Settings > Privacy & Security > Open Anyway);
the download page explains this while `MAC_APP_NOTARIZED` is false in
`apps/site/src/pages.tsx`. To ship a notarized app, join the Apple Developer
Program, then add these repository secrets:

| Secret | What |
|---|---|
| `MAC_CERT_P12_BASE64` | "Developer ID Application" certificate + key exported as .p12, base64 |
| `MAC_CERT_PASSWORD` | the .p12 password |
| `APPLE_ID` | the Apple ID email of the developer account |
| `APPLE_APP_SPECIFIC_PASSWORD` | an app-specific password for that Apple ID |
| `APPLE_TEAM_ID` | the 10-character team id |

Then set `MAC_APP_NOTARIZED = true` and bump the version.

## Installer window

The dmg opens a window with RiggStudio on the left, an Applications shortcut on the right and an arrow between them (`dmg` in `electron-builder.yml`). Its background is `build/dmg-background.svg`; after changing it, re-render `build/background.png` and `background@2x.png` with `node scripts/dmg-background.mjs` (needs Playwright).

## Trackpad haptics

When something snaps into place in the web app (a door or window onto a
wall, an alignment guide, a grid line, a rack unit, a port), the page calls `window.riggDesktop.haptic()`, which
`src/preload.ts` exposes, and the Mac taps the Force Touch trackpad
(`NSHapticFeedbackManager`, the "alignment" pattern). The tap comes from
`native/haptic.m`, a tiny Node-API module that `scripts/build.mjs` compiles
with clang into a universal `dist/haptic.node` on macOS only; it is unpacked
from app.asar (`asarUnpack`) and marked as already universal (`x64ArchFiles`).
Only the app's own pages may ask for a tap, and taps are throttled
(`src/haptic.ts`). macOS plays it only while a finger is on the trackpad; with a
mouse, or off macOS, nothing happens.
