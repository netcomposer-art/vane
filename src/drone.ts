/**
 * The Drone lane (Peter, 2026-12-02: "design a new type of Lane… Drone"; canvas board "VANE — Drone lane"). The key's
 * root on every 1/8 at the Studio's tempo, a note beat, with Rate (1/2 to stutter), Note (in scale or chromatic),
 * Gate, a Filter and the Reverb and Delay sends.
 *
 * VANE makes no sound, so the Filter and the sends move the instrument the Drone plays: its own Cutoff, Resonance and
 * High-pass (nc-notes `param` controls, the path LUPA's knob passes use) and its Mix strip's sends. Each Drone gets its
 * own instrument (Peter, 2026-12-02: "I will create a separate instrument channel for every Drone Lane").
 *
 * Pure.
 */
import type { ArpLaneSettings } from "@netcomposer/nc-notes";
import { LANE_SHAPES, RATES } from "@netcomposer/nc-notes";
import { taperToUnit } from "@netcomposer/nc-ui/taper";

export type RateSnap = "straight" | "all" | "free";
export const RATE_SNAPS: { id: RateSnap; label: string }[] = [
  { id: "straight", label: "Straight" },
  { id: "all", label: "Dotted + triplet" },
  { id: "free", label: "Free" },
];
export type NoteSnap = "scale" | "chromatic";
export type DroneFilter = "lp" | "bp" | "hp" | "off";
export const DRONE_FILTERS: { id: DroneFilter; label: string }[] = [
  { id: "lp", label: "LP" },
  { id: "bp", label: "BP" },
  { id: "hp", label: "HP" },
  { id: "off", label: "Off" },
];

/** The slowest and fastest a Drone steps: a half note (2 per whole note) to a 1/128 (stutter). */
export const RATE_MIN = 2;
export const RATE_MAX = 128;
const STRAIGHT = [2, 4, 8, 16, 32, 64, 128];
const ALL = [
  ...new Set([...RATES.map((r) => r.value).filter((v) => v >= RATE_MIN), 64, 96, 128]),
].sort((a, b) => a - b);
/** The Rate slider (0–1, logarithmic) as steps per whole note, snapped as asked. */
export function droneInterval(v: number, snap: RateSnap): number {
  const x = Math.max(0, Math.min(1, v));
  const free = RATE_MIN * (RATE_MAX / RATE_MIN) ** x;
  if (snap === "free") return Math.round(free * 1000) / 1000;
  const list = snap === "straight" ? STRAIGHT : ALL;
  return list.reduce((best, r) =>
    Math.abs(Math.log(r / free)) < Math.abs(Math.log(best / free)) ? r : best,
  );
}
/** Where a rate sits on the Rate slider. */
export const rateSlider = (interval: number) =>
  Math.log(interval / RATE_MIN) / Math.log(RATE_MAX / RATE_MIN);
/** "1/8 · 8 per bar", "1/128 · stutter", "1/11.3 · free". */
export function rateText(interval: number, snap: RateSnap): string {
  const named = RATES.find((r) => Math.abs(r.value - interval) < 1e-6)?.short;
  const name =
    named ??
    (STRAIGHT.includes(interval) || interval === 96
      ? `1/${interval === 96 ? "64T" : interval}`
      : `1/${interval.toFixed(1)}`);
  const perBar = interval;
  const what =
    interval >= 64
      ? "stutter"
      : snap === "free" && !named
        ? "free"
        : `${Math.round(perBar * 10) / 10} per bar`;
  return `${name} · ${what}`;
}

/** The Note slider (−1…1) as a move from the root: scale steps (−7…+7) in a scale, else semitones (−12…+12). */
export function droneMidi(
  root: number,
  octave: number,
  steps: readonly number[] | null,
  note: number,
  snap: NoteSnap,
): number {
  const base = 12 * (octave + 1) + root;
  const v = Math.max(-1, Math.min(1, note));
  let midi: number;
  if (snap === "scale" && steps && steps.length) {
    const n = Math.round(v * 7);
    const len = steps.length;
    const oct = Math.floor(n / len);
    const idx = ((n % len) + len) % len;
    midi = base + oct * 12 + steps[idx];
  } else midi = base + Math.round(v * 12);
  return Math.max(0, Math.min(127, midi));
}
/** "+1 step", "−3 st", "root". */
export function noteMoveText(note: number, snap: NoteSnap, inScale: boolean): string {
  const scale = snap === "scale" && inScale;
  const n = Math.round(Math.max(-1, Math.min(1, note)) * (scale ? 7 : 12));
  if (!n) return "root";
  const sign = n > 0 ? "+" : "−";
  return scale
    ? `${sign}${Math.abs(n)} step${Math.abs(n) === 1 ? "" : "s"}`
    : `${sign}${Math.abs(n)} st`;
}

/** What the Drone's ArpLane reads: one note, at its rate. */
export function droneLaneSettings(
  midi: number,
  interval: number,
  gate: number,
  velocity = 0.8,
): Partial<ArpLaneSettings> {
  return {
    notes: [midi],
    interval,
    shape: 0,
    shapes: [...LANE_SHAPES],
    density: 1,
    range: 1,
    rotate: 0,
    gate: 10 + Math.max(0, Math.min(1, gate)) * 90,
    velocity,
    accent: 0,
    barBeats: 4,
    beatUnit: 4,
  };
}

/** The Cutoff slider (0–1) as Hz for a filter type: LP 40 Hz–18 kHz; HP 20 Hz–1 kHz; BP centre 60 Hz–1.5 kHz. */
export function cutoffHz(filter: DroneFilter, c: number): number {
  const x = Math.max(0, Math.min(1, c));
  if (filter === "hp") return 20 * 50 ** x;
  if (filter === "bp") return 60 * 25 ** x;
  return 40 * 450 ** x;
}
export function hzText(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`;
}

/**
 * The instrument's knobs for a Filter (ASTRID's ids, each 0–1 along its travel, taper applied): LP is its low-pass,
 * HP its high-pass (up to 1 kHz) with the low-pass open, BP the two around a centre, Off both open.
 */
export function filterParams(
  filter: DroneFilter,
  c: number,
  reso: number,
): { param: string; value: number }[] {
  const lp = (hz: number) => taperToUnit("freq", 20, 20000, Math.max(20, Math.min(20000, hz)));
  const hp = (hz: number) =>
    hz < 10 ? 0 : taperToUnit("freq", 0, 1000, Math.max(0, Math.min(1000, hz)));
  const hz = cutoffHz(filter, c);
  const r = Math.max(0, Math.min(1, reso));
  if (filter === "off")
    return [
      { param: "cutoff", value: 1 },
      { param: "hpf", value: 0 },
    ];
  if (filter === "lp")
    return [
      { param: "cutoff", value: lp(hz) },
      { param: "hpf", value: 0 },
      { param: "resonance", value: r },
    ];
  if (filter === "hp")
    return [
      { param: "cutoff", value: 1 },
      { param: "hpf", value: hp(hz) },
    ];
  return [
    { param: "cutoff", value: lp(hz * 1.6) },
    { param: "hpf", value: hp(hz / 1.6) },
    { param: "resonance", value: r },
  ];
}

/** The Mix's send law: its place (0–1) runs from −54 dB (SEND_FLOOR_DB) to 0 dB, even in dB. */
export const SEND_FLOOR_DB = -54;
/**
 * The Drone's send sliders (Peter, 2026-12-03: "the delay does not seem to do anything"; the musical law, approved):
 * an audio taper, so the middle of the slider is clearly heard. 50% = −10 dB, 25% = −20 dB, 100% = 0 dB; below
 * −54 dB it is off. The Mix's own knobs keep their law; VANE turns its slider into the Mix's place (sendPlace).
 */
export const SEND_TAPER = Math.log10(10 ** (-10 / 20)) / Math.log10(0.5);
export function sendDb(v: number): number {
  if (!(v > 0)) return Number.NEGATIVE_INFINITY;
  return 20 * SEND_TAPER * Math.log10(Math.min(1, v));
}
/** The Mix's place (0–1) for a Drone send slider (0–1). */
export function sendPlace(v: number): number {
  const db = sendDb(v);
  return db <= SEND_FLOOR_DB ? 0 : 1 - db / SEND_FLOOR_DB;
}
export function sendText(v: number): string {
  const db = sendDb(v);
  if (db <= SEND_FLOOR_DB) return "off";
  return `${db < -0.05 ? "−" : ""}${Math.abs(db).toFixed(1)} dB`;
}

/**
 * Delay B's time from the Drone (Peter, 2026-12-03, mockup "VANE colour, round 3", Delay B, approved): the Mix's dotted
 * 1/8, and three that fall between a 1/8 pulse. The Mix's Delay B is shared: setting it sets it for every instrument
 * that sends to B (the Studio's setMixDelay; a time that isn't one of the Mix's notes is its Free time).
 */
export const DELAY_TIMES: readonly { beats: number; label: string }[] = [
  { beats: 0.75, label: "1/8 dotted" },
  { beats: 0.375, label: "3/16" },
  { beats: 1 / 3, label: "1/8 triplet" },
  { beats: 2 / 3, label: "1/4 triplet" },
];
const MIX_NOTES: readonly [number, string][] = [
  [0.125, "1/32"],
  [0.25, "1/16"],
  [0.5, "1/8"],
  [1, "1/4"],
  [1.5, "1/4 dotted"],
  [2, "1/2"],
];
/** The DELAY_TIMES entry a time is (within the Studio's rounding to 1/1000 beat), or null. */
export function delayTimeOf(beats: number): { beats: number; label: string } | null {
  return DELAY_TIMES.find((t) => Math.abs(t.beats - beats) < 0.002) ?? null;
}
/** A delay time's name: "3/16", "1/4", else "0.42 beats". */
export function delayTimeText(beats: number): string {
  const named =
    delayTimeOf(beats)?.label ?? MIX_NOTES.find(([b]) => Math.abs(b - beats) < 0.002)?.[1];
  return named ?? `${+beats.toFixed(2)} beats`;
}
/**
 * Where the echoes of one Drone note land (beats after it), each quieter by the feedback, and whether each lands on
 * one of the Drone's own notes (every `step` beats), where it is hidden.
 */
export function echoesOf(
  delayBeats: number,
  step: number,
  feedback: number,
  n = 4,
): { beat: number; level: number; onNote: boolean }[] {
  const fb = Math.max(0, Math.min(0.9, feedback / 100));
  return Array.from({ length: n }, (_, i) => {
    const beat = (i + 1) * delayBeats;
    const r = beat / step;
    return { beat, level: fb ** i, onNote: Math.abs(r - Math.round(r)) < 0.01 };
  });
}
/** The Drone's note step in beats, from its Rate (steps per whole note). */
export const droneStepBeats = (interval: number) => 4 / interval;
