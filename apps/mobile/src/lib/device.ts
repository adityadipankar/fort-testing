import { Platform } from "react-native";

/** An iPad: every screen turns with it. Phones stay in portrait. How a screen is laid out follows the window's width instead (see lib/layout.ts). */
export const isPad = Platform.OS === "ios" && Platform.isPad;

/** What the app calls the device it is on. */
export const deviceName = isPad ? "iPad" : "phone";
