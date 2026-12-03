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
import {
  DEFAULT_HIT_SHAPE,
  type GlobalLfos,
  type HitShape,
  type HitTrack,
  hitDecayLabel,
  lfoSummary,
  lfoValue,
  sanitizeHitShape,
} from "@netcomposer/nc-notes";
import {
  ARIA_SOURCES,
  type AriaSource,
  DRUM_SOURCES,
  type DrumSource,
  LFO_SOURCES,
  type LfoSource,
  PLACE_SOURCES,
  type PlaceSource,
  SOURCE_NAMES,
  type SourceValues,
  drumVoice,
  isDrum,
  isLfo,
  lfoIndex,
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

export { LFO_SOURCES, type LfoSource, isLfo, lfoIndex };
/** PETRA's drums too (Peter, 2026-12-03, "VANE — PETRA's drums in Modulation", approved), each line with its shape. */
export type DroneSource = "off" | LfoSource | AriaSource | PlaceSource | DrumSource;
export const DRONE_SOURCES: readonly DroneSource[] = [
  "off",
  ...LFO_SOURCES,
  ...ARIA_SOURCES,
  ...PLACE_SOURCES,
  ...DRUM_SOURCES,
];
export const isPlaceSource = (s: DroneSource): s is PlaceSource =>
  (PLACE_SOURCES as readonly string[]).includes(s);
/** May this source move this slider? */
export const droneOpens = (s: DroneSource, key: string) =>
  !isPlaceSource(s) || !PLAYED.includes(key);

/** One Mod line. `base`: an Insert dial's place as set (0–1), kept while the Mod moves the strip. */
export interface DroneMod {
  src: DroneSource;
  depth: number;
  base?: number;
  /** A drum line's shape (Hit or Step). */
  hit?: HitShape;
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
    if (isDrum(src)) line.hit = sanitizeHitShape(r.hit);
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
  const { hit, ...rest } = { ...cur, ...patch };
  const next: DroneMod = isDrum(rest.src)
    ? { ...rest, hit: hit ?? { ...DEFAULT_HIT_SHAPE } }
    : rest;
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
  /** PETRA's hits (null: no hits bus). */
  hits?: HitTrack | null;
}

/** A source's value now, −1…1 (a drum's Hit 0…1; null: not there). `hit`: a drum line's shape. */
export function droneSourceValue(
  s: DroneSource,
  at: DroneSourcesNow,
  hit?: HitShape,
): number | null {
  if (s === "off") return null;
  if (isDrum(s))
    return at.hits ? at.hits.value(drumVoice(s), hit ?? DEFAULT_HIT_SHAPE, at.beat) : null;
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
  const v = droneSourceValue(line.src, at, line.hit);
  return v === null ? 0 : line.depth * v;
}

/**
 * The grey band: how far the source may swing a slider at `base` (0–1 places). The LFOs and ARIA swing both ways;
 * Place reads 0 at Shelter Island, so its band runs from `base` to `base + Depth`.
 */
export function modBand(
  line: DroneMod,
  base: number,
  /** The source's reach (−1…1): a Global LFO's Amount and Offset (nc-notes lfoRange); absent: all of it. */
  reach: [number, number] = [-1, 1],
): [number, number] {
  const d = line.depth;
  const one =
    (isPlaceSource(line.src) && line.src === "distance") ||
    (isDrum(line.src) && line.hit?.shape !== "step");
  const [r0, r1] = one ? [0, 1] : reach;
  const a = base + d * r0;
  const b = base + d * r1;
  return [Math.max(0, Math.min(a, b)), Math.min(1, Math.max(a, b))];
}

/** "±1" (Rate: straight steps), "±3" (Note: scale steps or semitones), "±48%", Place "+30%". */
export function depthText(key: string, line: DroneMod, steps = 7): string {
  const d = line.depth;
  const sign = isPlaceSource(line.src) ? (d < 0 ? "−" : "+") : "±";
  if (key === "rate") return `${sign}${Math.round(Math.abs(d) * 6 * 10) / 10}`;
  if (key === "note") return `${sign}${Math.round(Math.abs(d) * steps)}`;
  return `${sign}${Math.round(Math.abs(d) * 100)}%`;
}

/** A drum line's shape in a few words: "Hit · 1/4", "Step · Random". */
export function hitShapeText(h: HitShape | undefined): string {
  const x = h ?? DEFAULT_HIT_SHAPE;
  return x.shape === "hit"
    ? `Hit · ${hitDecayLabel(x.decay)}`
    : `Step · ${x.step === "up-down" ? "Up-down" : x.step[0].toUpperCase() + x.step.slice(1)}`;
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
  s === "off"
    ? "Off"
    : isLfo(s)
      ? `Global LFO ${lfoIndex(s) + 1}`
      : isDrum(s)
        ? `PETRA · ${SOURCE_NAMES[s]}`
        : SOURCE_NAMES[s];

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
