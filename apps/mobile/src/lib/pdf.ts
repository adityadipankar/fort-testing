import { productLookup } from "@signal/core";
import { REPORT_PAGE, surveyReportHtml } from "@signal/report";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Alert, Platform } from "react-native";
import { isNetworkError, type Api } from "./api";
import { localMediaUri, mediaFiles } from "./media";
import { missingPhotos, reportPhotos, Unreachable, type LoadPhoto } from "./reportPhotos";
import { phoneUnit } from "./units";
import type { Store } from "./store";

const DOWNLOAD_MS = 30_000;
/** How long to wait for the latest from other devices before making the PDF from what is here. */
const SYNC_MS = 5_000;

/**
 * A photo for the PDF, from this device or, taken on another one, from the server. It goes in as a
 * small JPEG data: URI: the print renderer can't read app files, and stores what it is given at full size.
 */
const loadPhoto =
  (api: Api, roomId: string): LoadPhoto =>
  async (m, widths, online) => {
    const here = mediaFiles.has(m.uri);
    if (!here && !m.key) return null;
    if (!here && !online) throw new Unreachable();
    const url = here ? localMediaUri(m.uri) : await mediaLink(api, roomId, m.key!);
    // The browser build prints from the page, which loads pictures itself.
    if (Platform.OS === "web") return widths.map(() => url);
    const download = here ? null : new File(Paths.cache, `pdf-${m.id}`);
    try {
      if (download) await withTimeout(File.downloadFileAsync(url, download, { idempotent: true }), DOWNLOAD_MS);
      const out: string[] = [];
      for (const maxWidth of widths) {
        const image = await ImageManipulator.manipulate(download?.uri ?? url, { maxWidth }).renderAsync();
        const { base64, uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
        out.push(`data:image/jpeg;base64,${base64}`);
        remove(new File(uri));
      }
      return out;
    } finally {
      if (download) remove(download);
    }
  };

async function mediaLink(api: Api, roomId: string, key: string): Promise<string> {
  try {
    return (await api.surveyMediaUrl("rooms", roomId, key)).url;
  } catch (e) {
    throw isNetworkError(e) ? new Unreachable() : e;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Unreachable("Timed out")), ms)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Delete a temporary file; the system clears the cache folder anyway. */
function remove(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {}
}

/** Ask whether to share a PDF that some photos are missing from. */
function shareWithout(missing: { title: string; message: string }): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(missing.title, missing.message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Share anyway", onPress: () => resolve(true) },
    ]),
  );
}

/**
 * Build the survey review PDF for a room, with a flowmap's pages if given one, and open the share
 * sheet. It syncs first, so work done on another device is in it. If photos are missing it asks;
 * false when the person then chose not to share.
 */
export async function shareSurveyPdf(store: Store, roomId: string, optionId?: string): Promise<boolean> {
  await withTimeout(store.sync(), SYNC_MS).catch(() => {});
  const state = store.getState();
  const option = optionId ? state.options[optionId]?.option : undefined;
  const local = state.rooms[roomId];
  if (!local) throw new Error("Room not found on this device");
  const project = state.trees[local.meta.projectId] ?? state.projects.find((p) => p.id === local.meta.projectId);
  const { photos, cover, ...rest } = await reportPhotos(option ? [local.survey, option.design] : [local.survey], loadPhoto(store.api(), roomId), state.sync.state !== "offline");
  const missing = missingPhotos(rest);
  if (missing && Platform.OS !== "web" && !(await shareWithout(missing))) return false;
  const html = surveyReportHtml({
    project: { name: project?.name ?? "", client: project?.client, site: project?.site },
    room: {
      name: local.meta.name,
      code: local.meta.code,
      description: local.meta.description,
      surveyedBy: local.meta.surveyedBy || state.settings.userName,
      assignedTo: local.meta.assignedTo,
      date: local.meta.surveySubmittedAt ?? new Date().toISOString(),
    },
    survey: local.survey,
    option,
    lookup: productLookup(state.catalog),
    photos,
    cover,
    lengthUnit: phoneUnit(local.survey),
    // iOS shrinks what it prints (see toPoints); Android and the browser use CSS inches.
    units: Platform.OS === "ios" ? "points" : "css",
  });
  if (Platform.OS === "web") {
    const w = window.open("", "_blank");
    w?.document.write(html);
    w?.document.close();
    return true;
  }
  const { uri } = await Print.printToFileAsync({ html, width: REPORT_PAGE.widthPt, height: REPORT_PAGE.heightPt, margins: { top: 0, right: 0, bottom: 0, left: 0 } });
  if (await Sharing.isAvailableAsync()) {
    // Named after the room; the printed file itself has a random name.
    const named = new File(Paths.cache, `${local.meta.name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim().slice(0, 80) || "Room"} survey.pdf`);
    await new File(uri).move(named, { overwrite: true });
    await Sharing.shareAsync(named.uri, { UTI: ".pdf", mimeType: "application/pdf", dialogTitle: `${local.meta.name} survey` });
  } else {
    await Print.printAsync({ uri });
  }
  return true;
}
