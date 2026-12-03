import {
  type ArpLaneSettings,
  type ArpOrder,
  CHORD_LIBRARY,
  type HitVoice,
  LANE_BEAT_UNITS,
  LANE_MAX_BAR_BEATS,
  LANE_SHAPES,
  LANE_SHAPE_ORDERS,
  RATES,
  getChord,
  isHitVoice,
} from "@netcomposer/nc-notes";
/**
 * VANE's state: up to four lanes, each an nc-notes ArpLane plus where its notes come from and which instrument plays
 * it. Pure. Old saves always load (sanitizeState fills and clamps).
 */
import { CHORD_KINDS, type CatcherSettings, DEFAULT_CATCHER } from "./catcher";
import {
  DRONE_FILTERS,
  type DroneFilter,
  type NoteSnap,
  RATE_SNAPS,
  type RateSnap,
  droneInterval,
  droneLaneSettings,
  droneMidi,
} from "./drone";
import { type DroneMods, sanitizeDroneMods } from "./drone-mod";
import { DEFAULT_MOD, type ModState, sanitizeMod } from "./mod";

export const STORAGE_BASE = "netcomposer.vane.state.v1";
export const MAX_LANES = 4;
export const OCTAVE_MIN = 1;
export const OCTAVE_MAX = 6;

/**
 * Where a lane's notes come from: a chord, a scale, or the keys played on an instrument (Peter, 2026-12-01: "accept
 * notes that I play on ASTRID as the input for a lane"). CALLIOPE's chord comes later (spec, Layout).
 */
export type LaneSource = "chord" | "scale" | "keys";

/** Scales for the Scale source (intervals from the root). */
export const SCALES: readonly { id: string; name: string; steps: readonly number[] }[] = [
  { id: "major", name: "Major", steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: "minor", name: "Minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: "dorian", name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: "lydian", name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: "pentatonic", name: "Pentatonic", steps: [0, 2, 4, 7, 9] },
  { id: "minor-pentatonic", name: "Minor pentatonic", steps: [0, 3, 5, 7, 10] },
];

/** Time signatures offered in the Time dropdown: beats over unit. */
export const TIMES: readonly [number, number][] = [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
  [6, 4],
  [7, 4],
  [3, 8],
  [5, 8],
  [6, 8],
  [7, 8],
  [9, 8],
  [11, 8],
  [12, 8],
  [13, 8],
  [5, 16],
  [7, 16],
  [9, 16],
  [11, 16],
  [13, 16],
  [15, 16],
];
/** Rates offered in the Rate dropdown (nc-notes RATES, 1/2 to 1/32 triplet). */
export const LANE_RATES = RATES.filter((r) => r.value >= 2);

export interface LaneState {
  /** Stable per lane (1, 2, …): never reused while the lane lives. */
  id: number;
  /** An Arp (notes in a shape) or a Drone (one note, a pulse; drone.ts). */
  kind: "arp" | "drone";
  /** The player's name for it (Peter, 2026-12-01: double-click the title); empty: "Lane n". */
  name: string;
  /** The instance this lane plays ("astrid-synth#1"), or null. */
  target: string | null;
  source: LaneSource;
  /** Root 0–11 (C = 0) and octave (C4 = MIDI 60 is octave 4). */
  root: number;
  octave: number;
  /** nc-notes chord id ("minor-7"). */
  chord: string;
  scale: string;
  /** Keys: the instance whose keys the lane plays ("astrid-synth"), or null (none chosen). */
  keysFrom: string | null;
  /** Keys: Hold keeps the last keys played after they are let go, until new ones are pressed. */
  hold: boolean;
  interval: number;
  /**
   * Rate "on each PETRA hit" (Peter, 2026-12-03): the lane steps on each hit of this drum instead of `interval`
   * (driver.ts). Null: its rate. Arp lanes only.
   */
  clock: HitVoice | null;
  barBeats: number;
  beatUnit: number;
  /** All 0–1 (Gate maps to 10–100 %). */
  shape: number;
  density: number;
  /** 0–1 maps to 1–4 octaves. */
  range: number;
  rotate: number;
  gate: number;
  velocity: number;
  accent: number;
  shapes: ArpOrder[];
  level: number;
  mute: boolean;
  solo: boolean;
  /** Drone: its scale ("" none), Rate (0–1) and snap, Note (−1…1) and snap, Filter, Cutoff, Resonance, sends. */
  droneScale: string;
  rate: number;
  rateSnap: RateSnap;
  note: number;
  noteSnap: NoteSnap;
  filter: DroneFilter;
  cutoff: number;
  reso: number;
  /** The instrument's Mix sends, 0–1 of the way from off to 0 dB: A · Reverb, B · Delay. */
  reverb: number;
  delay: number;
  /** Drone: its Mod lines by slider (drone-mod.ts), and whether they show. */
  mods: DroneMods;
  modShow: boolean;
}

export interface VaneState {
  v: 1;
  /** Level is a fader position on a dB scale (Peter, 2026-12-01: "more linear"). Absent in older saves: amplitude. */
  taper: "db";
  lanes: LaneState[];
  /** The selected lane's id (the MiniLab's knobs will follow it). */
  selected: number;
  /** Modulation: ARIA and Place move the sliders around where they are set (mod.ts). */
  mod: ModState;
  /** The Catcher and its Harvest arp (catcher.ts). */
  catcher: CatcherState;
}

/** The Harvest arp: plays the latest catch on an instrument of its own (Peter: "selectable"). */
export interface HarvestState {
  on: boolean;
  target: string | null;
  interval: number;
  /** 0–1, as a lane's (Shape over the four orders; Range 1–4 octaves; Gate 10–100 %). */
  shape: number;
  range: number;
  gate: number;
  /** A fader, as a lane's Level (dB). */
  level: number;
}
export interface CatcherState extends CatcherSettings {
  /** 0–1: the Harvest plays a catch until the next one, for at most 1–8 bars. */
  hold: number;
  /** Silent: the lanes play for the Catcher only, so only the catches are heard. */
  silent: boolean;
  harvest: HarvestState;
}
export const DEFAULT_HARVEST: HarvestState = {
  on: true,
  target: null,
  interval: 8,
  shape: 1 / 3,
  range: 0,
  gate: 0.65,
  level: 0.9,
};
export const DEFAULT_CATCHER_STATE: CatcherState = {
  ...DEFAULT_CATCHER,
  hold: 3 / 7,
  silent: false,
  harvest: DEFAULT_HARVEST,
};
export const holdBars = (h: number) => 1 + Math.round(Math.max(0, Math.min(1, h)) * 7);

export function sanitizeCatcher(raw: unknown): CatcherState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CATCHER_STATE;
  const k = (r.kinds && typeof r.kinds === "object" ? r.kinds : {}) as Record<string, unknown>;
  const hv = (r.harvest && typeof r.harvest === "object" ? r.harvest : {}) as Record<
    string,
    unknown
  >;
  const kinds = { ...d.kinds };
  for (const { id } of CHORD_KINDS) if (typeof k[id] === "boolean") kinds[id] = k[id] as boolean;
  const dh = DEFAULT_HARVEST;
  return {
    kinds,
    window: num(r.window, 0, 1, d.window),
    strict: num(r.strict, 0, 1, d.strict),
    rarity: num(r.rarity, 0, 1, d.rarity),
    hold: num(r.hold, 0, 1, d.hold),
    silent: r.silent === true,
    harvest: {
      on: hv.on !== false,
      target: typeof hv.target === "string" && hv.target ? hv.target.slice(0, 64) : null,
      interval:
        LANE_RATES.find((x) => Math.abs(x.value - Number(hv.interval)) < 1e-6)?.value ??
        dh.interval,
      shape: num(hv.shape, 0, 1, dh.shape),
      range: num(hv.range, 0, 1, dh.range),
      gate: num(hv.gate, 0, 1, dh.gate),
      level: num(hv.level, 0, 1, dh.level),
    },
  };
}

/** What the Harvest's ArpLane reads: the catch's notes, played as a lane would. */
export function harvestSettings(
  h: HarvestState,
  notes: readonly number[],
): Partial<ArpLaneSettings> {
  return {
    notes: [...notes],
    interval: h.interval,
    shape: h.shape,
    shapes: [...LANE_SHAPES],
    density: 1,
    range: 1 + h.range * 3,
    rotate: 0,
    gate: 10 + h.gate * 90,
    velocity: 0.75,
    accent: 0.25,
    barBeats: 4,
    beatUnit: 4,
  };
}

export { SLIDERS, type SliderKey } from "./sliders";

export function defaultLane(id: number, target: string | null = null): LaneState {
  return {
    id,
    kind: "arp",
    name: "",
    target,
    source: "chord",
    root: 0,
    octave: 4,
    chord: "major",
    scale: "major",
    keysFrom: null,
    hold: true,
    interval: 8,
    clock: null,
    barBeats: 4,
    beatUnit: 4,
    shape: 0,
    density: 1,
    range: 0,
    rotate: 0,
    gate: 0.65,
    velocity: 0.72,
    accent: 0.3,
    shapes: [...LANE_SHAPES],
    level: 0.9,
    mute: false,
    solo: false,
    ...DRONE_DEFAULTS,
  };
}

/** A new Drone: C2, no scale, every 1/8, a low-pass. */
export const DRONE_DEFAULTS = {
  droneScale: "",
  rate: 1 / 3,
  rateSnap: "straight" as RateSnap,
  note: 0,
  noteSnap: "scale" as NoteSnap,
  filter: "lp" as DroneFilter,
  cutoff: 0.55,
  reso: 0.2,
  reverb: 0.75,
  delay: 0.6,
  mods: {} as DroneMods,
  modShow: true,
};
export function defaultDrone(id: number, target: string | null = null): LaneState {
  return { ...defaultLane(id, target), kind: "drone", octave: 2, gate: 0.5, ...DRONE_DEFAULTS };
}

export function defaultState(): VaneState {
  return {
    v: 1,
    taper: "db",
    lanes: [defaultLane(1)],
    selected: 1,
    mod: DEFAULT_MOD,
    catcher: DEFAULT_CATCHER_STATE,
  };
}

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
const int = (v: unknown, lo: number, hi: number, d: number) => Math.round(num(v, lo, hi, d));

function sanitizeLane(raw: unknown, fallbackId: number): LaneState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = defaultLane(fallbackId);
  const interval =
    LANE_RATES.find((x) => Math.abs(x.value - Number(r.interval)) < 1e-6)?.value ?? d.interval;
  const shapes = Array.isArray(r.shapes)
    ? r.shapes.filter((o): o is ArpOrder => LANE_SHAPE_ORDERS.includes(o as ArpOrder)).slice(0, 4)
    : [];
  return {
    id: int(r.id, 1, 9999, fallbackId),
    kind: r.kind === "drone" ? "drone" : "arp",
    name: typeof r.name === "string" ? cleanName(r.name) : "",
    target: typeof r.target === "string" && r.target ? r.target.slice(0, 64) : null,
    source: r.source === "scale" || r.source === "keys" ? r.source : "chord",
    root: int(r.root, 0, 11, d.root),
    octave: int(r.octave, OCTAVE_MIN, OCTAVE_MAX, d.octave),
    chord: CHORD_LIBRARY.some((c) => c.id === r.chord) ? (r.chord as string) : d.chord,
    scale: SCALES.some((s) => s.id === r.scale) ? (r.scale as string) : d.scale,
    keysFrom: typeof r.keysFrom === "string" && r.keysFrom ? r.keysFrom.slice(0, 64) : null,
    hold: r.hold !== false,
    interval,
    clock: r.kind !== "drone" && isHitVoice(r.clock) ? r.clock : null,
    barBeats: int(r.barBeats, 1, LANE_MAX_BAR_BEATS, d.barBeats),
    beatUnit: LANE_BEAT_UNITS.includes(r.beatUnit as number) ? (r.beatUnit as number) : d.beatUnit,
    shape: num(r.shape, 0, 1, d.shape),
    density: num(r.density, 0, 1, d.density),
    range: num(r.range, 0, 1, d.range),
    rotate: num(r.rotate, 0, 1, d.rotate),
    gate: num(r.gate, 0, 1, d.gate),
    velocity: num(r.velocity, 0, 1, d.velocity),
    accent: num(r.accent, 0, 1, d.accent),
    shapes: shapes.length >= 2 ? shapes : [...LANE_SHAPES],
    level: num(r.level, 0, 1, d.level),
    mute: r.mute === true,
    solo: r.solo === true,
    droneScale: SCALES.some((x) => x.id === r.droneScale) ? (r.droneScale as string) : "",
    rate: num(r.rate, 0, 1, DRONE_DEFAULTS.rate),
    rateSnap: RATE_SNAPS.some((x) => x.id === r.rateSnap) ? (r.rateSnap as RateSnap) : "straight",
    note: num(r.note, -1, 1, 0),
    noteSnap: r.noteSnap === "chromatic" ? "chromatic" : "scale",
    filter: DRONE_FILTERS.some((x) => x.id === r.filter)
      ? (r.filter as DroneFilter)
      : DRONE_DEFAULTS.filter,
    cutoff: num(r.cutoff, 0, 1, DRONE_DEFAULTS.cutoff),
    reso: num(r.reso, 0, 1, DRONE_DEFAULTS.reso),
    reverb: num(r.reverb, 0, 1, DRONE_DEFAULTS.reverb),
    delay: num(r.delay, 0, 1, DRONE_DEFAULTS.delay),
    mods: sanitizeDroneMods(r.mods),
    modShow: r.modShow !== false,
  };
}

/** Any input in, a usable state out (old saves load; unknown fields dropped). */
export function sanitizeState(raw: unknown): VaneState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(r.lanes) ? r.lanes.slice(0, MAX_LANES) : [];
  const lanes: LaneState[] = [];
  for (const [i, l] of list.entries()) {
    const lane = sanitizeLane(l, i + 1);
    while (lanes.some((x) => x.id === lane.id)) lane.id += 1;
    lanes.push(lane);
  }
  if (!lanes.length) return defaultState();
  // A save from before the dB Level: its Level was an amplitude; keep the same loudness.
  if (r.taper !== "db") for (const l of lanes) l.level = faderFromGain(l.level);
  const selected = lanes.some((l) => l.id === r.selected) ? (r.selected as number) : lanes[0].id;
  return {
    v: 1,
    taper: "db",
    lanes,
    selected,
    mod: sanitizeMod(r.mod),
    catcher: sanitizeCatcher(r.catcher),
  };
}

export const NAME_MAX = 24;
/** A lane name as kept: one line, trimmed, at most NAME_MAX characters. */
export const cleanName = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
/** What a lane is called: its name, or "Lane n" by its place. */
export function laneLabel(state: VaneState, l: LaneState): string {
  return l.name || `Lane ${state.lanes.indexOf(l) + 1}`;
}

/** A copy of the state with one lane changed. */
export function patchLane(state: VaneState, id: number, patch: Partial<LaneState>): VaneState {
  return { ...state, lanes: state.lanes.map((l) => (l.id === id ? { ...l, ...patch, id } : l)) };
}

/** Add a Drone lane (null at four lanes), playing `target` (its own instrument). */
export function addDroneLane(state: VaneState, target: string | null): VaneState | null {
  if (state.lanes.length >= MAX_LANES) return null;
  const id = Math.max(0, ...state.lanes.map((l) => l.id)) + 1;
  return { ...state, lanes: [...state.lanes, defaultDrone(id, target)], selected: id };
}

/** Add a lane: a copy of the selected one (so it starts from something that plays). Null at four lanes. */
export function addLane(state: VaneState): VaneState | null {
  if (state.lanes.length >= MAX_LANES) return null;
  const from =
    state.lanes.find((l) => l.id === state.selected) ?? state.lanes[state.lanes.length - 1];
  const id = Math.max(0, ...state.lanes.map((l) => l.id)) + 1;
  const lane: LaneState = from
    ? { ...from, id, name: "", shapes: [...from.shapes], mute: false, solo: false }
    : defaultLane(id);
  return { ...state, lanes: [...state.lanes, lane], selected: id };
}

/**
 * Level as a fader: position 0–1 over LEVEL_RANGE_DB, so each step of travel is the same change in loudness (an
 * amplitude slider bunches all the change into its bottom quarter). 0 is silent; 1 is 0 dB.
 */
export const LEVEL_RANGE_DB = 48;
export function gainFromFader(p: number): number {
  if (p <= 0) return 0;
  return 10 ** ((LEVEL_RANGE_DB * (Math.min(1, p) - 1)) / 20);
}
export function faderFromGain(g: number): number {
  if (g <= 0) return 0;
  return Math.max(0, Math.min(1, 1 + (20 * Math.log10(g)) / LEVEL_RANGE_DB));
}
/** "−6.0 dB", "−∞". */
export function levelText(p: number): string {
  if (p <= 0) return "−∞";
  const db = LEVEL_RANGE_DB * (Math.min(1, p) - 1);
  return `${db < -0.05 ? "−" : ""}${Math.abs(db).toFixed(1)} dB`;
}

/** Clear a lane (Peter, 2026-12-01): its notes, Rate, Time, sliders and Shape stops back to a new lane's; it keeps its
 * instrument, Level, Mute and Solo, and its place in time (a lane never restarts). */
export function clearLane(state: VaneState, id: number): VaneState {
  const l = state.lanes.find((x) => x.id === id);
  if (!l) return state;
  const fresh = l.kind === "drone" ? defaultDrone(id, l.target) : defaultLane(id, l.target);
  return patchLane(state, id, {
    ...fresh,
    name: l.name,
    level: l.level,
    mute: l.mute,
    solo: l.solo,
  });
}

/** Delete a lane. The last one is cleared instead (VANE always has a lane). */
export function removeLane(state: VaneState, id: number): VaneState {
  if (state.lanes.length <= 1) return clearLane(state, id);
  const lanes = state.lanes.filter((l) => l.id !== id);
  return {
    ...state,
    lanes,
    selected: lanes.some((l) => l.id === state.selected) ? state.selected : lanes[0].id,
  };
}

/** The MIDI notes a lane plays from (Keys: the keys given, as played). */
export function lanePool(l: LaneState, keys: readonly number[] = []): number[] {
  if (l.source === "keys")
    return [...new Set(keys.filter((m) => Number.isInteger(m) && m >= 0 && m <= 127))].sort(
      (a, b) => a - b,
    );
  const base = 12 * (l.octave + 1) + l.root;
  const steps =
    l.source === "scale"
      ? (SCALES.find((s) => s.id === l.scale) ?? SCALES[0]).steps
      : getChord(l.chord).intervals;
  return [...new Set(steps.map((s) => base + s).filter((m) => m >= 0 && m <= 127))];
}

/** What the lane's ArpLane reads (the sliders mapped to its ranges). */
export function laneSettings(l: LaneState, keys: readonly number[] = []): Partial<ArpLaneSettings> {
  if (l.kind === "drone")
    return droneLaneSettings(droneNote(l), droneInterval(l.rate, l.rateSnap), l.gate);
  return {
    notes: lanePool(l, keys),
    interval: l.interval,
    shape: l.shape,
    shapes: l.shapes,
    density: l.density,
    range: 1 + l.range * 3,
    rotate: l.rotate,
    gate: 10 + l.gate * 90,
    velocity: l.velocity,
    accent: l.accent,
    barBeats: l.barBeats,
    beatUnit: l.beatUnit,
  };
}

/** Lanes heard: none muted, and with any solo only the soloed ones. */
export function audible(state: VaneState): Set<number> {
  const solo = state.lanes.some((l) => l.solo);
  return new Set(state.lanes.filter((l) => !l.mute && (!solo || l.solo)).map((l) => l.id));
}

export const NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "E♭",
  "E",
  "F",
  "F♯",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
] as const;

/** "Em7", "C major", for readouts. */
/** "C4", "F♯2": a MIDI note by name. */
export const noteName = (m: number) =>
  `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

/** The note a Drone plays now (MIDI). */
export function droneNote(l: LaneState): number {
  const scale = SCALES.find((x) => x.id === l.droneScale)?.steps ?? null;
  return droneMidi(l.root, l.octave, scale, l.note, l.noteSnap);
}

export function poolName(l: LaneState): string {
  if (l.kind === "drone") {
    const sc = SCALES.find((x) => x.id === l.droneScale);
    return `${NOTE_NAMES[l.root]}${sc ? ` ${sc.name}` : ""}`;
  }
  if (l.source === "keys") return "Keys";
  if (l.source === "scale")
    return `${NOTE_NAMES[l.root]} ${(SCALES.find((s) => s.id === l.scale) ?? SCALES[0]).name.toLowerCase()}`;
  return `${NOTE_NAMES[l.root]}${getChord(l.chord).symbol}`;
}

/** Shake's "Next Shape order": the Shape slider to its next stop (after the last, the first). */
export function nextShape(l: LaneState): Partial<LaneState> {
  const n = l.shapes.length;
  if (n < 2) return {};
  const at = Math.round(l.shape * (n - 1));
  return { shape: ((at + 1) % n) / (n - 1) };
}

/** Shake's "Rotate a step": the lane starts one note later in its pool (round the end, to the start). */
export function rotateStep(l: LaneState): Partial<LaneState> {
  const n = lanePool(l).length * Math.round(1 + l.range * 3);
  if (n < 2) return {};
  const at = Math.round(l.rotate * n);
  return { rotate: ((at + 1) % n) / n };
}
