/**
 * The Drone's Mod lines (Peter, 2026-12-02: "I want to now modulate the Drone Lane adjusters/sliders"; canvas board
 * "VANE — Drone modulation", approved as drawn). Every Drone slider has one Mod line: a Source and a Depth.
 *
 *  - Sources: the Studio's Global LFO 1–4, ARIA (Energy, the tilts, Heading) and Place (Distance, Bearing, Latitude,
 *    Character). Place moves how the Drone plays (Gate, Filter, Sends, Level, Inserts), never Rate or Note, as in
 *    VANE's Modulation (mod.ts).
 *  - Rate and Note step: Rate on its Snap grid, Note in scale steps or semitones. Both change on the next note, so the
 *    pulse never breaks. Gate and Level are read per note too. Filter, Sends and Inserts move smoothly.
 *  - Depth is a share of the slider's travel (−1…1): the slider swings Depth × source around where it is set, never
 *    past its ends.
 *
 * Pure: the page feeds the source values in and applies the result.
 */
import { type GlobalLfos, lfoSummary, lfoValue } from "@netcomposer/nc-notes";
import {
  ARIA_SOURCES,
  type AriaSource,
  PLACE_SOURCES,
  type PlaceSource,
  SOURCE_NAMES,
  type SourceValues,
} from "./mod";

/** The Drone's sliders that take a Mod line (each Insert dial takes one too, keyed `ins:<ref>|<key>`). */
export const DRONE_MOD_KEYS = [
  "rate",
  "note",
  "gate",
  "cutoff",
  "reso",
  "reverb",
  "delay",
  "level",
] as const;
export type DroneModKey = (typeof DRONE_MOD_KEYS)[number];
/** Read on each note (the rest move smoothly). */
export const PER_NOTE: readonly DroneModKey[] = ["rate", "note", "gate", "level"];
/** What Place may not move: what the Drone plays. */
export const PLAYED: readonly string[] = ["rate", "note"];

export const LFO_SOURCES = ["lfo1", "lfo2", "lfo3", "lfo4"] as const;
export type LfoSource = (typeof LFO_SOURCES)[number];
export type DroneSource = "off" | LfoSource | AriaSource | PlaceSource;
export const DRONE_SOURCES: readonly DroneSource[] = [
  "off",
  ...LFO_SOURCES,
  ...ARIA_SOURCES,
  ...PLACE_SOURCES,
];
export const isLfo = (s: DroneSource): s is LfoSource =>
  (LFO_SOURCES as readonly string[]).includes(s);
export const isPlaceSource = (s: DroneSource): s is PlaceSource =>
  (PLACE_SOURCES as readonly string[]).includes(s);
export const lfoIndex = (s: LfoSource) => Number(s.slice(3)) - 1;
/** May this source move this slider? */
export const droneOpens = (s: DroneSource, key: string) =>
  !isPlaceSource(s) || !PLAYED.includes(key);

/** One Mod line. `base`: an Insert dial's place as set (0–1), kept while the Mod moves the strip. */
export interface DroneMod {
  src: DroneSource;
  depth: number;
  base?: number;
}
export type DroneMods = Record<string, DroneMod>;

const KEY_RE = /^ins:[\w.:-]{1,64}\|[\w.-]{1,64}$/;
export const insertModKey = (ref: string, key: string) => `ins:${ref}|${key}`;
const validKey = (k: string) => (DRONE_MOD_KEYS as readonly string[]).includes(k) || KEY_RE.test(k);

/** Any input in, the lines that do something out (Off and zero Depth dropped; at most 64). */
export function sanitizeDroneMods(raw: unknown): DroneMods {
  const out: DroneMods = {};
  if (!raw || typeof raw !== "object") return out;
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 64 || !validKey(k) || !v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const src = DRONE_SOURCES.includes(r.src as DroneSource) ? (r.src as DroneSource) : "off";
    const depth =
      typeof r.depth === "number" && Number.isFinite(r.depth)
        ? Math.max(-1, Math.min(1, r.depth))
        : 0;
    if (src === "off" || !droneOpens(src, k)) continue;
    const line: DroneMod = { src, depth };
    if (typeof r.base === "number" && Number.isFinite(r.base))
      line.base = Math.max(0, Math.min(1, r.base));
    out[k] = line;
    n++;
  }
  return out;
}

/** Set (or clear, with Off) one line. A new line starts at a quarter of the travel. */
export function setDroneMod(mods: DroneMods, key: string, patch: Partial<DroneMod>): DroneMods {
  const cur = mods[key] ?? { src: "off" as DroneSource, depth: 0.25 };
  const next: DroneMod = { ...cur, ...patch };
  const out = { ...mods };
  if (next.src === "off" || !droneOpens(next.src, key)) delete out[key];
  else out[key] = { ...next, depth: Math.max(-1, Math.min(1, next.depth)) };
  return out;
}

/** Where the sources are now: the Studio's Global LFOs on its clock, and ARIA and Place (mod.ts's values). */
export interface DroneSourcesNow {
  lfos: GlobalLfos | null;
  beat: number;
  seconds: number;
  bpm: number;
  values: SourceValues;
}

/** A source's value now, −1…1 (null: not there). */
export function droneSourceValue(s: DroneSource, at: DroneSourcesNow): number | null {
  if (s === "off") return null;
  if (isLfo(s)) {
    const i = lfoIndex(s);
    const l = at.lfos?.lfos[i];
    return l ? lfoValue(l, i, { beat: at.beat, seconds: at.seconds, bpm: at.bpm }) : null;
  }
  const v = at.values[s];
  return v === undefined || v === null || !Number.isFinite(v) ? null : Math.max(-1, Math.min(1, v));
}

/** How far a line moves its slider now, as a share of its travel (0: not there). */
export function modOffset(line: DroneMod | undefined, at: DroneSourcesNow): number {
  if (!line || line.src === "off") return 0;
  const v = droneSourceValue(line.src, at);
  return v === null ? 0 : line.depth * v;
}

/**
 * The grey band: how far the source may swing a slider at `base` (0–1 places). The LFOs and ARIA swing both ways;
 * Place reads 0 at Shelter Island, so its band runs from `base` to `base + Depth`.
 */
export function modBand(line: DroneMod, base: number): [number, number] {
  const d = line.depth;
  const one = isPlaceSource(line.src) && line.src === "distance";
  const lo = one ? Math.min(base, base + d) : base - Math.abs(d);
  const hi = one ? Math.max(base, base + d) : base + Math.abs(d);
  return [Math.max(0, lo), Math.min(1, hi)];
}

/** "±1" (Rate: straight steps), "±3" (Note: scale steps or semitones), "±48%", Place "+30%". */
export function depthText(key: string, line: DroneMod, steps = 7): string {
  const d = line.depth;
  const sign = isPlaceSource(line.src) ? (d < 0 ? "−" : "+") : "±";
  if (key === "rate") return `${sign}${Math.round(Math.abs(d) * 6 * 10) / 10}`;
  if (key === "note") return `${sign}${Math.round(Math.abs(d) * steps)}`;
  return `${sign}${Math.round(Math.abs(d) * 100)}%`;
}

/** A source's name in a Mod line's list: "Global LFO 1 · Sine 0.25 Hz", "Energy", "Distance". */
export function droneSourceName(s: DroneSource, lfos: GlobalLfos | null): string {
  if (s === "off") return "Off";
  if (isLfo(s)) {
    const i = lfoIndex(s);
    const l = lfos?.lfos[i];
    return l ? `Global LFO ${i + 1} · ${lfoSummary(l)}` : `Global LFO ${i + 1}`;
  }
  return SOURCE_NAMES[s];
}
/** A source's short name for the closed list: "Global LFO 1", "Energy". */
export const droneSourceShort = (s: DroneSource) =>
  s === "off" ? "Off" : isLfo(s) ? `Global LFO ${lfoIndex(s) + 1}` : SOURCE_NAMES[s];

/** The Global LFOs a lane's lines pick, for the LFO module's "Used by": `{ lfo: 0–3, label }`. */
export function lfoUses(
  mods: DroneMods,
  label: (key: string) => string,
): { lfo: number; label: string }[] {
  const out: { lfo: number; label: string }[] = [];
  for (const [k, line] of Object.entries(mods))
    if (isLfo(line.src)) out.push({ lfo: lfoIndex(line.src), label: label(k) });
  return out;
}
