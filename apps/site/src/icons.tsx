import {
  AppleLogoIcon,
  GooglePlayLogoIcon,
  PauseIcon,
  PlayIcon,
  CaretDownIcon,
  GlobeIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CameraIcon,
  ChatCircleIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  CursorIcon,
  DeviceMobileIcon,
  ExportIcon,
  EyeIcon,
  FilePdfIcon,
  FlowArrowIcon,
  HardDrivesIcon,
  ListBulletsIcon,
  ListChecksIcon,
  LockKeyIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  PencilSimpleLineIcon,
  PlugIcon,
  ShareNetworkIcon,
  StackIcon,
  TagIcon,
  UsersIcon,
  WifiSlashIcon,
  ArrowsHorizontalIcon,
  ArrowsVerticalIcon,
  ArrowLineUpIcon,
  EarIcon,
  AngleIcon,
  SpeakerHighIcon,
  LightningIcon,
  RulerIcon,
  PercentIcon,
  MonitorIcon,
  ArrowsOutLineVerticalIcon,
  XIcon,
  ReceiptIcon,
  CurrencyDollarIcon,
  ScanIcon,
  CodeIcon,
  CopyIcon,
  ImageIcon,
  TextAaIcon,
  BellIcon,
  IdentificationCardIcon,
  SignatureIcon,
  TableIcon,
  UploadSimpleIcon,
  DesktopIcon,
  PathIcon,
  WebhooksLogoIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { IconName } from "./content";

const ICONS = {
  phone: DeviceMobileIcon,
  wifiSlash: WifiSlashIcon,
  pencil: PencilSimpleLineIcon,
  camera: CameraIcon,
  filePdf: FilePdfIcon,
  flow: FlowArrowIcon,
  plug: PlugIcon,
  rack: HardDrivesIcon,
  tag: TagIcon,
  list: ListBulletsIcon,
  checks: ListChecksIcon,
  export: ExportIcon,
  users: UsersIcon,
  chat: ChatCircleIcon,
  share: ShareNetworkIcon,
  stack: StackIcon,
  clock: ClockCounterClockwiseIcon,
  search: MagnifyingGlassIcon,
  moon: MoonIcon,
  lock: LockKeyIcon,
  eye: EyeIcon,
  cursor: CursorIcon,
  close: XIcon,
  receipt: ReceiptIcon,
  currency: CurrencyDollarIcon,
  scan: ScanIcon,
  code: CodeIcon,
  copy: CopyIcon,
  image: ImageIcon,
  type: TextAaIcon,
  bell: BellIcon,
  seat: IdentificationCardIcon,
  signature: SignatureIcon,
  table: TableIcon,
  upload: UploadSimpleIcon,
  desktop: DesktopIcon,
  ruler: RulerIcon,
  route: PathIcon,
  webhook: WebhooksLogoIcon,
} as const;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const C = ICONS[name];
  return <C size={size} aria-hidden="true" />;
}

export const Arrow = () => <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />;
export const ArrowUpRight = () => <ArrowUpRightIcon size={16} weight="bold" aria-hidden="true" />;
export const Apple = () => <AppleLogoIcon size={16} weight="fill" aria-hidden="true" />;
export const GooglePlay = () => <GooglePlayLogoIcon size={16} weight="fill" aria-hidden="true" />;
export const Globe = () => <GlobeIcon size={16} weight="bold" aria-hidden="true" />;

/** Where a product runs, as the icons shown beside it: Apple for iPhone and Mac, the Play logo for Android, a globe for the web. */
export type Platform = "iphone" | "android" | "web" | "mac";
export function PlatformIcons({ platforms }: { platforms: readonly Platform[] }) {
  return (
    <span className="platforms" aria-hidden="true">
      {platforms.map((p) => (p === "android" ? <GooglePlay key={p} /> : p === "web" ? <Globe key={p} /> : <Apple key={p} />))}
    </span>
  );
}
export const Caret = () => <CaretDownIcon size={14} weight="bold" aria-hidden="true" className="nav-caret" />;
export const PauseMark = () => <PauseIcon size={16} aria-hidden="true" className="mark-pause" />;
export const PlayMark = () => <PlayIcon size={16} aria-hidden="true" className="mark-play" />;
export const Tick = () => <CheckIcon size={16} weight="bold" aria-hidden="true" />;

/** Icons for calculator inputs, by what the input measures. */
const FIELD_ICONS = {
  length: ArrowsHorizontalIcon,
  width: ArrowsVerticalIcon,
  height: ArrowsOutLineVerticalIcon,
  ear: EarIcon,
  angle: AngleIcon,
  sensitivity: SpeakerHighIcon,
  power: LightningIcon,
  load: PlugIcon,
  run: RulerIcon,
  percent: PercentIcon,
  distance: EyeIcon,
  screen: MonitorIcon,
} as const;
export type FieldIconName = keyof typeof FIELD_ICONS;
export function FieldIcon({ name }: { name: FieldIconName }) {
  const C = FIELD_ICONS[name];
  return (
    <span className="fld-icon" aria-hidden="true">
      <C size={16} weight="bold" />
    </span>
  );
}
