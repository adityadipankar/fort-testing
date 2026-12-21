import { Directory, File, Paths } from "expo-file-system";
import { FileSystemUploadType, uploadAsync } from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { isSurveyMediaType, type MediaRef } from "@signal/core";
import { useEffect, useState } from "react";
import { newId, useStoreApi } from "./StoreContext";
import type { MediaFiles } from "./store";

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

/**
 * Where a kept media file is now. iOS gives the app a new container folder
 * when it is updated or reinstalled from a backup, so a saved absolute
 * file:// path goes stale; files kept under Documents/media are found again
 * under today's document folder.
 */
export function localMediaUri(uri: string): string {
  if (Platform.OS === "web" || !uri.startsWith("file:")) return uri;
  const m = /\/Documents\/(media\/.+)$/.exec(uri);
  if (!m) return uri;
  const base = Paths.document.uri.endsWith("/") ? Paths.document.uri : `${Paths.document.uri}/`;
  return `${base}${m[1]}`;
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
      // Else worked out from the file extension when it uploads.
      ...(asset.mimeType && isSurveyMediaType(kind, asset.mimeType) ? { contentType: asset.mimeType } : {}),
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

/**
 * Survey media on this phone, for the store's sync: a file is here if the app
 * kept it (media taken on another phone, or before the app was reinstalled,
 * isn't), and uploads go straight to storage with the server's signed form.
 */
export const mediaFiles: MediaFiles = {
  has(uri) {
    if (/^(blob|data):/.test(uri)) return Platform.OS === "web";
    if (!uri.startsWith("file:")) return false;
    try {
      return new File(localMediaUri(uri)).exists;
    } catch {
      return false;
    }
  },
  async upload(form, file) {
    if (Platform.OS !== "web") {
      // Expo's fetch rejects React Native's { uri, name, type } form parts, so the
      // phone streams the file from disk with the native multipart uploader
      // (signed fields first, file last, as storage expects).
      const res = await uploadAsync(form.url, localMediaUri(file.uri), {
        httpMethod: "POST",
        uploadType: FileSystemUploadType.MULTIPART,
        fieldName: "file",
        mimeType: file.contentType,
        parameters: form.fields,
      });
      if (res.status < 200 || res.status >= 300) throw new Error(`Upload failed (${res.status})`);
      return;
    }
    const data = new FormData();
    for (const [k, v] of Object.entries(form.fields)) data.append(k, v);
    // The file goes last: storage ignores fields after it.
    data.append("file", await (await fetch(file.uri)).blob(), file.name);
    const res = await fetch(form.url, { method: "POST", body: data });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  },
};

/**
 * Where to show or play a media file from: the phone's own copy if it has one,
 * else (taken on another phone) a short-lived link to the uploaded file; null
 * while that link is fetched or if there's none.
 */
export function useMediaSource(roomId: string, m: MediaRef): string | null {
  const store = useStoreApi();
  const local = mediaFiles.has(m.uri);
  const [remote, setRemote] = useState<string | null>(null);
  useEffect(() => {
    if (local || !m.key) return;
    let live = true;
    store
      .api()
      .surveyMediaUrl("rooms", roomId, m.key)
      .then(
        (r) => live && setRemote(r.url),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [local, m.key, roomId, store]);
  return local ? localMediaUri(m.uri) : remote;
}
