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
  { id: "dim", icon: "ruler", label: "Dimension", title: "Dimension (D)" },
  { id: "note", icon: "text", label: "Note", title: "Note (T)" },
  { id: "fill", icon: "fill", label: "Fill", title: "Fill (F)" },
];

/** Dots on the sheets to line things up by. On the screen only, never in the PDF. */
export function DotGridSwitch() {
  const [{ showGrid }, set] = useSketchView();
  return (
    <ToolButton on={showGrid} title="Dot grid" aria-label="Dot grid" onClick={() => set({ showGrid: !showGrid })}>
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
      <ToolButton icon="noFill" text="No fill" on={color === null} title="No fill" onClick={() => setColor(null)} />
    </Toolbar>
  );
}

/** Read the sheets or comment on them: all there is for those who can't change them. */
export function ReadToolbar({ commenting, onComment }: { commenting: boolean; onComment: (on: boolean) => void }) {
  return (
    <>
      {commenting && <CommentHint />}
      <Toolbar label="Sheet tools">
        <ToolButton on={!commenting} title="Select (V)" aria-label="Select" onClick={() => onComment(false)}>
          <Icon name="select" size="lg" />
        </ToolButton>
        <CommentButton on={commenting} onClick={() => onComment(!commenting)} />
      </Toolbar>
    </>
  );
}
const CommentButton = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
  <ToolButton on={on} title="Comment (C)" aria-label="Comment" onClick={onClick}>
    <Icon name="comment" size="lg" />
  </ToolButton>
);
const CommentHint = () => (
  <div className="chip floating sketch-hint dp-tool-hint" role="status">
    Click a sheet to leave a comment
  </div>
);

/** The tools for the sheets, at the bottom of them. */
export function SheetToolbar({ commenting, onComment, tools, fills, measurable, notable, fillable, hint = tools.hint, undo, redo }: { /** The Comment tool is in hand. */ commenting: boolean; onComment: (on: boolean) => void; tools: ReturnType<typeof useSheetTools>; fills: ReturnType<typeof useSheetFills>; /** Whether any sheet can take a dimension. */ measurable: boolean; /** Whether the server keeps notes. */ notable: boolean; /** Whether there is a floor plan to fill areas of, and the server keeps colors. */ fillable: boolean; /** What to do next with the tool in hand. */ hint?: string; undo?: () => void; redo?: () => void }) {
  return (
    <>
      {commenting ? <CommentHint /> : hint && (
        <div className="chip floating sketch-hint dp-tool-hint" role="status">
          {hint}
        </div>
      )}
      {tools.tool === "fill" && <FillColors fills={fills} />}
      <Toolbar label="Sheet tools">
        {TOOLS.filter((t) => (t.id === "dim" ? measurable : t.id === "note" ? notable : t.id === "fill" ? fillable : true)).map((t) => (
          <ToolButton key={t.id} on={!commenting && tools.tool === t.id} title={t.title} aria-label={t.label} onClick={() => (onComment(false), tools.choose(t.id))}>
            <Icon name={t.icon} size="lg" />
          </ToolButton>
        ))}
        <CommentButton on={commenting} onClick={() => onComment(!commenting)} />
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
