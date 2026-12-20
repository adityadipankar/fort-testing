import {
  AppleLogoIcon,
  BatteryFullIcon,
  CellSignalFullIcon,
  WifiHighIcon,
  GooglePlayLogoIcon,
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
} as const;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const C = ICONS[name];
  return <C size={size} aria-hidden="true" />;
}

export const Arrow = () => <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />;
export const ArrowUpRight = () => <ArrowUpRightIcon size={32} weight="bold" aria-hidden="true" />;
export const Apple = () => <AppleLogoIcon size={16} weight="fill" aria-hidden="true" />;
export const GooglePlay = () => <GooglePlayLogoIcon size={16} weight="fill" aria-hidden="true" />;
/** The iPhone status bar's icons, for the device mockup. */
export const StatusIcons = () => (
  <>
    <CellSignalFullIcon size={12} weight="fill" aria-hidden="true" />
    <WifiHighIcon size={12} weight="bold" aria-hidden="true" />
    <BatteryFullIcon size={16} weight="fill" aria-hidden="true" />
  </>
);
export const Tick = () => <CheckIcon size={16} weight="bold" aria-hidden="true" />;
