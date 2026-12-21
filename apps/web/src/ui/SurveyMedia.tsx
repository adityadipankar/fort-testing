import { useEffect, useRef, useState } from "react";
import { isStoredMedia, type MediaRef } from "@signal/core";
import { api } from "../api";

/**
 * Photos, videos and voice notes taken in Rigg Survey for one object, read
 * from storage through short-lived signed links (asked for once each, and
 * again if a link has run out). Files still on the surveyor's phone are
 * counted, not shown.
 */
export function SurveyMedia({ on, id, media, objectName, headed = false }: { on: "rooms" | "options"; id: string; media: MediaRef[]; objectName: string; /** Each kind under its own row (Photos 2, Voice notes 0, Video 1) with its files right below it. */ headed?: boolean }) {
  const stored = media.filter(isStoredMedia);
  const urls = useMediaUrls(on, id, stored.map((m) => m.key));
  const waiting = media.length - stored.length;
  if (media.length === 0 && !headed) return null;
  const count = (kind: MediaRef["kind"]) => media.filter((m) => m.kind === kind).length;
  const photos = stored.filter((m) => m.kind === "photo");
  const videos = stored.filter((m) => m.kind === "video");
  const audio = stored.filter((m) => m.kind === "audio");
  const head = (label: string, kind: MediaRef["kind"]) =>
    headed && (
      <div className="kv">
        <span>{label}</span>
        <span>{count(kind)}</span>
      </div>
    );
  return (
    <div className="survey-media">
      {head("Photos", "photo")}
      {photos.length > 0 && (
        <div className="site-photos">
          {photos.map((m) =>
            urls.get(m.key) ? (
              <a key={m.id} href={urls.get(m.key)!} target="_blank" rel="noreferrer" title={m.name || "Photo"}>
                <img src={urls.get(m.key)!} alt={m.name || `Photo of ${objectName}`} onError={() => urls.retry(m.key)} />
              </a>
            ) : (
              <span key={m.id} className="survey-media-slot" aria-label="Loading photo" />
            ),
          )}
        </div>
      )}
      {head("Voice notes", "audio")}
      {audio.map((m) => (
        <figure key={m.id} className="survey-media-file">
          <figcaption className="faint">
            {m.name || "Voice note"}
            {fmt(m.durationS)}
          </figcaption>
          {urls.get(m.key) && <audio controls preload="metadata" src={urls.get(m.key)!} onError={() => urls.retry(m.key)} />}
        </figure>
      ))}
      {head("Video", "video")}
      {videos.map((m) => (
        <figure key={m.id} className="survey-media-file">
          {urls.get(m.key) && <video controls preload="metadata" src={urls.get(m.key)!} onError={() => urls.retry(m.key)} />}
          <figcaption className="faint">
            {m.name || "Site video"}
            {fmt(m.durationS)}
            {urls.get(m.key) && (
              <>
                {" · "}
                <a href={urls.get(m.key)!} target="_blank" rel="noreferrer">
                  Download
                </a>
              </>
            )}
          </figcaption>
        </figure>
      ))}
      {waiting > 0 && (
        <div className="faint">
          {waiting === 1 ? "1 file is still on the surveyor's phone. It uploads" : `${waiting} files are still on the surveyor's phone. They upload`} when Rigg Survey next syncs.
        </div>
      )}
    </div>
  );
}

const fmt = (s?: number) => (s ? ` · ${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");

/** Signed links for survey media keys; `retry` asks again for one whose link failed (once a minute at most). */
function useMediaUrls(on: "rooms" | "options", id: string, keys: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const asked = useRef(new Map<string, number>());
  const want = keys.join("|");
  const ask = (key: string) => {
    asked.current.set(key, Date.now());
    api.surveyMediaUrl(on, id, key).then(
      (r) => setUrls((u) => ({ ...u, [key]: r.url })),
      () => {},
    );
  };
  useEffect(() => {
    for (const key of keys) if (!asked.current.has(key)) ask(key);
  }, [on, id, want]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    get: (key: string) => urls[key],
    retry: (key: string) => {
      if (Date.now() - (asked.current.get(key) ?? 0) > 60_000) ask(key);
    },
  };
}
