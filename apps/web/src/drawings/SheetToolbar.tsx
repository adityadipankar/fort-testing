import { FILL_COLORS } from "@signal/core";
import { FILLS } from "@signal/report";
import { useSketchView } from "../survey/viewPrefs";
import { Icon } from "../ui/Icon";
import { ToolButton, Toolbar, ToolSep } from "../ui/Toolbar";
import type { useSheetFills } from "./useSheetFills";
import { type SheetTool, type useSheetTools } from "./useSheetTools";

// The tools that trace a picture are in the toolbar above it, once Trace is pressed (Aditya, 2026-12-25).
const TOOLS: { id: SheetTool; icon: "select" | "ruler" | "text" | "fill"; label: string; title: string }[] = [
  { id: "select", icon: "select", label: "Select", title: "Select (V)" },
  { id: "dim", icon: "ruler", label: "Dimension", title: "Dimension (D): click two points, then where the line goes" },
  { id: "note", icon: "text", label: "Note", title: "Note (T): click where it goes, then type" },
  { id: "fill", icon: "fill", label: "Fill", title: "Fill (F): click inside a closed area to give it a color" },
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

/** The colors to fill with, above the tools while Fill is in hand (Aditya, 2026-12-26). */
function FillColors({ fills: { color, setColor, hint } }: { fills: ReturnType<typeof useSheetFills> }) {
  return (
    <Toolbar label="Fill color" hint={hint} className="fill-colors">
      {FILL_COLORS.map((c) => {
        const name = c[0]!.toUpperCase() + c.slice(1);
        return (
          <ToolButton key={c} on={color === c} title={name} aria-label={name} onClick={() => setColor(c)}>
            {/* The color as it prints, the same in either theme. */}
            <svg className="fill-swatch" aria-hidden>
              <rect width="100%" height="100%" fill={FILLS[c]} />
            </svg>
          </ToolButton>
        );
      })}
      <ToolSep />
      <ToolButton icon="noFill" text="No fill" on={color === null} title="Click a filled area to remove its color" onClick={() => setColor(null)} />
    </Toolbar>
  );
}

/** The tools for the sheets, at the bottom of them. */
export function SheetToolbar({ tools, fills, measurable, notable, fillable, hint = tools.hint, undo, redo }: { tools: ReturnType<typeof useSheetTools>; fills: ReturnType<typeof useSheetFills>; /** Whether any sheet can take a dimension. */ measurable: boolean; /** Whether the server keeps notes. */ notable: boolean; /** Whether there is a floor plan to fill areas of, and the server keeps colors. */ fillable: boolean; /** What to do next with the tool in hand. */ hint?: string; undo?: () => void; redo?: () => void }) {
  return (
    <>
      {hint && (
        <div className="chip floating sketch-hint dp-tool-hint" role="status">
          {hint}
        </div>
      )}
      {tools.tool === "fill" && <FillColors fills={fills} />}
      <Toolbar label="Sheet tools">
        {TOOLS.filter((t) => (t.id === "dim" ? measurable : t.id === "note" ? notable : t.id === "fill" ? fillable : true)).map((t) => (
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
