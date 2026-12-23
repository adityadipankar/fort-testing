// Makes Rigg's notification sounds: `node scripts/notification-sounds.mjs`.
// One soft mallet, played three ways, so the apps sound like one family:
//   message   two quick notes, close together (comments, mentions, replies)
//   request   two notes a fifth apart, left open like a question (invites, seat requests, changes asked for)
//   approved  three notes that climb and settle (a client approved or accepted)
// The same files go to the web app and Rigg Survey. Android channels keep the
// sound they were made with, so after changing these, bump PUSH_SOUND_VERSION
// in packages/core/src/notifications.ts.
import { mkdirSync, writeFileSync } from "node:fs";

const RATE = 44100;
const NOTE = { E5: 659.26, B5: 987.77, D5: 587.33, A5: 880, E6: 1318.51 };
const SOUNDS = {
  message: { seconds: 0.7, notes: [[0, NOTE.B5, 0.75], [0.085, NOTE.E6, 1]] },
  request: { seconds: 0.95, notes: [[0, NOTE.D5, 1], [0.16, NOTE.A5, 0.95]] },
  approved: { seconds: 1.3, notes: [[0, NOTE.E5, 0.8], [0.11, NOTE.B5, 0.85], [0.22, NOTE.E6, 1]] },
};
/** The mallet: a warm fundamental, a marimba's fourth-harmonic ring, and a short woody tap. [ratio, level, decay in seconds] */
const PARTIALS = [[1, 1, 0.2], [2, 0.12, 0.12], [3.98, 0.16, 0.05], [9.2, 0.04, 0.015]];
const PEAK = 0.7;

function render({ seconds, notes }) {
  const out = new Float64Array(Math.round(seconds * RATE));
  for (const [at, hz, level] of notes) {
    const from = Math.round(at * RATE);
    for (let i = from; i < out.length; i++) {
      const t = (i - from) / RATE;
      const attack = Math.min(1, t / 0.004);
      for (const [ratio, amp, decay] of PARTIALS) out[i] += level * attack * amp * Math.exp(-t / decay) * Math.sin(2 * Math.PI * hz * ratio * t);
    }
  }
  // A little room: three quiet echoes, then a fade so the end never clicks.
  const dry = out.slice();
  for (const [delay, amp] of [[0.031, 0.16], [0.053, 0.11], [0.089, 0.07]]) {
    const d = Math.round(delay * RATE);
    for (let i = d; i < out.length; i++) out[i] += dry[i - d] * amp;
  }
  const fade = Math.round(0.12 * RATE);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return out.map((v) => (v / top) * PEAK);
}

/** 16-bit mono WAV, which iOS, Android and browsers all play. */
function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(v * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const DIRS = ["../apps/web/src/assets/sounds/", "../apps/mobile/assets/sounds/"].map((d) => new URL(d, import.meta.url));
for (const dir of DIRS) mkdirSync(dir, { recursive: true });
for (const [name, sound] of Object.entries(SOUNDS)) {
  const file = wav(render(sound));
  for (const dir of DIRS) writeFileSync(new URL(`rigg_${name}.wav`, dir), file);
  console.log(`rigg_${name}.wav`, `${sound.seconds}s`, `${Math.round(file.length / 1024)} KB`);
}
