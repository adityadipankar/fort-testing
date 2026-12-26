import { forwardRef, type ComponentProps, type ReactElement } from "react";
import {
  Books,
  Broom,
  DotsThree,
  PaintBucket,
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
  DotsNine,
  Magnet,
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
  Crop,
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
  SquaresFour,
  Columns,
  Check,
  ClockCounterClockwise,
  CornersOut,
  Cursor,
  DownloadSimple,
  Eye,
  EyeSlash,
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
  Wall,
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
  Desk,
  DeviceTablet,
  Lectern,
  Microphone,
  Network,
  Plug,
  ProjectorScreen,
  SpeakerHigh,
  Television,
  VideoCamera,
  Webcam,
  WifiHigh,
} from "@phosphor-icons/react";
import { size } from "@signal/tokens";

/**
 * Interface icons come from Phosphor (regular weight). Technical objects (the
 * symbols for what is mounted on a wall, ceiling or floor) are the design's own
 * and live in TechIcon.
 */

/** A glyph Phosphor doesn't have, drawn on its 256 grid at each of its line weights. */
function drawn(name: string, d: ReactElement): PhosphorIcon {
  const at = (w: number) => (
    <g fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
      {d}
    </g>
  );
  const weights = new Map<IconWeight, ReactElement>([
    ["thin", at(8)],
    ["light", at(12)],
    ["regular", at(16)],
    ["bold", at(24)],
    ["fill", at(16)],
    ["duotone", at(16)],
  ]);
  const Glyph = forwardRef<SVGSVGElement, ComponentProps<PhosphorIcon>>((props, ref) => <IconBase ref={ref} {...props} weights={weights} />) as PhosphorIcon;
  Glyph.displayName = name;
  return Glyph;
}
/** A framed four-pane casement on the same sill line as Phosphor's Door. */
const WindowGlyph = drawn("Window", <><rect x={56} y={32} width={144} height={176} rx={8} /><path d="M128 32v176M56 120h144M24 224h208" /></>);
/** A wall that stops and goes on. */
const WallGapGlyph = drawn("WallGap", <path d="M24 96h56v64H24M232 96h-56v64h56M112 128h32" />);
const ProjectorGlyph = drawn("Projector", <><rect x={24} y={72} width={208} height={104} rx={8} /><circle cx={168} cy={124} r={28} /><path d="M56 104h48M56 144h32M64 176v24M192 176v24" /></>);
const OutletBoxGlyph = drawn("OutletBox", <><rect x={40} y={40} width={176} height={176} rx={8} /><rect x={80} y={80} width={96} height={96} rx={8} /><path d="M112 112v32M144 112v32" /></>);
/** Phosphor's filled warning circle with the exclamation mark of its bold weight, which it has no icon for (Aditya, 2026-12-26). */
const AlertMarkGlyph = drawn("AlertMark", <path fill="currentColor" stroke="none" fillRule="evenodd" d="M128,20A108,108,0,1,0,236,128,108.12,108.12,0,0,0,128,20ZM116,132V80a12,12,0,0,1,24,0v52a12,12,0,0,1-24,0Zm28,40a16,16,0,1,1-16-16A16,16,0,0,1,144,172Z" />);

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
  /** A small mark on a tool that still needs something. */
  alertMark: AlertMarkGlyph,
  eye: Eye,
  /** Hidden. */
  eyeOff: EyeSlash,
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
  rooms: SquaresFour,
  /** The pen (polygon) drawing tool, like its cursor. */
  pen: PenNib,
  /** The wall drawing tool. */
  wall: Wall,
  /** Fill a closed area with a color. */
  fill: PaintBucket,
  noFill: Prohibit,
  flipH: FlipHorizontal,
  flipV: FlipVertical,
  line: LineSegment,
  circle: Circle,
  door: Door,
  window: WindowGlyph,
  wallGap: WallGapGlyph,
  text: TextT,
  info: Info,
  broom: Broom,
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
  crop: Crop,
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
  gridDots: DotsNine,
  magnet: Magnet,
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
  display: Television,
  projectorScreen: ProjectorScreen,
  projector: ProjectorGlyph,
  videoCamera: VideoCamera,
  webcam: Webcam,
  microphone: Microphone,
  speaker: SpeakerHigh,
  tablet: DeviceTablet,
  wifi: WifiHigh,
  power: Plug,
  outletBox: OutletBoxGlyph,
  lectern: Lectern,
  desk: Desk,
  network: Network,
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof ICONS;
/** Icon sizes from the design tokens: 3xs 10, 2xs 11, xs 12, sm 16, md 20, lg 24. */
export type IconSize = "3xs" | "2xs" | "xs" | "sm" | "md" | "lg";
export const iconPx = (s: IconSize) => size[`icon-${s}`];

export function Icon({ name, size: s = "sm", weight = "regular" }: { name: IconName; size?: IconSize; weight?: "regular" | "bold" | "fill" }) {
  const Glyph = ICONS[name];
  return <Glyph size={iconPx(s)} weight={weight} color="currentColor" aria-hidden style={{ flex: "none", display: "block" }} />;
}
