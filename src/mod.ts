/**
 * VANE's Modulation (Peter, 2026-12-01, "mockup as drawn"): ARIA's signals and this browser's Place move the lanes'
 * sliders around where the player set them, never past their ends.
 *
 *  - ARIA (the situation, influence without intention) may move all seven sliders.
 *  - The Studio's Global LFO 1–4 (Peter, 2026-12-02) may move all seven too; they are never smoothed or held.
 *  - Place (Shelter Island Meridian, specs/meridian.md) colours how the lanes are played, never what they play: only
 *    Gate, Velocity and Accent. The notes and rhythms stay the score. Shelter Island is the zero: every Place value is 0
 *    there, so a lane plays exactly as set. The Place belongs to the browser, never to a song or a link.
 *  - Phone Shake is an event: on the next bar, the next Shape order, a Rotate step, or one accented bar.
 *
 * Pure: the page feeds signals and the place in, and applies the result.
 */
import { type LatLon, SHELTER_ISLAND, field, placeSound } from "@netcomposer/meridian";
import {
  DEFAULT_HIT_SHAPE,
  DRUM_VOICES,
  type HitShape,
  type HitTrack,
  type HitVoice,
  hitVoiceLabel,
  isHitVoice,
  sanitizeHitShape,
} from "@netcomposer/nc-notes";
import { SLIDERS, type SliderKey } from "./sliders";

export const ARIA_SOURCES = ["energy", "tiltX", "tiltY", "heading"] as const;
export const PLACE_SOURCES = ["distance", "bearing", "latitude", "character"] as const;
/** The Studio's Global LFO 1–4 (nc-notes global-lfo.ts; set in the LFO module). */
export const LFO_SOURCES = ["lfo1", "lfo2", "lfo3", "lfo4"] as const;
export type AriaSource = (typeof ARIA_SOURCES)[number];
export type PlaceSource = (typeof PLACE_SOURCES)[number];
export type LfoSource = (typeof LFO_SOURCES)[number];
/**
 * PETRA's drums (Peter, 2026-12-03, "VANE — PETRA's drums in Modulation", approved): `hits:<voice>` and `hits:any`
 * (nc-notes drum-hits.ts). Each drum row has one shape (Hit or Step) and is read at each note's own beat.
 */
export type DrumSource = `hits:${HitVoice}`;
export const DRUM_SOURCES: readonly DrumSource[] = [
  ...DRUM_VOICES.map((v) => `hits:${v.id}` as DrumSource),
  "hits:any",
];
export type ModSource = AriaSource | PlaceSource | LfoSource | DrumSource;
export const MOD_SOURCES: readonly ModSource[] = [
  ...ARIA_SOURCES,
  ...PLACE_SOURCES,
  ...LFO_SOURCES,
  ...DRUM_SOURCES,
];
export const isLfo = (s: string): s is LfoSource => (LFO_SOURCES as readonly string[]).includes(s);
export const lfoIndex = (s: LfoSource) => Number(s.slice(3)) - 1;
export const isDrum = (s: string): s is DrumSource =>
  s.startsWith("hits:") && isHitVoice(s.slice(5));
export const drumVoice = (s: DrumSource) => s.slice(5) as HitVoice;

export const SOURCE_NAMES: Record<ModSource, string> = {
  ...(Object.fromEntries(DRUM_SOURCES.map((d) => [d, hitVoiceLabel(drumVoice(d))])) as Record<
    DrumSource,
    string
  >),
  energy: "Energy",
  tiltX: "Tilt across",
  tiltY: "Tilt forward",
  heading: "Heading",
  distance: "Distance",
  bearing: "Bearing",
  latitude: "Latitude",
  character: "Character",
  lfo1: "Global LFO 1",
  lfo2: "Global LFO 2",
  lfo3: "Global LFO 3",
  lfo4: "Global LFO 4",
};

/** What Place may move: how the lanes are played, not what (Peter, 2026-12-01). */
export const PLACE_SLIDERS: readonly SliderKey[] = ["gate", "velocity", "accent"];
export const isPlace = (s: ModSource): s is PlaceSource =>
  (PLACE_SOURCES as readonly string[]).includes(s);
export const opens = (s: ModSource, k: SliderKey) => !isPlace(s) || PLACE_SLIDERS.includes(k);

export type ModEvent = "none" | "shape" | "rotate" | "accent";
export const MOD_EVENTS: { value: ModEvent; label: string }[] = [
  { value: "shape", label: "Next Shape order" },
  { value: "rotate", label: "Rotate a step" },
  { value: "accent", label: "One accented bar" },
  { value: "none", label: "Nothing" },
];
export type ModResponse = "smooth" | "bar" | "instant";
export const MOD_RESPONSES: { value: ModResponse; label: string }[] = [
  { value: "smooth", label: "Smoothed" },
  { value: "bar", label: "Held per bar" },
  { value: "instant", label: "Instant" },
];

export interface ModState {
  /** null: every lane; else that lane's id. */
  lane: number | null;
  /** Amounts −1…1 by source and slider (absent: 0). */
  amounts: Partial<Record<ModSource, Partial<Record<SliderKey, number>>>>;
  /** Each drum row's shape (absent: nc-notes DEFAULT_HIT_SHAPE, Hit 1/8). */
  shapes?: Partial<Record<HitVoice, HitShape>>;
  event: ModEvent;
  response: ModResponse;
}
export const DEFAULT_MOD: ModState = {
  lane: null,
  amounts: {},
  event: "shape",
  response: "smooth",
};

export function sanitizeMod(raw: unknown): ModState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const amounts: ModState["amounts"] = {};
  const src = (r.amounts && typeof r.amounts === "object" ? r.amounts : {}) as Record<
    string,
    unknown
  >;
  for (const s of MOD_SOURCES) {
    const row = (src[s] && typeof src[s] === "object" ? src[s] : {}) as Record<string, unknown>;
    for (const k of SLIDERS) {
      const v = row[k];
      if (typeof v === "number" && Number.isFinite(v) && v !== 0 && opens(s, k)) {
        amounts[s] = { ...(amounts[s] ?? {}), [k]: Math.max(-1, Math.min(1, v)) };
      }
    }
  }
  const shapes: Partial<Record<HitVoice, HitShape>> = {};
  if (r.shapes && typeof r.shapes === "object")
    for (const [v, sh] of Object.entries(r.shapes as Record<string, unknown>))
      if (isHitVoice(v)) shapes[v] = sanitizeHitShape(sh);
  return {
    lane: typeof r.lane === "number" && Number.isInteger(r.lane) ? r.lane : null,
    amounts,
    ...(Object.keys(shapes).length ? { shapes } : {}),
    event: MOD_EVENTS.some((e) => e.value === r.event) ? (r.event as ModEvent) : DEFAULT_MOD.event,
    response: MOD_RESPONSES.some((e) => e.value === r.response)
      ? (r.response as ModResponse)
      : DEFAULT_MOD.response,
  };
}

export function setAmount(m: ModState, s: ModSource, k: SliderKey, v: number): ModState {
  if (!opens(s, k)) return m;
  const row = { ...(m.amounts[s] ?? {}) };
  if (Math.abs(v) < 0.02) delete row[k];
  else row[k] = Math.max(-1, Math.min(1, v));
  return { ...m, amounts: { ...m.amounts, [s]: row } };
}

/** Each source now, −1…1 around "as set" (0: no move). Null: not there (ARIA absent, Place off). */
export type SourceValues = Partial<Record<ModSource, number | null>>;

/** ARIA's signal as −1…1: tilt as it is; Energy and Heading 0…1 centred on 0.5 (as CALLIOPE's Inputs). */
export function ariaValue(s: AriaSource, v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  const b = s === "tiltX" || s === "tiltY" ? v : v * 2 - 1;
  return Math.max(-1, Math.min(1, b));
}

/**
 * The Place as four numbers, each 0 at Shelter Island (its stillness) and growing with the distance from it:
 * Distance (0…1), Bearing (east +, west −), Latitude (toward the poles +, the equator −, against Shelter Island's)
 * and Character (the Meridian's local field). `amount` is the Place amount (0…1).
 */
export function placeValues(p: LatLon, amount = 1): Record<PlaceSource, number> {
  const s = placeSound(p, amount);
  const u = s.u;
  const lat = Math.max(-1, Math.min(1, (Math.abs(p.lat) - Math.abs(SHELTER_ISLAND.lat)) / 48.93));
  return {
    distance: u,
    bearing: u * Math.sin((s.bearing * Math.PI) / 180),
    latitude: u * lat,
    character: u * field(p, 1),
  };
}

/** A drum row's shape. */
export const shapeOf = (m: ModState, v: HitVoice): HitShape => m.shapes?.[v] ?? DEFAULT_HIT_SHAPE;
export function setShape(m: ModState, v: HitVoice, shape: HitShape): ModState {
  return { ...m, shapes: { ...(m.shapes ?? {}), [v]: sanitizeHitShape(shape) } };
}
/** The drum rows that move something. */
export function drumsUsed(m: ModState): DrumSource[] {
  return DRUM_SOURCES.filter((d) => Object.values(m.amounts[d] ?? {}).some((a) => !!a));
}
/** Each used drum row's value at `beat` under its shape (Hit 0…1, Step −1…1). */
export function drumValues(m: ModState, hits: HitTrack, beat: number): SourceValues {
  const v: SourceValues = {};
  for (const d of drumsUsed(m)) v[d] = hits.value(drumVoice(d), shapeOf(m, drumVoice(d)), beat);
  return v;
}

/**
 * How far each slider moves now (−0.5…0.5 of its travel at most): Σ amount × source. `only`: just the Global LFOs
 * ("lfo", never smoothed: they are already the shape the player set), just ARIA and Place ("situation"), or just
 * PETRA's drums ("drums", read at each note's beat, never smoothed or held).
 */
export function offsets(
  m: ModState,
  values: SourceValues,
  only?: "lfo" | "situation" | "drums",
): Partial<Record<SliderKey, number>> {
  const out: Partial<Record<SliderKey, number>> = {};
  for (const s of MOD_SOURCES) {
    if (only === "lfo" && !isLfo(s)) continue;
    if (only === "situation" && (isLfo(s) || isDrum(s))) continue;
    if (only === "drums" && !isDrum(s)) continue;
    const v = values[s];
    const row = m.amounts[s];
    if (v === null || v === undefined || !row) continue;
    for (const k of SLIDERS) {
      const a = row[k];
      if (!a || !opens(s, k)) continue;
      out[k] = (out[k] ?? 0) + a * v * 0.5;
    }
  }
  for (const k of SLIDERS)
    if (out[k] !== undefined) out[k] = Math.max(-0.5, Math.min(0.5, out[k]!));
  return out;
}

/** A slider at `base` moved by `offset`, never past its ends. */
export const moved = (base: number, offset = 0) => Math.max(0, Math.min(1, base + offset));

/** Smooth toward `target` (Smoothed: a time constant of half a second). */
export function smooth(current: number, target: number, dtSec: number, tau = 0.5): number {
  const k = 1 - Math.exp(-Math.max(0, dtSec) / tau);
  return current + (target - current) * k;
}
