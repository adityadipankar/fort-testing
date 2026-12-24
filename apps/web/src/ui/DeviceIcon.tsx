import type { DeviceIconKind } from "@signal/core";
import { Icon, type IconName, type IconSize } from "./Icon";

const NAMES: Record<DeviceIconKind, IconName> = {
  display: "display",
  screen: "projectorScreen",
  projector: "projector",
  camera: "videoCamera",
  videobar: "webcam",
  microphone: "microphone",
  speaker: "speaker",
  touchpanel: "tablet",
  wifi: "wifi",
  power: "power",
  plate: "plugs",
  box: "outletBox",
  lectern: "lectern",
  furniture: "desk",
  network: "network",
  rack: "rack",
  device: "device",
};

/** What kind of device it is, at a glance: a display, a camera, a speaker. */
export function DeviceIcon({ kind, size = "sm" }: { kind: DeviceIconKind; size?: IconSize }) {
  return <Icon name={NAMES[kind]} size={size} />;
}
