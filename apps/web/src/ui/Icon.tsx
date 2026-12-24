import { forwardRef, type ComponentProps, type ReactElement } from "react";
import {
  Books,
  DotsThree,
  Prohibit,
  UploadSimple,
  TextB,
  TextItalic,
  TextUnderline,
  TextStrikethrough,
  ListNumbers,
  Quotes,
  Minus,
  TextAlignLeft,
  TextAlignCenter,
  TextAlignRight,
  TextAlignJustify,
  DotsSixVertical,
  FileText,
  Receipt,
  BookOpen,
  Question,
  Keyboard,
  ChatTeardropText,
  Lifebuoy,
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowsHorizontal,
  ArrowsVertical,
  SelectionAll,
  SelectionSlash,
  ArrowDown,
  ArrowUp,
  ChartBar,
  Stack,
  ArrowLeft,
  ArrowRight,
  ArrowsInLineVertical,
  ArrowsMerge,
  ArrowsOutLineVertical,
  ArrowUUpLeft,
  ArrowUUpRight,
  ArrowClockwise,
  Broadcast,
  FileImage,
  Ruler,
  Blueprint,
  Circle,
  Clock,
  CloudSlash,
  CloudWarning,
  Coins,
  Copy,
  Door,
  FilePdf,
  Info,
  LineSegment,
  LockSimple,
  UsersThree,
  ShareNetwork,
  LockSimpleOpen,
  PaperPlaneTilt,
  Polygon,
  Rectangle,
  TextT,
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
  Scribble,
  SelectionPlus,
  Star,
  Table,
  Trash,
  TreeStructure,
  Warning,
  WarningCircle,
  X,
  PenNib,
  FlipHorizontal,
  FlipVertical,
  type Icon as PhosphorIcon,
  IconBase,
  type IconWeight,
  MagicWand,
  Bell,
  Signpost,
  GearSix,
  SlidersHorizontal,
  Monitor,
  DeviceMobile,
  At,
  UserPlus,
  ArrowsClockwise,
} from "@phosphor-icons/react";
import { size } from "@signal/tokens";

/**
 * Interface icons come from Phosphor (regular weight). Technical objects (the
 * symbols for what is mounted on a wall, ceiling or floor) are the design's own
 * and live in TechIcon.
 */

/**
 * A window, drawn on Phosphor's 256 grid to sit beside its Door: a framed
 * four-pane casement on the same sill line, at the same stroke weights.
 */
const windowShape = (w: number) => (
  <g fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
    <rect x={56} y={32} width={144} height={176} rx={8} />
    <path d="M128 32v176M56 120h144M24 224h208" />
  </g>
);
const WindowGlyph = forwardRef<SVGSVGElement, ComponentProps<PhosphorIcon>>((props, ref) => (
  <IconBase
    ref={ref}
    {...props}
    weights={new Map<IconWeight, ReactElement>([
      ["thin", windowShape(8)],
      ["light", windowShape(12)],
      ["regular", windowShape(16)],
      ["bold", windowShape(24)],
      ["fill", windowShape(16)],
      ["duotone", windowShape(16)],
    ])}
  />
)) as PhosphorIcon;
WindowGlyph.displayName = "Window";

const ICONS = {
  /** A flowmap: a source branching out to devices. */
  flow: TreeStructure,
  bom: Table,
  /** Currency and tax. */
  coins: Coins,
  pencil: PencilSimple,
  /** A sketch: a freehand line. */
  sketch: Scribble,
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
  error: WarningCircle,
  eye: Eye,
  list: ListBullets,
  areaPlus: SelectionPlus,
  flowArrow: FlowArrow,
  plugs: PlugsConnected,
  device: Circuitry,
  arrowDown: ArrowDown,
  arrowUp: ArrowUp,
  chart: ChartBar,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  split: Columns,
  join: ArrowsMerge,
  rect: Rectangle,
  polygon: Polygon,
  /** The pen (polygon) drawing tool, like its cursor. */
  pen: PenNib,
  flipH: FlipHorizontal,
  flipV: FlipVertical,
  line: LineSegment,
  circle: Circle,
  door: Door,
  window: WindowGlyph,
  text: TextT,
  info: Info,
  lock: LockSimple,
  unlock: LockSimpleOpen,
  copy: Copy,
  /** A room template: a saved room setup, stacked ready to reuse. */
  template: Stack,
  rotate: ArrowClockwise,
  /** Pull in what changed elsewhere (New updates · Sync). */
  sync: ArrowsClockwise,
  pdf: FilePdf,
  send: PaperPlaneTilt,
  star: Star,
  clock: Clock,
  users: UsersThree,
  share: ShareNetwork,
  cloudOff: CloudSlash,
  cloudError: CloudWarning,
  /** Import a floor plan (PDF or image) under the sketch. */
  plan: FileImage,
  ruler: Ruler,
  /** Speaker and camera coverage. */
  coverage: Broadcast,
  /** Line up and space out several selected things; group them. */
  alignLeft: AlignLeft,
  alignHCenter: AlignCenterHorizontal,
  alignRight: AlignRight,
  alignTop: AlignTop,
  alignVCenter: AlignCenterVertical,
  alignBottom: AlignBottom,
  spaceH: ArrowsHorizontal,
  spaceV: ArrowsVertical,
  group: SelectionAll,
  /** The help menu (bottom right of the editor) and its items. */
  help: Question,
  flag: Signpost,
  keyboard: Keyboard,
  feedback: ChatTeardropText,
  support: Lifebuoy,
  ungroup: SelectionSlash,
  /** Tidy cables: let every cable route itself again. */
  tidy: MagicWand,
  // Rich text (proposal text pages).
  bold: TextB,
  italic: TextItalic,
  underline: TextUnderline,
  strike: TextStrikethrough,
  listNumbers: ListNumbers,
  quote: Quotes,
  divider: Minus,
  textLeft: TextAlignLeft,
  textCenter: TextAlignCenter,
  textRight: TextAlignRight,
  textJustify: TextAlignJustify,
  /** A drag handle. */
  grip: DotsSixVertical,
  /** A proposal: a document of pages. */
  proposal: FileText,
  /** A drawing package: numbered sheets to build from. */
  drawings: Blueprint,
  invoice: Receipt,
  /** Booklet printing. */
  booklet: BookOpen,
  /** Notifications inbox. */
  bell: Bell,
  settings: GearSix,
  /** An item's price and other values for this job. */
  sliders: SlidersHorizontal,
  monitor: Monitor,
  phone: DeviceMobile,
  /** An @mention. */
  at: At,
  userPlus: UserPlus,
  /** The team library: devices, racks and cables the team keeps for reuse. */
  library: Books,
  upload: UploadSimple,
  /** More actions on a row. */
  more: DotsThree,
  /** A product the manufacturer no longer makes. */
  discontinued: Prohibit,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof ICONS;
/** Icon sizes from the design tokens: 3xs 10, 2xs 11, xs 12, sm 16, md 20, lg 24. */
export type IconSize = "3xs" | "2xs" | "xs" | "sm" | "md" | "lg";
export const iconPx = (s: IconSize) => size[`icon-${s}`];

export function Icon({ name, size: s = "sm", weight = "regular" }: { name: IconName; size?: IconSize; weight?: "regular" | "bold" | "fill" }) {
  const Glyph = ICONS[name];
  return <Glyph size={iconPx(s)} weight={weight} color="currentColor" aria-hidden style={{ flex: "none", display: "block" }} />;
}
