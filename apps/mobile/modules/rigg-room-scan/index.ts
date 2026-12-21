import { requireOptionalNativeModule } from "expo";

/**
 * Room scanning with Apple RoomPlan (ios/RiggRoomScanModule.swift).
 * Only iPhones and iPads with LiDAR can scan; elsewhere (Android, web, older
 * app builds without the native module) `canScanRoom()` is false.
 */
type Native = {
  isSupported(): boolean;
  /** Resolves the scanned room as JSON (see RoomScan in @signal/core), or null when cancelled. */
  scan(options: { tint?: string }): Promise<unknown>;
};

const native = requireOptionalNativeModule<Native>("RiggRoomScan");

export function canScanRoom(): boolean {
  try {
    return native?.isSupported() ?? false;
  } catch {
    return false;
  }
}

export async function scanRoom(options: { tint?: string } = {}): Promise<unknown> {
  if (!native) throw new Error("Room scanning isn't available on this device.");
  return native.scan(options);
}
