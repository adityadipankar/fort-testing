import { defaultLengthUnit, formatLength, type LengthUnit, type RoomDesign } from "@signal/core";
import { createContext, useContext } from "react";

/** The unit a sketch's lengths read in: the sketch's own choice, else the browser's local default. */
export function sketchUnit(design: RoomDesign | null | undefined): LengthUnit {
  return design?.sketch.unit ?? defaultLengthUnit(typeof navigator === "undefined" ? undefined : navigator.language);
}

const UnitContext = createContext<LengthUnit>(sketchUnit(null));
export const UnitProvider = UnitContext.Provider;

/** The current sketch's length unit (set by SurveyPage). */
export function useLengthUnit(): LengthUnit {
  return useContext(UnitContext);
}

/** A length in the sketch's unit, for chips and labels. */
export function useFormatLength(): (mm: number) => string {
  const unit = useLengthUnit();
  return (mm: number) => formatLength(mm, unit);
}

/** A length for the small chips on the plan: no suffix in metric (the unit is picked in the panel), marks in feet and inches. */
export function useChipLength(): (mm: number) => string {
  const unit = useLengthUnit();
  return (mm: number) => formatLength(mm, unit, { suffix: false });
}
