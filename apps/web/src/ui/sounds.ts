import type { NotificationSound } from "@signal/core";
import approved from "../assets/sounds/rigg_approved.wav";
import message from "../assets/sounds/rigg_message.wav";
import request from "../assets/sounds/rigg_request.wav";

/** Rigg's notification sounds (made by scripts/notification-sounds.mjs; Rigg Survey has the same ones). */
const FILES: Record<NotificationSound, string> = { message, request, approved };
/** Below full volume: it plays over whatever the person is listening to. */
const VOLUME = 0.5;

/** Whether it played. Browsers refuse until the person has clicked or typed on the page. */
export async function playSound(sound: NotificationSound): Promise<boolean> {
  try {
    const audio = new Audio(FILES[sound]);
    audio.volume = VOLUME;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

const KEY = "rigg.sounded";
const KEEP = 100;

/**
 * Take the sound for these notifications: true for the first tab to ask, so
 * several open files don't all play it.
 */
export async function claimSound(ids: string[]): Promise<boolean> {
  const take = () => {
    try {
      const done = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
      const fresh = ids.filter((id) => !done.includes(id));
      if (fresh.length) localStorage.setItem(KEY, JSON.stringify([...done, ...fresh].slice(-KEEP)));
      return fresh.length > 0;
    } catch {
      return true; // No storage: better heard twice than never.
    }
  };
  return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request(KEY, take) : take();
}
