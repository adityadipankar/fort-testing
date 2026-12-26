import { useSketchView } from "../survey/viewPrefs";
import { Icon } from "../ui/Icon";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import { type SheetTool, type useSheetTools } from "./useSheetTools";

// The tools that trace a picture are in the toolbar above it, once Trace is pressed (Aditya, 2026-12-25).
const TOOLS: { id: SheetTool; icon: "select" | "ruler" | "text"; label: string; title: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V)" },
  { id: "dim", icon: "ruler", label: "Dimension", title: "Dimension (D): click two points, then where the line goes" },
  { id: "note", icon: "text", label: "Note", title: "Note (T): click where it goes, then type" },
];

/** Dots on the sheets to line things up by. On the screen only, never in the PDF. */
export function DotGridSwitch() {
  const [{ showGrid }, set] = useSketchView();
  return (
    <ToolButton on={showGrid} title={showGrid ? "Hide dot grid" : "Show dot grid"} aria-label="Dot grid" onClick={() => set({ showGrid: !showGrid })}>
      <Icon name="gridDots" size="lg" />
    </ToolButton>
  );
}

/** The tools for the sheets, at the bottom of them. */
export function SheetToolbar({ tools, measurable, notable, hint = tools.hint, undo, redo }: { tools: ReturnType<typeof useSheetTools>; /** Whether any sheet can take a dimension. */ measurable: boolean; /** Whether the server keeps notes. */ notable: boolean; /** What to do next with the tool in hand. */ hint?: string; undo?: () => void; redo?: () => void }) {
  return (
    <>
      {hint && (
        <div className="chip floating sketch-hint dp-tool-hint" role="status">
          {hint}
        </div>
      )}
      <Toolbar label="Sheet tools">
        {TOOLS.filter((t) => (t.id === "dim" ? measurable : t.id === "note" ? notable : true)).map((t) => (
          <ToolButton key={t.id} on={tools.tool === t.id} title={t.title} aria-label={t.label} onClick={() => tools.choose(t.id)}>
            <Icon name={t.icon} size="lg" />
          </ToolButton>
        ))}
        <ToolSep />
        <DotGridSwitch />
        <ToolSep />
        <ToolButton title="Undo (⌘Z)" aria-label="Undo" disabled={!undo} onClick={undo}>
          <Icon name="undo" size="lg" />
        </ToolButton>
        <ToolButton title="Redo (⌘⇧Z)" aria-label="Redo" disabled={!redo} onClick={redo}>
          <Icon name="redo" size="lg" />
        </ToolButton>
      </Toolbar>
    </>
  );
}
