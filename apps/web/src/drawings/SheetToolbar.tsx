import { useSketchView } from "../survey/viewPrefs";
import { Icon } from "../ui/Icon";
import type { SheetTool, useSheetTools } from "./useSheetTools";

const TOOLS: { id: SheetTool; icon: "select" | "ruler" | "text"; label: string; title: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V)" },
  { id: "dim", icon: "ruler", label: "Dimension", title: "Dimension (D): click two points, then where the line goes" },
  { id: "note", icon: "text", label: "Note", title: "Note (T): click where it goes, then type" },
];

/** Dots on the sheets to line things up by. On the screen only, never in the PDF. */
export function DotGridSwitch() {
  const [{ showGrid }, set] = useSketchView();
  return (
    <button type="button" className={`icon-btn${showGrid ? " on" : ""}`} aria-pressed={showGrid} title={showGrid ? "Hide dot grid" : "Show dot grid"} aria-label="Dot grid" onClick={() => set({ showGrid: !showGrid })}>
      <Icon name="gridDots" size="lg" />
    </button>
  );
}

/** The tools for the sheets, at the bottom of them. */
export function SheetToolbar({ tools, measurable, notable, undo, redo }: { tools: ReturnType<typeof useSheetTools>; /** Whether any sheet can take a dimension. */ measurable: boolean; /** Whether the server keeps notes. */ notable: boolean; undo?: () => void; redo?: () => void }) {
  return (
    <>
      {tools.hint && (
        <div className="chip floating sketch-hint dp-tool-hint" role="status">
          {tools.hint}
        </div>
      )}
      <div className="toolbar" role="toolbar" aria-label="Sheet tools">
        {TOOLS.filter((t) => (t.id === "dim" ? measurable : t.id === "note" ? notable : true)).map((t) => (
          <button key={t.id} type="button" className={`icon-btn${tools.tool === t.id ? " on" : ""}`} aria-pressed={tools.tool === t.id} title={t.title} aria-label={t.label} onClick={() => tools.choose(t.id)}>
            <Icon name={t.icon} size="lg" />
          </button>
        ))}
        <span className="sep" />
        <DotGridSwitch />
        <span className="sep" />
        <button type="button" className="icon-btn" title="Undo (⌘Z)" aria-label="Undo" disabled={!undo} onClick={undo}>
          <Icon name="undo" size="lg" />
        </button>
        <button type="button" className="icon-btn" title="Redo (⌘⇧Z)" aria-label="Redo" disabled={!redo} onClick={redo}>
          <Icon name="redo" size="lg" />
        </button>
      </div>
    </>
  );
}
