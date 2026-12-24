import { Icon } from "../ui/Icon";
import type { SheetTool, useSheetTools } from "./useSheetTools";

const TOOLS: { id: SheetTool; icon: "select" | "eraser" | "ruler"; label: string; title: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V)" },
  { id: "erase", icon: "eraser", label: "Eraser", title: "Eraser (E): click a dimension or a device to take it off" },
  { id: "dim", icon: "ruler", label: "Dimension", title: "Dimension (D): click two points, then where the line goes" },
];

/** The tools for the sheets, at the bottom of them. */
export function SheetToolbar({ tools }: { tools: ReturnType<typeof useSheetTools> }) {
  return (
    <>
      {tools.hint && (
        <div className="chip floating sketch-hint dp-tool-hint" role="status">
          {tools.hint}
        </div>
      )}
      <div className="toolbar" role="toolbar" aria-label="Sheet tools">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" className={`icon-btn${tools.tool === t.id ? " on" : ""}`} aria-pressed={tools.tool === t.id} title={t.title} aria-label={t.label} onClick={() => tools.choose(t.id)}>
            <Icon name={t.icon} size="lg" />
          </button>
        ))}
      </div>
    </>
  );
}
