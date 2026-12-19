import { colors } from "@signal/tokens";
import { describe, expect, it } from "vitest";
import app from "../app.json";

/** The native splash (app.json) can't read tokens, so keep its colour in step with the in-app splash's: the logo tile. */
describe("launch screen", () => {
  it("fills the screen with the logo tile's green, light and dark", () => {
    const plugin = app.expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-splash-screen") as [string, { backgroundColor: string; imageWidth: number; dark: { backgroundColor: string } }];
    const tile = colors("light")["logo-tile"].toLowerCase();
    expect(plugin[1].backgroundColor.toLowerCase()).toBe(tile);
    expect(plugin[1].dark.backgroundColor.toLowerCase()).toBe(colors("dark")["logo-tile"].toLowerCase());
    // No logo on the native screen: the in-app splash draws the R from the grid.
    expect((plugin[1] as unknown as { image: string }).image).toBe("./assets/splash-blank.png");
  });
});
