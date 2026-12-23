import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";
import { breakpoint, size, space } from "../theme";
import { columnsIn } from "./columns";
import { isPad } from "./device";

/**
 * How much room the window gives. It goes by the window, not the device: an iPad app in a
 * narrow Split View is laid out as on a phone.
 * - `wide`: an iPad's full width, either way up. Sheets become dialogs and side cards, lists become grids.
 * - `split`: wide enough for two panes side by side (an iPad in landscape).
 */
export function useLayout(): { wide: boolean; split: boolean } {
  const { width } = useWindowDimensions();
  return { wide: width > breakpoint.tablet, split: width > breakpoint.laptop };
}

/** The card grid of a list screen: one full-width column on a phone, two to four on an iPad. */
export function useCardGrid(): { columns: number; width: number } {
  const { width } = useWindowDimensions();
  return columnsIn(width - space[5] * 2, size["m-card-min"], space[4]);
}

/**
 * The safe area. In an iPad window that isn't full screen, iPadOS puts its own window buttons in the
 * top left corner without counting them in the plain insets, so there the top one reaches below them.
 */
export function useInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  const { top } = useSafeAreaInsets({ cornerAdaptation: "vertical" });
  return isPad && top > insets.top ? { ...insets, top } : insets;
}
