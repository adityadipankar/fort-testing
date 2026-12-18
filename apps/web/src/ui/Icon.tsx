import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowsInLineVertical,
  ArrowsMerge,
  ArrowsOutLineVertical,
  ArrowUUpLeft,
  ArrowUUpRight,
  BoundingBox,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  ChatCircle,
  Circuitry,
  Columns,
  Check,
  ClockCounterClockwise,
  CornersOut,
  Cursor,
  DownloadSimple,
  Eye,
  FlowArrow,
  Folder,
  Graph,
  Hand,
  HardDrives,
  LinkSimple,
  ListBullets,
  MagnifyingGlass,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  PencilSimple,
  PlugsConnected,
  Plus,
  SelectionPlus,
  Table,
  Trash,
  Warning,
  X,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { size } from "@signal/tokens";

/**
 * Interface icons come from Phosphor (regular weight). Technical objects (the
 * symbols for what is mounted on a wall, ceiling or floor) are the design's own
 * and live in TechIcon.
 */
const ICONS = {
  flow: Graph,
  bom: Table,
  pencil: PencilSimple,
  search: MagnifyingGlass,
  plus: Plus,
  close: X,
  undo: ArrowUUpLeft,
  redo: ArrowUUpRight,
  zoomIn: MagnifyingGlassPlus,
  zoomOut: MagnifyingGlassMinus,
  fit: CornersOut,
  rack: HardDrives,
  expand: ArrowsOutLineVertical,
  collapse: ArrowsInLineVertical,
  area: BoundingBox,
  chevron: CaretDown,
  caretUp: CaretUp,
  right: CaretRight,
  back: CaretLeft,
  comment: ChatCircle,
  download: DownloadSimple,
  check: Check,
  select: Cursor,
  hand: Hand,
  folder: Folder,
  history: ClockCounterClockwise,
  trash: Trash,
  link: LinkSimple,
  alert: Warning,
  eye: Eye,
  list: ListBullets,
  areaPlus: SelectionPlus,
  flowArrow: FlowArrow,
  plugs: PlugsConnected,
  device: Circuitry,
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  split: Columns,
  join: ArrowsMerge,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof ICONS;
/** Icon sizes from the design tokens: 3xs 10, 2xs 11, xs 12, sm 16, md 20, lg 24. */
export type IconSize = "3xs" | "2xs" | "xs" | "sm" | "md" | "lg";
export const iconPx = (s: IconSize) => size[`icon-${s}`];

export function Icon({ name, size: s = "sm", weight = "regular" }: { name: IconName; size?: IconSize; weight?: "regular" | "bold" | "fill" }) {
  const Glyph = ICONS[name];
  return <Glyph size={iconPx(s)} weight={weight} color="currentColor" aria-hidden style={{ flex: "none", display: "block" }} />;
}
