import { productLookup, type Pricing, type RoomDesign } from "@signal/core";
import { REPORT_PAGE, surveyReportHtml } from "@signal/report";
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { localMediaUri } from "./media";
import { phoneUnit } from "./units";
import type { State } from "./store";

// One photo per object goes into the PDF; cap what is embedded so a big survey still renders.
const MAX_PHOTOS = 40;
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

/** First photo of each object as a data: URI (the print renderer can't read app files). */
async function reportPhotos(designs: RoomDesign[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const seen = new Set<string>();
  let total = 0;
  for (const design of designs)
    for (const o of design.objects) {
      const m = o.media.find((x) => x.kind === "photo");
      if (!m || seen.has(m.id) || seen.size >= MAX_PHOTOS) continue;
      seen.add(m.id);
      if (Platform.OS === "web" || /^https?:|^data:|^blob:/.test(m.uri)) {
        out[m.id] = m.uri;
        continue;
      }
      try {
        const file = new File(localMediaUri(m.uri));
        const size = file.exists ? file.size : 0;
        if (!size || size > MAX_PHOTO_BYTES || total + size > MAX_TOTAL_BYTES) continue;
        total += size;
        const type = /\.png$/i.test(m.uri) ? "image/png" : /\.heic$/i.test(m.uri) ? "image/heic" : "image/jpeg";
        out[m.id] = `data:${type};base64,${await file.base64()}`;
      } catch {
        // A missing or unreadable photo is left out of the report.
      }
    }
  return out;
}

/** Build the survey review PDF for a room and open the share sheet. */
export async function shareSurveyPdf(state: State, roomId: string, option?: { name: string; design: RoomDesign; pricing?: Pricing }): Promise<void> {
  const local = state.rooms[roomId];
  if (!local) throw new Error("Room not found on this device");
  const project = state.trees[local.meta.projectId] ?? state.projects.find((p) => p.id === local.meta.projectId);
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
    photos: await reportPhotos(option ? [local.survey, option.design] : [local.survey]),
    // iOS lays HTML out at 1px = 1pt; Android and the browser use CSS inches.
    lengthUnit: phoneUnit(local.survey),
    units: Platform.OS === "ios" ? "points" : "css",
  });
  if (Platform.OS === "web") {
    const w = window.open("", "_blank");
    w?.document.write(html);
    w?.document.close();
    return;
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
}
