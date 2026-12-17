import { Platform } from "react-native";

/** Colours and type from the Figma mockups. */
export const colors = {
  canvas: "#eef1ef",
  surface: "#ffffff",
  surfaceSubtle: "#e4e9e6",
  border: "#dde3df",
  text: "#1d2421",
  textMuted: "#68756f",
  textFaint: "#97a29c",
  brand: "#13845a", // selection, primary actions
  brandSoft: "#dcefe6",
  ink: "#1565c0", // drawn geometry
  inkSoft: "#dbe8f8",
  hatch: "#d6e0ea",
  danger: "#c62828",
  sketchIcon: "#6d3fd1",
  flowIcon: "#1f6fd1",
  warning: "#b45309",
  dark: "#1f2623",
};

export const mono = Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, monospace" });

export const radius = { s: 8, m: 12, l: 16, pill: 999 };

export const shadow = Platform.select({
  web: { boxShadow: "0 2px 10px rgba(20,30,25,0.10)" } as object,
  default: { shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
});
