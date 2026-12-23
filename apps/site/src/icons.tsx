import {
  AppleLogoIcon,
  GooglePlayLogoIcon,
  PauseIcon,
  PlayIcon,
  CaretDownIcon,
  GlobeIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  EyeIcon,
  PlugIcon,
  ArrowsHorizontalIcon,
  ArrowsVerticalIcon,
  EarIcon,
  AngleIcon,
  SpeakerHighIcon,
  LightningIcon,
  RulerIcon,
  PercentIcon,
  MonitorIcon,
  ArrowsOutLineVerticalIcon,
  XIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react/dist/ssr";
/** Interface marks and platform logos only. Products go by name, with no icon of their own (Aditya, 2026-12-23). */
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
export const Close = () => <XIcon size={20} aria-hidden="true" />;
export const Lock = () => <LockSimpleIcon size={24} aria-hidden="true" />;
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
