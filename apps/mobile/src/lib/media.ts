import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import type { MediaRef } from "@signal/core";
import { newId } from "./StoreContext";

/**
 * Keep captured media in the app's document directory so it survives cache
 * clean-up while the device is offline. (On the web preview the picker's
 * blob URI is kept as is.)
 */
async function persist(uri: string, roomId: string, ext: string): Promise<string> {
  if (Platform.OS === "web") return uri;
  const dir = new Directory(Paths.document, "media", roomId);
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${newId("m")}.${ext}`);
  await new File(uri).copy(target);
  return target.uri;
}

function extOf(uri: string, fallback: string): string {
  const m = /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(uri);
  return m ? m[1]!.toLowerCase() : fallback;
}

export async function pickMedia(
  kind: "photo" | "video",
  source: "camera" | "library",
  roomId: string,
): Promise<MediaRef[] | { error: string }> {
  const mediaTypes: ImagePicker.MediaType[] = [kind === "photo" ? "images" : "videos"];
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { error: "Camera access is needed to take site photos and videos." };
  }
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes, quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes, quality: 0.7, allowsMultipleSelection: kind === "photo" });
  if (result.canceled) return [];
  const out: MediaRef[] = [];
  for (const asset of result.assets) {
    const uri = await persist(asset.uri, roomId, extOf(asset.uri, kind === "photo" ? "jpg" : "mp4"));
    out.push({
      id: newId("med"),
      kind,
      uri,
      name: asset.fileName ?? (kind === "photo" ? "Site photo" : "Site video"),
      durationS: asset.duration ? asset.duration / 1000 : undefined,
      uploaded: false,
    });
  }
  return out;
}

export async function keepRecording(uri: string, roomId: string, index: number, durationS: number): Promise<MediaRef> {
  return {
    id: newId("med"),
    kind: "audio",
    uri: await persist(uri, roomId, extOf(uri, "m4a")),
    name: `Voice note ${String(index).padStart(2, "0")}`,
    durationS,
    uploaded: false,
  };
}

export function formatDuration(s?: number): string {
  if (!s) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}
