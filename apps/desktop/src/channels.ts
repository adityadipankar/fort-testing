/** Message names between the shell and its pages. */
/** Web app -> shell: open an address, name the tab, theme, account (src/preload.ts). */
export const APP_CHANNEL = "rigg:tabs";
/** Shell -> web app: go to an address without reloading. */
export const GO_CHANNEL = "rigg:go";
/** Tab strip -> shell: what was clicked (src/strip-preload.ts). */
export const STRIP_CHANNEL = "rigg:strip";
/** Shell -> tab strip: the tabs to draw. */
export const STATE_CHANNEL = "rigg:strip-state";
