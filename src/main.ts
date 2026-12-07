import {
  type LatLon,
  field,
  latLonText,
  placeOffsetText,
  placeSound,
  readLatLon,
} from "@netcomposer/meridian";
/**
 * VANE / ARP: the Studio's arp module (Peter, 2026-12-01). Up to four lanes, each an arp that never restarts, played
 * into the instrument it picks, on the Studio clock. It makes no sound itself.
 *
 * Look (spec, Look): ASTRID's greys, Indigo used sparingly (the name, the lanes' bar lines, Level). Swiss: one grid,
 * hairlines, quiet type, nothing decorative. Rate and Time are dropdowns; the seven sliders shade light to dark.
 */
import { createTicker, sharedNow } from "@netcomposer/nc-clock";
import {
  ARP_PATTERNS,
  type ArpOrder,
  CHORD_CATEGORIES,
  CHORD_LIBRARY,
  type ControlEvent,
  DRUM_VOICES,
  type GlobalLfos,
  HitTrack,
  type HitVoice,
  LANE_SHAPES,
  LANE_SHAPE_ORDERS,
  hitSourceVoice,
  hitVoiceLabel,
  lfoRange,
  lfoSummary,
  lfoValue,
  sanitizeHitsMessage,
} from "@netcomposer/nc-notes";
import { parseSituationMessage } from "@netcomposer/nc-situation";
import {
  type EqGraphControl,
  createSlider,
  paintEqGraph,
  patchEqGraph,
  renderEqGraph,
} from "@netcomposer/nc-ui";
import { type HitShapeHandle, createHitShape } from "@netcomposer/nc-ui/hit-shape";
import {
  CHORD_KINDS,
  type Catch,
  Catcher,
  STRICT_TEXT,
  rarityText,
  strictness,
  windowText,
} from "./catcher";
import { type ClockLike, followClock } from "./clock-follow";
import { AHEAD_S, Driver, type LaneSpec, type Sent, TICK_MS, type TransportLike } from "./driver";
import {
  DELAY_TIMES,
  DRONE_FILTERS,
  RATE_SNAPS,
  cutoffHz,
  delayTimeOf,
  delayTimeText,
  droneInterval,
  droneStepBeats,
  echoesOf,
  filterParams,
  hzText,
  noteMoveText,
  rateText,
  sendDb,
  sendPlace,
  sendText,
} from "./drone";
import {
  DRONE_MOD_KEYS,
  type DroneMod,
  type DroneModKey,
  type DroneSource,
  type DroneSourcesNow,
  PER_NOTE,
  depthText,
  droneOpens,
  droneSourceName,
  droneSourceShort,
  hitShapeText,
  insertModKey,
  lfoUses,
  modBand,
  modOffset,
  setDroneMod,
} from "./drone-mod";
import {
  type DialValues,
  type SeeColors,
  delayWords,
  drawEchoes,
  drawFilter,
  drawInsert,
  drawModSource,
  drawPitch,
  drawRoom,
  filterSentence,
  insertWords,
  pitchSentence,
  sendsSentence,
} from "./drone-see";
import { chainShape, dialToSlider, sliderToDial } from "./inserts";
import { Keys, type PlayedLike } from "./keys";
import {
  laneSentence,
  poolPhrase,
  sliderPicture,
  sliderWord,
  stepInBar,
  stepsPerBar,
} from "./lane-words";
import {
  ARIA_SOURCES,
  type AriaSource,
  DRUM_SOURCES,
  type DrumSource,
  LFO_SOURCES,
  type LfoSource,
  MOD_EVENTS,
  MOD_RESPONSES,
  MOD_SOURCES,
  type ModEvent,
  type ModResponse,
  type ModSource,
  PLACE_SOURCES,
  SOURCE_NAMES,
  type SourceValues,
  ariaValue,
  drumValues,
  drumVoice,
  drumsUsed,
  isDrum,
  isLfo,
  isPlace,
  lfoIndex,
  moved,
  offsets,
  opens,
  placeValues,
  setAmount,
  setShape,
  shapeOf,
  smooth,
} from "./mod";
import {
  LANE_RATES,
  type LaneState,
  MAX_LANES,
  NAME_MAX,
  NOTE_NAMES,
  OCTAVE_MAX,
  OCTAVE_MIN,
  SCALES,
  SLIDERS,
  STORAGE_BASE,
  type SliderKey,
  TIMES,
  type VaneState,
  addDroneLane,
  addLane,
  audible,
  cleanName,
  clearLane,
  defaultLane,
  defaultState,
  droneNote,
  gainFromFader,
  harvestSettings,
  holdBars,
  laneLabel,
  lanePool,
  laneSettings,
  levelText,
  nextShape,
  noteName,
  patchLane,
  poolName,
  removeLane,
  rotateStep,
  sanitizeState,
} from "./state";
import {
  type StudioInsert,
  type StudioInsertDial,
  type StudioNotesTarget,
  studioHost,
  studioInstance,
  studioPlay,
} from "./studio-host";
import "./style.css";

const INSTANCE = studioInstance();
const NN = String(INSTANCE).padStart(2, "0");
const host = studioHost("vane", INSTANCE);
const STORAGE_KEY = host?.storageKey?.(STORAGE_BASE) ?? STORAGE_BASE;
const SOURCE_NAME = `VANE ${INSTANCE}`;

// ------------------------------------------------------------------------------------------------- helpers

type Attrs = Record<string, string | undefined>;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== false) el.append(c);
  return el;
}
function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function select(
  cls: string,
  label: string,
  options: { value: string; label: string; group?: string }[],
  value: string,
  onPick: (v: string) => void,
): HTMLSelectElement {
  const s = h("select", { class: `nc-select ${cls}`, "aria-label": label });
  let group = null as HTMLOptGroupElement | null;
  for (const o of options) {
    const opt = h("option", { value: o.value }, o.label);
    if (o.group && (group as HTMLOptGroupElement | null)?.label !== o.group) {
      group = h("optgroup", { label: o.group });
      s.append(group);
    } else if (!o.group) group = null;
    (group ?? s).append(opt);
  }
  s.value = value;
  s.addEventListener("change", () => onPick(s.value));
  return s;
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
const orderName = (o: ArpOrder) => ARP_PATTERNS.find((p) => p.id === o)?.name ?? o;

// ------------------------------------------------------------------------------------------------- state

function loadState(): VaneState {
  try {
    const text = store()?.getItem(STORAGE_KEY);
    return text ? sanitizeState(JSON.parse(text)) : defaultState();
  } catch {
    return defaultState();
  }
}
let state = loadState();
let saveTimer: number | null = null;
function save(): void {
  if (saveTimer !== null) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    try {
      store()?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* full or blocked */
    }
  }, 200);
}

// ------------------------------------------------------------------------------------------------- engine

const clock: ClockLike | null = host?.clock ?? null;
const source = host?.notesSource?.(SOURCE_NAME) ?? null;
const STOPPED: TransportLike = {
  running: false,
  startTime: null,
  beatAt: () => 0,
  timeAt: () => 0,
};
const transport = (): TransportLike => clock?.transport ?? STOPPED;
/**
 * PETRA's hits (the Studio's hits bus; Peter, 2026-12-03): a lane whose Rate is "on each PETRA hit" steps on them.
 * `hitsKnownTo`: the drum has told every hit before this beat (its `to`), so a lane never steps past what is known.
 */
const hits = new HitTrack();
let hitsKnownTo = Number.NEGATIVE_INFINITY;
let hitsHeard = "";
// Listened to once the page is built: the bus hands over its recent hits at once.
setTimeout(
  () =>
    host?.onHits?.((raw) => {
      const m = sanitizeHitsMessage(raw);
      if (!m) return;
      hits.take(m);
      if (m.kind === "hits-off") hitsKnownTo = m.atBeat ?? Number.NEGATIVE_INFINITY;
      else if (m.to !== undefined) hitsKnownTo = m.to;
      // The drums heard changed: the Rate lists show it.
      const heard = hits
        .heard(transport().running ? transport().beatAt(sharedNow()) : hitsKnownTo)
        .join();
      if (heard !== hitsHeard) {
        hitsHeard = heard;
        for (const o of document.querySelectorAll<HTMLOptionElement>("option[data-hits]"))
          o.textContent = hitRateLabel(o.dataset.hits as HitVoice);
        // The Modulation's drum rows follow what plays.
        if (view === "mod") paintMod();
      }
    }),
  0,
);
/** "Hat closed · 8 / bar" (or "· silent"), for the Rate list. */
function hitRateLabel(voice: HitVoice): string {
  const t = transport();
  const beat = t.running ? t.beatAt(sharedNow()) : hitsKnownTo;
  const n = Number.isFinite(beat) ? hits.perBar(voice, beat) : 0;
  return `${hitVoiceLabel(voice)} · ${n ? `${n} / bar` : "silent"}`;
}

/** A lane PETRA's drums move reads them on this grid (beats): every note on a 1/16, 1/32 or triplet takes its own beat. */
const DRUM_SLICE = 1 / 48;

/** The beat the drums are read at for the lists: now while playing, else where the drum last told. */
function drumBeat(): number {
  const t = transport();
  return t.running ? t.beatAt(sharedNow()) : hitsKnownTo;
}
/** Hits of a drum source in the last 4 beats. */
function drumPerBar(d: DrumSource): number {
  const beat = drumBeat();
  return Number.isFinite(beat) ? hits.perBar(drumVoice(d), beat) : 0;
}
/** Every drum, the ones playing first, then the silent, then Any hit. */
function drumOrder(): DrumSource[] {
  const list = DRUM_SOURCES.filter((d) => d !== "hits:any");
  return [
    ...list.filter((d) => drumPerBar(d) > 0),
    ...list.filter((d) => drumPerBar(d) === 0),
    "hits:any",
  ];
}
/** "Kick · 4 / bar", "Rim · silent". */
function drumListLabel(d: DrumSource): string {
  const n = drumPerBar(d);
  return `${SOURCE_NAMES[d]} · ${n ? `${n} / bar` : "silent"}`;
}
/** The matrix's drum rows: the drums playing now, any drum a row still moves, and Any hit. */
function drumRows(): DrumSource[] {
  const used = new Set(drumsUsed(state.mod));
  return DRUM_SOURCES.filter((d) => d === "hits:any" || used.has(d) || drumPerBar(d) > 0);
}

const driver = new Driver({
  transport,
  now: sharedNow,
  hits: { between: (v, from, to) => hits.between(v, from, to), knownTo: () => hitsKnownTo },
  sink: {
    send: (events, target) => source?.send(events, target),
    off: (reason, atBeat) => source?.off(reason, atBeat),
    restart: () => source?.restart(),
  },
  onSteps: (played, until) => catchFrom(played, until),
});

// ---- the Drone's Mod lines (drone-mod.ts; Peter, 2026-12-02, "VANE — Drone modulation", approved as drawn)

/** The Studio's Global LFOs (null: standalone, or a Studio without them). */
let globalLfos: GlobalLfos | null = (() => {
  try {
    return host?.globalLfos?.() ?? null;
  } catch {
    return null;
  }
})();
host?.onGlobalLfos?.((next) => {
  globalLfos = next;
  for (const o of document.querySelectorAll<HTMLOptionElement>("option[data-lfo]"))
    if (!o.selected) o.textContent = droneSourceName(o.value as DroneSource, globalLfos);
});
/** Shared time (s) as the Studio's AudioContext time, where the Global LFOs' Hz run. */
function audioSeconds(at: number): number {
  const ctx = host?.ctx;
  return ctx ? ctx.currentTime + (at - sharedNow()) : at;
}
function bpmAt(t: TransportLike, beat: number): number {
  const d = t.timeAt(beat + 1) - t.timeAt(beat);
  return d > 0 && Number.isFinite(d) ? 60 / d : 120;
}
/** Where every Mod source is at shared time `at` (on beat `beat`). */
function sourcesAt(beat: number, at: number): DroneSourcesNow {
  return {
    hits: host?.onHits ? hits : null,
    lfos: globalLfos,
    beat,
    seconds: audioSeconds(at),
    bpm: bpmAt(transport(), beat),
    values: sourceValues(),
  };
}
const sourcesNow = (ahead = 0): DroneSourcesNow => {
  const at = sharedNow() + ahead;
  return sourcesAt(transport().beatAt(at), at);
};
/** A Drone as it plays: each slider moved by its Mod line, never past its ends. Note moves in its own units. */
function droneMoved(l: LaneState, at: DroneSourcesNow): LaneState {
  const m = l.mods;
  if (!Object.keys(m).length) return l;
  const mv = (k: DroneModKey, base: number) => (m[k] ? moved(base, modOffset(m[k], at)) : base);
  return {
    ...l,
    rate: mv("rate", l.rate),
    note: m.note ? Math.max(-1, Math.min(1, l.note + modOffset(m.note, at))) : l.note,
    gate: mv("gate", l.gate),
    level: mv("level", l.level),
    cutoff: mv("cutoff", l.cutoff),
    reso: mv("reso", l.reso),
    reverb: mv("reverb", l.reverb),
    delay: mv("delay", l.delay),
  };
}
const perNote = (l: LaneState) => PER_NOTE.some((k) => !!l.mods[k]);
const smoothKeys = (l: LaneState) =>
  Object.keys(l.mods).filter((k) => !(PER_NOTE as readonly string[]).includes(k));

/** The Drones whose Filter, Sends or Inserts the Mod is moving now (by id, as last seen), to set back on Stop. */
const modsLive = new Map<number, LaneState>();
const lastPush = new Map<string, { v: number; at: number }>();
function due(key: string, v: number, gapMs: number, eps: number): boolean {
  const now = performance.now();
  const last = lastPush.get(key);
  if (last && (now - last.at < gapMs || Math.abs(last.v - v) < eps)) return false;
  lastPush.set(key, { v, at: now });
  return true;
}
/** Each tick while the Drone plays: its Filter (a little ahead), Sends and Inserts where the Mod has them now. */
function driveDroneMods(): void {
  const t = transport();
  const running = t.running && driver.playing;
  const seen = new Set<number>();
  for (const l of state.lanes) {
    if (l.kind !== "drone") continue;
    seen.add(l.id);
    const keys = smoothKeys(l);
    if (!running || !l.target || !keys.length) {
      const was = modsLive.get(l.id);
      if (was) {
        modsLive.delete(l.id);
        restoreDrone(was);
      }
      continue;
    }
    modsLive.set(l.id, l);
    if (l.mods.cutoff || l.mods.reso) {
      const at = sharedNow() + AHEAD_S;
      const p = droneMoved(l, sourcesAt(t.beatAt(at), at));
      if (due(`${l.id}|filter`, p.cutoff * 1000 + p.reso, 40, 0.002)) pushFilter(p, t.beatAt(at));
    }
    const now = sourcesNow();
    if (l.mods.reverb || l.mods.delay) {
      const p = droneMoved(l, now);
      if (due(`${l.id}|sends`, p.reverb * 1000 + p.delay, 50, 0.003)) pushSends(p);
    }
    const ins = keys.filter((k) => k.startsWith("ins:"));
    if (ins.length && host?.setMixInsert) {
      const list = insertsOf(l) ?? [];
      for (const k of ins) {
        const line = l.mods[k];
        const d = dialFor(list, k);
        if (!d || d.options?.length) continue;
        const base = line.base ?? dialToSlider(d, d.value);
        const v = moved(base, modOffset(line, now));
        if (!due(`${l.id}|${k}`, v, 50, 0.003)) continue;
        const [ref, key] = k.slice(4).split("|");
        try {
          host.setMixInsert(l.target, ref, key, sliderToDial(d, v));
        } catch {
          // an older Studio
        }
      }
    }
  }
  for (const [id, was] of modsLive)
    if (!seen.has(id)) {
      modsLive.delete(id);
      restoreDrone(was);
    }
}
function dialFor(list: readonly StudioInsert[], k: string): StudioInsertDial | null {
  const [ref, key] = k.slice(4).split("|");
  return list.find((i) => i.ref === ref)?.dials.find((d) => d.key === key) ?? null;
}
/** The Mod stopped moving a Drone: its Filter, Sends and Inserts back where they are set. */
function restoreDrone(l: LaneState): void {
  for (const k of [...lastPush.keys()]) if (k.startsWith(`${l.id}|`)) lastPush.delete(k);
  pushDrone(l);
  if (!l.target || !host?.setMixInsert) return;
  const list = insertsOf(l) ?? [];
  for (const [k, line] of Object.entries(l.mods)) {
    if (!k.startsWith("ins:") || line.base === undefined) continue;
    const d = dialFor(list, k);
    const [ref, key] = k.slice(4).split("|");
    if (d)
      try {
        host.setMixInsert(l.target, ref, key, sliderToDial(d, line.base));
      } catch {
        // an older Studio
      }
  }
}
/** The Global LFOs the Mod lines pick, for the LFO module's "Used by". */
let usesKey = "";
function reportUses(): void {
  if (!host?.reportLfoUse) return;
  const uses = state.lanes.flatMap((l) =>
    l.kind === "drone" ? lfoUses(l.mods, (k) => `${laneLabel(state, l)} · ${modKeyName(k)}`) : [],
  );
  const m = state.mod;
  const to = m.lane === null ? "All lanes" : laneLabel(state, lane(m.lane) ?? state.lanes[0]);
  for (const s of LFO_SOURCES) {
    const row = m.amounts[s];
    const keys = row ? SLIDERS.filter((k) => row[k]) : [];
    if (keys.length)
      uses.push({
        lfo: lfoIndex(s),
        label: `Modulation · ${to} · ${keys.map((k) => k[0].toUpperCase() + k.slice(1)).join(", ")}`,
      });
  }
  const key = JSON.stringify(uses);
  if (key === usesKey) return;
  usesKey = key;
  try {
    host.reportLfoUse(uses);
  } catch {
    // an older Studio
  }
}
const MOD_KEY_NAMES: Record<DroneModKey, string> = {
  rate: "Rate",
  note: "Note",
  gate: "Gate",
  cutoff: "Cutoff",
  reso: "Resonance",
  reverb: "Reverb",
  delay: "Delay",
  level: "Level",
};
function modKeyName(k: string): string {
  if ((DRONE_MOD_KEYS as readonly string[]).includes(k)) return MOD_KEY_NAMES[k as DroneModKey];
  const sel = state.lanes.find((l) => l.id === state.selected);
  const d = sel ? dialFor(insertsOf(sel) ?? [], k) : null;
  return d ? d.label : "Insert";
}

/** The Studio's instances a lane can play (not VANE itself, not layer-only ones). */
function targets(): StudioNotesTarget[] {
  try {
    return (host?.notesTargets?.() ?? []).filter(
      (t) => t.takesNotes && !t.layerOnly && t.instance !== host?.instance,
    );
  } catch {
    return [];
  }
}
/** A new lane plays the first Synth, else the first instrument that takes notes. */
function defaultTarget(): string | null {
  const list = targets();
  return (list.find((t) => t.type === "astrid-synth") ?? list[0])?.instance ?? null;
}

let routed = new Set<string>();
/** Each lane as it plays now: its sliders moved by the modulation (live offsets), never past their ends. */
function syncDriver(): void {
  const heard = audible(state);
  const drumsOn = drumsUsed(state.mod).length > 0;
  // The Global LFOs too (Peter, 2026-12-03: "Moving the interface UI interferes with the modulation timing"): an LFO
  // row is read at each note's beat in the driver, which runs ahead, so a busy page can't stall a sweep.
  const lfosOn =
    !!globalLfos &&
    LFO_SOURCES.some((s) => Object.values(state.mod.amounts[s] ?? {}).some((a) => !!a));
  const specs: LaneSpec[] = state.lanes.map((l) => {
    const off = live.get(l.id);
    const playing = off
      ? {
          ...l,
          ...Object.fromEntries(SLIDERS.map((k) => [k, moved(l[k], off[k] ?? 0)])),
        }
      : l;
    const notes = keys.notes(l.keysFrom, l.hold);
    // PETRA's drums (Peter, 2026-12-03, approved): read at each note's own beat, on top of the live offsets.
    const drums =
      (drumsOn || lfosOn) &&
      l.kind === "arp" &&
      (state.mod.lane === null || state.mod.lane === l.id);
    const slow = liveSlow.get(l.id);
    return {
      id: l.id,
      target: l.target,
      on: heard.has(l.id),
      level: gainFromFader(l.level),
      quiet: state.catcher.silent,
      settings: laneSettings(playing, notes),
      clock: l.kind === "arp" ? l.clock : null,
      ...(drums
        ? {
            slice: DRUM_SLICE,
            modulate: (beat: number) => {
              const d = drumsOn
                ? offsets(state.mod, drumValues(state.mod, hits, beat), "drums")
                : {};
              const f = lfosOn ? offsets(state.mod, lfoValuesAt(beat), "lfo") : {};
              // ARIA and Place as the tick smoothed them; the LFOs and drums at this note's beat.
              const base = lfosOn ? slow : off;
              const p = {
                ...l,
                ...Object.fromEntries(
                  SLIDERS.map((k) => [
                    k,
                    moved(
                      l[k],
                      Math.max(-0.5, Math.min(0.5, (base?.[k] ?? 0) + (f[k] ?? 0) + (d[k] ?? 0))),
                    ),
                  ]),
                ),
              };
              return { settings: laneSettings(p, notes), level: gainFromFader(l.level) };
            },
          }
        : {}),
      ...(l.kind === "drone" && perNote(l)
        ? {
            modulate: (beat: number) => {
              const p = droneMoved(l, sourcesAt(beat, transport().timeAt(beat)));
              return { settings: laneSettings(p, []), level: gainFromFader(p.level) };
            },
          }
        : {}),
    };
  });
  // The Harvest arp: lane 0, never in the weave, playing the latest catch (catchFrom).
  const hv = state.catcher.harvest;
  specs.push({
    id: HARVEST_ID,
    target: hv.target,
    on: hv.on,
    level: gainFromFader(hv.level),
    settings: harvestSettings(hv, harvestNotes),
  });
  driver.setLanes(specs);
}
/** Keys in: what is held on each instrument (keys.ts). */
const keys = new Keys();
/** Each Keys lane's readout: the notes it plays from now. */
function paintHeld(): void {
  for (const el of openLane.querySelectorAll<HTMLElement>(".vane-held")) {
    const l = state.lanes.find((x) => String(x.id) === el.dataset.lane);
    if (!l) continue;
    const notes = keys.notes(l.keysFrom, l.hold);
    const from = l.keysFrom ? targetName(l.keysFrom) : null;
    el.textContent = notes.length
      ? notes.map(noteName).join(" ")
      : from
        ? `Play keys on ${from}`
        : "Choose an instrument";
    el.dataset.empty = String(!notes.length);
  }
}
function targetName(instance: string): string {
  return targets().find((t) => t.instance === instance)?.name ?? instance;
}
// ---- the Catcher and the Harvest arp

/** The Harvest's lane id in the driver (lanes are 1 and up). */
const HARVEST_ID = 0;
const catcher = new Catcher();
/** What the Harvest plays now (the latest catch's notes) and until when (its catch + Hold bars). */
let harvestNotes: number[] = [];
let harvestUntil = Number.NEGATIVE_INFINITY;
let lastUntil = Number.NEGATIVE_INFINITY;
let catchesSeen = 0;
/** After each pump: the Catcher hears what the lanes played; a catch goes to the Harvest. */
function catchFrom(played: readonly Sent[], until: number): void {
  // Play from elsewhere: start listening afresh.
  const first = played.reduce((m, p) => Math.min(m, p.beat), until);
  if (until < lastUntil - 1e-6 || first < lastUntil - 4) catcher.reset(first);
  lastUntil = until;
  catcher.feed(played.filter((p) => p.lane !== HARVEST_ID));
  const found = catcher.scan(until, state.catcher);
  let change = false;
  const latest = found.at(-1);
  if (latest) {
    harvestNotes = latest.notes;
    harvestUntil = latest.beat + holdBars(state.catcher.hold) * 4;
    change = true;
  } else if (harvestNotes.length && until > harvestUntil) {
    harvestNotes = [];
    change = true;
  }
  if (change) syncDriver();
}

/** Live slider offsets per lane (smoothed toward the modulation's target). */
const live = new Map<number, Partial<Record<SliderKey, number>>>();
/** ARIA's and Place's part of `live`, as smoothed or held (the Global LFOs' part is added as it is). */
const liveSlow = new Map<number, Partial<Record<SliderKey, number>>>();
/** Tell the bus which instruments VANE plays, and the driver what each lane is. */
function sync(): void {
  syncDriver();
  const want = new Set(
    [...state.lanes.map((l) => l.target), state.catcher.harvest.target].filter(
      (t): t is string => !!t,
    ),
  );
  for (const t of want) if (!routed.has(t)) source?.setTarget(t, { role: "chord", on: true });
  for (const t of routed) if (!want.has(t)) source?.removeTarget(t);
  routed = want;
}

function apply(next: VaneState, rebuild = true): void {
  state = next;
  save();
  sync();
  reportUses();
  syncKeysRoute();
  if (rebuild) paint();
  else if (view === "lanes") {
    refreshOpen();
    refreshDroneLines();
  }
}
/** A Drone slider moved: its section lines and top line follow (the panel itself stays). */
function refreshDroneLines(): void {
  const l = state.lanes.find((x) => x.id === state.selected);
  if (!l || l.kind !== "drone" || detail.hidden) return;
  for (const spec of droneSpecs(l)) updateSection(detail, spec);
  refreshSeeWords(l);
  const sub = detail.querySelector(".vane-lane-head-sub");
  const text = droneHeadSub(l);
  if (sub && sub.textContent !== text) sub.textContent = text;
}
const lane = (id: number) => state.lanes.find((l) => l.id === id)!;
const setLane = (id: number, patch: Partial<LaneState>, rebuild = true) =>
  apply(patchLane(state, id, patch), rebuild);

// First run in a Studio: the first lane plays the Synth.
if (host && state.lanes.length === 1 && !state.lanes[0].target) {
  const t = defaultTarget();
  if (t) state = patchLane(state, state.lanes[0].id, { target: t });
}
// The Harvest plays the Synth until another instrument is chosen.
if (host && !state.catcher.harvest.target) {
  const t = defaultTarget();
  if (t)
    state = {
      ...state,
      catcher: { ...state.catcher, harvest: { ...state.catcher.harvest, target: t } },
    };
}

// ------------------------------------------------------------------------------------------------- page

const app = document.getElementById("app") as HTMLElement;
app.classList.add("nc", "nc-page");

type View = "lanes" | "catch" | "mod";
let view: View = "lanes";
const viewButtons = new Map<View, HTMLButtonElement>();
function viewButton(v: View, label: string): HTMLButtonElement {
  const b = h("button", { class: "vane-view", type: "button", "data-vane-view": v }, label);
  b.addEventListener("click", () => {
    view = v;
    syncWants();
    paint();
  });
  viewButtons.set(v, b);
  return b;
}
const addButton = h(
  "button",
  { class: "nc-page-action", type: "button", "data-vane": "add" },
  "Add lane",
);
// Add lane: an Arp or a Drone (Peter, 2026-12-02), from a small menu under the button.
const addMenu = h("div", { class: "vane-add-menu", role: "menu", hidden: "" });
function addItem(id: string, title: string, sub: string, run: () => void): HTMLButtonElement {
  const b = h(
    "button",
    { class: "vane-add-item", type: "button", role: "menuitem", "data-vane": id },
    h("span", { class: "vane-add-title" }, title),
    h("span", { class: "vane-sub" }, sub),
  );
  b.addEventListener("click", () => {
    addMenu.hidden = true;
    run();
  });
  return b;
}
addMenu.append(
  addItem("add-arp", "Arp", "A chord, scale or keys, in a shape", () => {
    const next = addLane(state);
    if (next) apply(next);
  }),
  addItem("add-drone", "Drone", "One note, a pulse; filter and sends", () => addDrone()),
);
addButton.setAttribute("aria-haspopup", "menu");
addButton.textContent = "Add lane ▾";
addButton.addEventListener("click", () => {
  addMenu.hidden = !addMenu.hidden;
});
document.addEventListener("pointerdown", (e) => {
  if (!addMenu.hidden && !addMenu.contains(e.target as Node) && e.target !== addButton)
    addMenu.hidden = true;
});
/** A new Drone gets its own new Synth when the Studio can add one (Peter: "a separate instrument channel for every Drone"). */
function addDrone(): void {
  if (state.lanes.length >= MAX_LANES) return;
  const made = newSynth();
  const next = addDroneLane(state, made ?? defaultTarget());
  if (next) {
    apply(next);
    pushSends(lane(next.selected));
  }
}
function newSynth(): string | null {
  try {
    return host?.addInstrument?.({ v: 1, type: "astrid-synth" }) ?? null;
  } catch {
    return null;
  }
}
const header = h(
  "header",
  { class: "nc-page-hd" },
  h(
    "div",
    {},
    h(
      "h1",
      { class: "nc-page-title" },
      h("span", { class: "vane-brand" }, "VANE"),
      " ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ARP ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ",
      h("span", { class: "nc-mono" }, NN),
    ),
    h("p", { class: "nc-page-sub" }, "A TRIKI instrument."),
  ),
  h(
    "div",
    { class: "nc-page-actions vane-actions" },
    h(
      "nav",
      { class: "vane-views", "aria-label": "Views" },
      viewButton("lanes", "Lanes"),
      viewButton("catch", "Catcher"),
      viewButton("mod", "Modulation"),
    ),
    h("div", { class: "vane-add" }, addButton, addMenu),
  ),
);

/** VANE's own Play (Peter, 2026-12-01, "like CALLIOPE"): plays VANE's lanes alone; the Studio's Play plays everyone. */
const ownPlayButton = h("button", {
  class: "nc-btn vane-own-play",
  type: "button",
  "data-vane": "own-play",
});
ownPlayButton.addEventListener("click", () => ownPlay());
const statusLine = h("span", { class: "vane-status", role: "status" });
const transportRow = h("div", { class: "vane-transport" }, ownPlayButton, statusLine);
const weave = h("section", { class: "vane-weave", "aria-label": "The weave" });
const table = h("section", { class: "vane-lanes", "aria-label": "Lanes" });
const detail = h("section", { class: "vane-detail", "aria-label": "Selected lane" });
const openLane = h("section", {
  class: "vane-open",
  "aria-label": "What the selected lane is doing",
});
const footer = h(
  "footer",
  { class: "vane-foot" },
  h("span", {}, "Lanes never restart. A change lands on the next step."),
  h("span", {}, `netcomposer.vane.${NN}`),
);
// The selected lane opens directly above its row (Peter, 2026-12-03: "so the user can see the effect of their
// adjustments above the sliders they are moving … directly above the Lane that is being adjusted"): its panel and its
// Shape line; for the first lane, above the column heads, so they stay on its sliders (placeOpen).
const lanesView = h("div", { class: "vane-lanes-view" }, weave, openLane, detail, table);
const modView = h("div", { class: "vane-mod" });
const catchView = h("div", { class: "vane-catcher" });
app.append(
  header,
  h("main", { class: "nc-page-body vane-body" }, transportRow, lanesView, catchView, modView),
  footer,
);

// ------------------------------------------------------------------------------------------------- lanes

/** A slider's short value: under its slider and in the lanes table ("6/8", "2 oct"). */
function sliderShort(l: LaneState, key: SliderKey, v: number = l[key]): string {
  switch (key) {
    case "shape":
      return shapeReadout(l, v);
    case "density": {
      const per = stepsPerBar(l);
      const hits = Math.round(v * per);
      return hits >= per ? "all" : hits <= 0 ? "silent" : `${hits}/${per}`;
    }
    case "range":
      return `${+(1 + v * 3).toFixed(1)} oct`;
    case "rotate":
      return v <= 0.001 ? "start" : pct(v);
    case "gate":
      return `${Math.round(10 + v * 90)}%`;
    case "velocity":
      return v.toFixed(2);
    case "accent":
      return v <= 0.001 ? "none" : `+${Math.round(v * 100)}%`;
  }
}
/** The kit slider, shaded by its column (slider-ramp-1…7) with its fill drawn up to its value. */
function laneSlider(l: LaneState, key: SliderKey, index: number): HTMLElement {
  const s = createSlider({
    id: `lane-${l.id}-${key}`,
    label: key[0].toUpperCase() + key.slice(1),
    min: 0,
    max: 1,
    step: 0.001,
    value: l[key],
    format: (v) => sliderShort(lane(l.id), key, v),
    onInput: (v) => {
      paintFill(s.el, v);
      setLane(l.id, { [key]: v } as Partial<LaneState>, false);
    },
  });
  s.el.classList.add("vane-slider");
  s.el.style.setProperty("--vane-ramp", `var(--nc-ui-slider-ramp-${index + 1})`);
  paintFill(s.el, l[key]);
  return s.el;
}
function paintFill(el: HTMLElement, v: number): void {
  el.style.setProperty("--vane-p", `${(v * 100).toFixed(2)}%`);
}
function shapeReadout(l: LaneState, v: number): string {
  const pos = v * (l.shapes.length - 1);
  const lo = Math.floor(pos + 1e-9);
  const f = pos - lo;
  if (f < 0.02 || lo >= l.shapes.length - 1)
    return orderName(l.shapes[Math.min(lo, l.shapes.length - 1)]);
  if (f > 0.98) return orderName(l.shapes[lo + 1]);
  return `${orderName(l.shapes[lo])} → ${orderName(l.shapes[lo + 1])}`;
}

/** A lane's tone (1–4) by its place among the lanes (Colour A, Peter 2026-12-03). */
function laneTone(l: LaneState): number {
  return (
    (Math.max(
      0,
      state.lanes.findIndex((x) => x.id === l.id),
    ) %
      4) +
    1
  );
}

/** Where an arp lane plays from, its Rate and Time (Peter, 2026-12-06: in the open lane's own line). */
function arpPickers(l: LaneState, list: StudioNotesTarget[]): HTMLElement[] {
  const plays = list.length
    ? select(
        "vane-plays",
        "Plays",
        [
          { value: "", label: "Nothing" },
          ...list.map((t) => ({ value: t.instance, label: t.name })),
        ],
        l.target ?? "",
        (v) => setLane(l.id, { target: v || null }),
      )
    : h("span", { class: "vane-sub" }, host ? "No instrument" : "Studio only");

  const sourcePick = select(
    "vane-source",
    "Notes",
    [
      { value: "chord", label: "Chord" },
      { value: "scale", label: "Scale" },
      ...(host?.onPlayed ? [{ value: "keys", label: "Keys" }] : []),
    ],
    l.source,
    (v) => {
      const source = v === "scale" || v === "keys" ? v : "chord";
      // Keys: from the lane's own instrument when it has one, else the first Synth.
      const from =
        source === "keys" && !l.keysFrom
          ? (l.target ??
            list.find((t) => t.type === "astrid-synth")?.instance ??
            list[0]?.instance ??
            null)
          : l.keysFrom;
      setLane(l.id, { source, keysFrom: from });
    },
  );
  const fromPick = select(
    "vane-from",
    "Keys from",
    [
      { value: "", label: "No instrument" },
      ...list.map((t) => ({ value: t.instance, label: t.name })),
    ],
    l.keysFrom ?? "",
    (v) => setLane(l.id, { keysFrom: v || null }),
  );
  const holdButton = h(
    "button",
    {
      class: "vane-text-btn vane-hold",
      type: "button",
      "aria-pressed": String(l.hold),
      title: "Hold: the last keys keep playing after you let go",
    },
    "Hold",
  );
  holdButton.addEventListener("click", () => setLane(l.id, { hold: !l.hold }));
  const held = h("span", { class: "vane-held", "data-lane": String(l.id) });
  const rootPick = select(
    "vane-root",
    "Root",
    NOTE_NAMES.map((n, i) => ({ value: String(i), label: n })),
    String(l.root),
    (v) => setLane(l.id, { root: Number(v) }),
  );
  const kindPick =
    l.source === "chord"
      ? select(
          "vane-kind",
          "Chord",
          CHORD_CATEGORIES.flatMap((cat) =>
            CHORD_LIBRARY.filter((c) => c.category === cat).map((c) => ({
              value: c.id,
              label: c.name,
              group: cat,
            })),
          ),
          l.chord,
          (v) => setLane(l.id, { chord: v }),
        )
      : select(
          "vane-kind",
          "Scale",
          SCALES.map((s) => ({ value: s.id, label: s.name })),
          l.scale,
          (v) => setLane(l.id, { scale: v }),
        );
  const octavePick = select(
    "vane-octave",
    "Octave",
    Array.from({ length: OCTAVE_MAX - OCTAVE_MIN + 1 }, (_, i) => ({
      value: String(OCTAVE_MIN + i),
      label: String(OCTAVE_MIN + i),
    })),
    String(l.octave),
    (v) => setLane(l.id, { octave: Number(v) }),
  );
  // Rate: the grid, or "on each PETRA hit" (Peter, 2026-12-03) when the Studio has a hits bus.
  const rate = select(
    "vane-rate",
    "Rate",
    [
      ...LANE_RATES.map((r) => ({ value: String(r.value), label: r.short })),
      ...(host?.onHits || l.clock
        ? [...DRUM_VOICES.map((d) => d.id as HitVoice), "any" as HitVoice].map((v) => ({
            value: `hits:${v}`,
            label: hitRateLabel(v),
            group: "On each PETRA hit",
          }))
        : []),
    ],
    l.clock ? `hits:${l.clock}` : String(l.interval),
    (v) => {
      const drum = hitSourceVoice(v);
      setLane(l.id, drum ? { clock: drum } : { clock: null, interval: Number(v) });
    },
  );
  for (const o of rate.querySelectorAll<HTMLOptionElement>("option")) {
    const drum = hitSourceVoice(o.value);
    if (drum) o.dataset.hits = drum;
  }
  const time = select(
    "vane-time",
    "Time",
    TIMES.map(([b, u]) => ({ value: `${b}/${u}`, label: `${b}/${u}` })),
    `${l.barBeats}/${l.beatUnit}`,
    (v) => {
      const [b, u] = v.split("/").map(Number);
      setLane(l.id, { barBeats: b, beatUnit: u });
    },
  );
  const field = (label: string, ...els: HTMLElement[]) =>
    h("div", { class: "vane-field" }, h("span", { class: "vane-label vane-sub" }, label), ...els);
  return [
    field("Plays", plays),
    field(
      "From",
      ...(l.source === "keys"
        ? [sourcePick, fromPick, holdButton, held]
        : [sourcePick, rootPick, kindPick, octavePick]),
    ),
    field("Rate", rate),
    field("Time", time),
  ];
}
/** A lane's Level, Mute and Solo (the open lane's last column). */
function laneMix(l: LaneState): HTMLElement {
  const level = createSlider({
    id: `lane-${l.id}-level`,
    label: "Level",
    min: 0,
    max: 1,
    step: 0.001,
    value: l.level,
    format: levelText,
    onInput: (v) => {
      paintFill(level.el, v);
      setLane(l.id, { level: v }, false);
    },
  });
  level.el.classList.add("vane-slider", "vane-level");
  paintFill(level.el, l.level);
  return h(
    "div",
    { class: "vane-ctl vane-ctl-mix" },
    h("div", { class: "vane-ctl-head" }, h("span", { class: "vane-label" }, "Level")),
    level.el,
    h("div", { class: "vane-pair" }, ...muteSolo(l)),
  );
}
function muteSolo(l: LaneState): HTMLButtonElement[] {
  const n = state.lanes.indexOf(l) + 1;
  const toggle = (text: string, on: boolean, flip: () => void, label: string) => {
    const b = h(
      "button",
      {
        class: "vane-ms",
        type: "button",
        "aria-pressed": on ? "true" : "false",
        "aria-label": label,
      },
      text,
    );
    b.addEventListener("click", flip);
    return b;
  };
  return [
    toggle("M", l.mute, () => setLane(l.id, { mute: !l.mute }), `Mute lane ${n}`),
    toggle("S", l.solo, () => setLane(l.id, { solo: !l.solo }), `Solo lane ${n}`),
  ];
}
/** The lane's line in the table: where it plays from and how fast. */
function rowSub(l: LaneState): string {
  if (l.kind === "drone") return "Drone";
  const from =
    l.source === "keys"
      ? "Keys"
      : poolPhrase(l)
          .replace(/^the /, "")
          .replace(/^./, (ch) => ch.toUpperCase());
  const rate = l.clock
    ? hitRateLabel(l.clock)
    : (LANE_RATES.find((r) => r.value === l.interval)?.short ?? "");
  return `${from} · ${rate} · ${l.barBeats}/${l.beatUnit}`;
}
/** One value in the lanes table: its picture, small, and its short word, under the open lane's control. */
function rowCell(l: LaneState, k: SliderKey, n: number): HTMLElement {
  return h(
    "div",
    { class: "vane-cell vane-row-cell", "data-key": k },
    picSvg(l, k, n, "vane-row-pic", true),
    h("span", { class: "vane-row-val" }, sliderShort(l, k)),
  );
}
/** A lane's row in place: its values and line follow a slider (the row itself stays). */
function refreshRow(l: LaneState): void {
  const row = table.querySelector<HTMLElement>(`.vane-row[data-lane="${l.id}"]`);
  if (!row) return;
  const n = poolOf(l).length;
  for (const cell of row.querySelectorAll<HTMLElement>(".vane-row-cell")) {
    const k = cell.dataset.key as SliderKey;
    cell.replaceWith(rowCell(l, k, n));
  }
  const sub = row.querySelector(".vane-row-sub");
  if (sub && sub.textContent !== rowSub(l)) sub.textContent = rowSub(l);
  const lv = row.querySelector(".vane-row-level");
  if (lv && lv.textContent !== levelText(l.level)) lv.textContent = levelText(l.level);
}

/**
 * A lane's row (Peter, 2026-12-06: "the tiny lane control adjusters … not aligned with their respective graphic
 * representations above … deeply confusing"; mockup "VANE — the open lane, redesigned", approved "do it"): its name
 * line, then its seven values in the open lane's seven columns, then Level, Mute, Solo. The open lane holds the
 * controls; a click anywhere on a row opens it.
 */
function laneRow(l: LaneState, list: StudioNotesTarget[]): HTMLElement {
  const selected = l.id === state.selected;
  const name = h(
    "button",
    {
      class: "vane-name",
      type: "button",
      "aria-pressed": selected ? "true" : "false",
      title: "Double-click to rename",
    },
    h("span", { class: "vane-swatch", "aria-hidden": "true" }),
    laneLabel(state, l),
  );
  name.addEventListener("dblclick", () => rename(l.id, name));
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      rename(l.id, name);
    }
  });
  const remove = h(
    "button",
    {
      class: "vane-remove",
      type: "button",
      "aria-label": `Remove lane ${state.lanes.indexOf(l) + 1}`,
    },
    "×",
  );
  remove.setAttribute("title", "Delete lane");
  remove.addEventListener("click", () => deleteLane(l.id));
  const n = poolOf(l).length;
  const row = h(
    "div",
    {
      class: "vane-row",
      "data-lane": String(l.id),
      "data-kind": l.kind,
      "data-selected": selected ? "true" : undefined,
      "data-muted": l.mute ? "true" : undefined,
    },
    h(
      "div",
      { class: "vane-cell vane-who" },
      name,
      h(
        "span",
        { class: "vane-plays-to" },
        h("span", { class: "vane-to", "aria-hidden": "true" }),
        l.kind === "drone"
          ? dronePlays(l, list)
          : h(
              "span",
              { class: "vane-row-plays" },
              l.target ? targetName(l.target) : host ? "Plays nothing" : "Studio only",
            ),
      ),
      h("span", { class: "vane-sub vane-row-sub" }, rowSub(l)),
    ),
    ...(l.kind === "drone"
      ? [
          h(
            "div",
            { class: "vane-cell vane-drone-sum" },
            h("span", { class: "vane-sub" }, droneSummary(l)),
          ),
        ]
      : SLIDERS.map((k) => rowCell(l, k, n))),
    h(
      "div",
      { class: "vane-cell vane-mix" },
      h("span", { class: "vane-row-level", "data-vane": "row-level" }, levelText(l.level)),
      h("div", { class: "vane-pair" }, ...muteSolo(l), remove),
    ),
  );
  // Anywhere in the row selects the lane (Peter, 2026-12-01), without rebuilding it under the pointer.
  row.addEventListener("pointerdown", () => selectLane(l.id), true);
  row.addEventListener("focusin", () => selectLane(l.id));
  // Colour A: the lane's tone, and where it plays in that instrument's colour.
  row.style.setProperty("--vane-lane", `var(--vane-tone-${laneTone(l)})`);
  if (l.target)
    row.style.setProperty("--vane-to", `var(--nc-ui-instrument-${l.target.split(/[-#]/)[0]})`);
  return row;
}

/** Select a lane in place: the rows' marks and the strip below follow; the controls stay as they are. */
function selectLane(id: number): void {
  if (state.selected === id) return;
  state = { ...state, selected: id };
  save();
  for (const r of table.querySelectorAll<HTMLElement>(".vane-row")) {
    const on = r.dataset.lane === String(id);
    r.toggleAttribute("data-selected", on);
    r.querySelector(".vane-name")?.setAttribute("aria-pressed", String(on));
  }
  // The lane's row stays where it is on screen as the panel moves to it: the press that selected it lands on it.
  const row = table.querySelector<HTMLElement>(`.vane-row[data-lane="${id}"]`);
  const before = row ? screenTop(row) : undefined;
  paintOpen();
  paintDetail();
  placeOpen();
  syncKeysRoute();
  if (row && before !== undefined) {
    const settle = () => {
      const dy = screenTop(row) - before;
      if (Math.abs(dy) > 0.5) keepInView(dy);
    };
    settle();
    // Again once the Studio has fitted its panel to VANE's new height.
    requestAnimationFrame(() => requestAnimationFrame(settle));
  }
  paintStatus();
}
/** An element's top on the screen: in the Studio's page when VANE is in its panel, else in this page. */
function screenTop(el: HTMLElement): number {
  let top = el.getBoundingClientRect().top;
  try {
    const frame = window.frameElement as HTMLElement | null;
    if (frame) top += frame.getBoundingClientRect().top;
  } catch {
    // not the Studio's page
  }
  return top;
}
/** Scroll by `dy` wherever this page scrolls: its own window, or the Studio's panel around it. */
function keepInView(dy: number): void {
  const se = document.scrollingElement;
  if (se && se.scrollHeight > se.clientHeight + 1) {
    se.scrollTop += dy;
    return;
  }
  try {
    const frame = window.frameElement as HTMLElement | null;
    let el = frame?.parentElement ?? null;
    while (el) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        el.scrollTop += dy;
        return;
      }
      el = el.parentElement;
    }
    const top = frame?.ownerDocument.scrollingElement;
    if (top) top.scrollTop += dy;
  } catch {
    // not the Studio's page
  }
}

/** Rename a lane in place: Enter or leaving keeps it, Escape cancels; empty returns it to "Lane n". */
function rename(id: number, button: HTMLElement): void {
  const l = state.lanes.find((x) => x.id === id);
  if (!l) return;
  const input = h("input", {
    class: "vane-rename",
    type: "text",
    maxlength: String(NAME_MAX),
    "aria-label": "Lane name",
    placeholder: `Lane ${state.lanes.indexOf(l) + 1}`,
  });
  input.value = l.name;
  let done = false;
  const finish = (keep: boolean) => {
    if (done) return;
    done = true;
    if (keep && cleanName(input.value) !== l.name) setLane(id, { name: cleanName(input.value) });
    else paint();
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") finish(true);
    else if (e.key === "Escape") finish(false);
  });
  input.addEventListener("blur", () => finish(true));
  button.replaceWith(input);
  input.focus();
  input.select();
}

/** Clear and Delete keep one step of Undo (shown in the selected lane's strip for a few seconds). */
let undo: { label: string; state: VaneState; timer: number } | null = null;
function withUndo(label: string, next: VaneState): void {
  if (undo) window.clearTimeout(undo.timer);
  undo = {
    label,
    state,
    timer: window.setTimeout(() => {
      undo = null;
      if (view === "lanes") paintDetail();
    }, 8000),
  };
  apply(next);
}
function deleteLane(id: number): void {
  const n = laneLabel(state, lane(id));
  withUndo(state.lanes.length > 1 ? `${n} deleted` : `${n} cleared`, removeLane(state, id));
}
function clearSelected(): void {
  withUndo(`${laneLabel(state, lane(state.selected))} cleared`, clearLane(state, state.selected));
}

function paintTable(): void {
  queueMicrotask(paintHeld);
  const list = targets();
  const head = h(
    "div",
    { class: "vane-head", "aria-hidden": "true" },
    ...SLIDERS.map((k) => h("span", {}, k[0].toUpperCase() + k.slice(1))),
    h("span", {}, "Level · M · S"),
  );
  table.replaceChildren(head, ...state.lanes.map((l) => laneRow(l, list)));
}

/** The selected lane's Shape: the four orders its slider moves through (Peter, 2026-12-01). */
function paintDetail(): void {
  const l = lane(state.selected);
  detail.classList.toggle("vane-detail-drone", l.kind === "drone");
  detail.hidden = l.kind !== "drone";
  if (l.kind === "drone") {
    paintDronePanel(l);
    return;
  }
  // An arp lane's Shape line, Undo, Clear and Delete are in its panel (Lane sections).
  detail.replaceChildren();
}
/** The selected lane's Shape: the four orders its slider moves through (Peter, 2026-12-01). */
function shapeStops(l: LaneState): HTMLElement {
  const picks = [0, 1, 2, 3].map((i) =>
    select(
      "vane-stop",
      `Shape stop ${i + 1}`,
      [
        ...(i >= 2 ? [{ value: "", label: "—" }] : []),
        ...LANE_SHAPE_ORDERS.map((o) => ({ value: o, label: orderName(o) })),
      ],
      l.shapes[i] ?? "",
      (v) => {
        const next = [...l.shapes];
        if (v) next[i] = v as ArpOrder;
        else next.splice(i);
        const clean = next.filter(Boolean);
        setLane(l.id, { shapes: clean.length >= 2 ? clean : l.shapes });
      },
    ),
  );
  return h(
    "div",
    { class: "vane-detail vane-shape-stops" },
    ...picks.flatMap((p, i) =>
      i ? [h("span", { class: "vane-arrow", "aria-hidden": "true" }, "→"), p] : [p],
    ),
    h("span", { class: "vane-sub" }, poolName(l)),
  );
}
// ---- Living lanes (Peter, 2026-12-03: "show what's happening in each so the user feels engaged and encouraged to dig
// deeper"; mockup "VANE — A · Living lanes", approved "Y"; Colour A). Under the table, the selected arp lane: who it
// is and where it plays, its notes on a key strip and a roll (two bars, played left of now, coming right, faint), one
// sentence saying what it does, and the seven sliders as pictures with words. A picture's press goes to its slider.

const SVG_NS = "http://www.w3.org/2000/svg";
function svg(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
/** The open lane's live parts, for the frame loop. */
let open: {
  id: number;
  roll: HTMLCanvasElement;
  now: HTMLElement;
  words: HTMLElement;
  pics: HTMLElement;
} | null = null;
function poolOf(l: LaneState): number[] {
  return lanePool(l, l.source === "keys" ? keys.notes(l.keysFrom, l.hold) : []);
}
function sentenceEl(l: LaneState): HTMLElement {
  const p = h("p", { class: "vane-open-sentence" });
  for (const part of laneSentence(l, poolOf(l).length))
    p.append(
      part.key ? h("span", { class: "vane-open-key", "data-key": part.key }, part.text) : part.text,
    );
  for (const w of p.querySelectorAll<HTMLElement>(".vane-open-key")) {
    w.addEventListener("pointerenter", () => lightKey(w.dataset.key ?? null));
    w.addEventListener("pointerleave", () => lightKey(null));
  }
  return p;
}
/** A slider's picture (lane-words' sliderPicture) as SVG. */
function picSvg(l: LaneState, k: SliderKey, n: number, cls: string, quiet = false): SVGElement {
  const pic = sliderPicture(l, k, n);
  const art = svg("svg", { viewBox: "0 0 120 40", class: cls });
  if (quiet) art.setAttribute("aria-hidden", "true");
  else {
    art.setAttribute("role", "img");
    art.setAttribute("aria-label", pic.label);
  }
  if (pic.path) art.append(svg("path", { d: pic.path, class: "vane-pic-line" }));
  for (const m of pic.marks)
    art.append(
      svg("rect", {
        x: m.x.toFixed(1),
        y: m.y.toFixed(1),
        width: m.w.toFixed(1),
        height: m.h.toFixed(1),
        class: m.on ? "vane-pic-on" : "vane-pic-off",
      }),
    );
  return art;
}
/** The words a control sets, lit in the sentence while you point at it (and the control, at its words). */
function lightKey(key: string | null): void {
  for (const el of openLane.querySelectorAll<HTMLElement>("[data-key]"))
    el.toggleAttribute("data-hot", key !== null && el.dataset.key === key);
}
/** A picture is a handle too: press and drag across it to set its slider. */
function dragPicture(el: HTMLElement, id: number, k: SliderKey): void {
  const setAt = (x: number) => {
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    const input = document.getElementById(`lane-${id}-${k}`) as HTMLInputElement | null;
    if (!input) return;
    input.value = String(Math.min(1, Math.max(0, (x - box.left) / box.width)));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.dataset.drag = "true";
    setAt(e.clientX);
    document.getElementById(`lane-${id}-${k}`)?.focus({ preventScroll: true });
  });
  el.addEventListener("pointermove", (e) => {
    if (el.hasPointerCapture(e.pointerId)) setAt(e.clientX);
  });
  const end = () => delete el.dataset.drag;
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}
/**
 * The open lane's controls (Peter, 2026-12-06, mockup "VANE — the open lane, redesigned"): one column each, its name
 * and knob, its picture, its word, and its own slider right under it; Level, Mute and Solo last.
 */
function controlsEl(l: LaneState): HTMLElement {
  const n = poolOf(l).length;
  return h(
    "div",
    { class: "vane-controls" },
    ...SLIDERS.map((k, i) => {
      const pic = h(
        "div",
        { class: "vane-ctl-pic", "data-vane": `pic-${k}`, "aria-hidden": "true" },
        picSvg(l, k, n, "vane-pic", true),
      );
      dragPicture(pic, l.id, k);
      const col = h(
        "div",
        { class: "vane-ctl", "data-key": k },
        h(
          "div",
          { class: "vane-ctl-head" },
          h("span", { class: "vane-label" }, k[0].toUpperCase() + k.slice(1)),
          h("span", { class: "vane-sub vane-ctl-knob" }, `K${i + 1}`),
        ),
        pic,
        h("span", { class: "vane-open-word" }, sliderWord(l, k, n)),
        laneSlider(l, k, i),
      );
      col.addEventListener("pointerenter", () => lightKey(k));
      col.addEventListener("pointerleave", () => lightKey(null));
      col.addEventListener("focusin", () => lightKey(k));
      col.addEventListener("focusout", () => lightKey(null));
      return col;
    }),
    laneMix(l),
  );
}
/** Put the open lane and its Shape line directly above the selected lane's row (the first: above the table). */
function placeOpen(): void {
  const row = table.querySelector<HTMLElement>(`.vane-row[data-lane="${state.selected}"]`);
  const first = state.lanes[0]?.id === state.selected;
  if (!row || first) {
    if (openLane.nextSibling !== detail || detail.nextSibling !== table)
      table.before(openLane, detail);
    return;
  }
  if (row.previousElementSibling !== detail || detail.previousElementSibling !== openLane)
    row.before(openLane, detail);
}
// ---- Lane sections (Peter, 2026-12-03: "each panel element needs the collapse/expand function, collapsed by default
// but with visual indicators that it is in use (if it is)"; mockup "VANE — lane sections", approved as drawn). A lane's
// panel: one line always shown (name, where it plays, what it's doing; Open all, Clear, Delete), then sections closed
// by default, each a line: ▸, its name, a square (filled in the lane's tone: in use; hollow: not), a one-line summary,
// and in Brass what a Mod line is moving. Open / closed remembered per section kind in this browser.

const SECTIONS_KEY = "netcomposer.vane.sections.v1";
const openSections = ((): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
})();
function saveSections(): void {
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify([...openSections]));
  } catch {
    // private window: open / closed lasts this visit
  }
}
interface SectionSpec {
  kind: string;
  label: string;
  /** In use: set away from its start, or sounding. */
  use: boolean;
  summary: string;
  /** What a Mod line is moving here ("Cutoff moving (LFO 1)"). */
  moving?: string;
  /** A thumbnail of the section's picture on its closed line (A Drone you can see). */
  thumb?: HTMLCanvasElement;
  body: (HTMLElement | null)[];
}
function setSectionOpen(sec: HTMLElement, open: boolean): void {
  const kind = sec.dataset.sec ?? "";
  if (open) openSections.add(kind);
  else openSections.delete(kind);
  const line = sec.querySelector<HTMLElement>(":scope > .vane-sec-line");
  const body = sec.querySelector<HTMLElement>(":scope > .vane-sec-body");
  line?.setAttribute("aria-expanded", String(open));
  const caret = line?.querySelector(".vane-sec-caret");
  if (caret) caret.textContent = open ? "▾" : "▸";
  if (body) body.hidden = !open;
}
function laneSection(spec: SectionSpec): HTMLElement {
  const isOpen = openSections.has(spec.kind);
  const line = h(
    "button",
    {
      class: "vane-sec-line",
      type: "button",
      "aria-expanded": String(isOpen),
      "data-vane": `sec-${spec.kind}`,
    },
    h("span", { class: "vane-sec-caret", "aria-hidden": "true" }, isOpen ? "▾" : "▸"),
    h("span", { class: "vane-label" }, spec.label),
    h("span", {
      class: "vane-sec-mark",
      "aria-hidden": "true",
      "data-on": spec.use ? "true" : undefined,
      "data-moving": spec.moving ? "true" : undefined,
    }),
    ...(spec.thumb ? [spec.thumb] : []),
    h("span", { class: "vane-sec-sum" }, spec.summary),
    h("span", { class: "vane-sec-moving" }, spec.moving ?? ""),
  );
  if (spec.thumb) line.dataset.thumb = "";
  line.setAttribute(
    "aria-label",
    `${spec.label}: ${spec.use ? "in use" : "not in use"}. ${spec.summary}${spec.moving ? `. ${spec.moving}` : ""}`,
  );
  const body = h(
    "div",
    { class: "vane-sec-body", hidden: isOpen ? undefined : "" },
    ...spec.body.filter((b): b is HTMLElement => !!b),
  );
  const sec = h("section", { class: "vane-sec", "data-sec": spec.kind }, line, body);
  line.addEventListener("click", () => {
    setSectionOpen(sec, body.hidden);
    saveSections();
  });
  return sec;
}
/** A section's line, in place: its square and words (a slider moved; the Mix changed Delay B). */
function updateSection(root: HTMLElement, spec: Omit<SectionSpec, "body" | "label">): void {
  const sec = root.querySelector<HTMLElement>(`.vane-sec[data-sec="${spec.kind}"]`);
  if (!sec) return;
  const mark = sec.querySelector<HTMLElement>(".vane-sec-mark");
  mark?.toggleAttribute("data-on", spec.use);
  mark?.toggleAttribute("data-moving", !!spec.moving);
  const sum = sec.querySelector(".vane-sec-sum");
  if (sum && sum.textContent !== spec.summary) sum.textContent = spec.summary;
  const mv = sec.querySelector(".vane-sec-moving");
  if (mv && mv.textContent !== (spec.moving ?? "")) mv.textContent = spec.moving ?? "";
}
/** Undo (while there is one), Clear lane, Delete lane: the end of a lane's line. */
function headActions(l: LaneState): HTMLElement[] {
  return [
    ...(undo
      ? [
          h("span", { class: "vane-sub" }, undo.label),
          textButton("Undo", "undo", () => {
            if (!undo) return;
            const back = undo.state;
            window.clearTimeout(undo.timer);
            undo = null;
            apply(back);
          }),
        ]
      : []),
    textButton("Clear lane", "clear", clearSelected),
    textButton("Delete lane", "delete", () => deleteLane(l.id)),
  ];
}
/** The lane's always-shown line: who it is, where it plays, what it's doing; Open all / Close all, Undo, Clear, Delete. */
function laneHead(l: LaneState, sub: string, extra: HTMLElement[] = []): HTMLElement {
  const panel = () => (l.kind === "drone" ? detail : openLane);
  const all = textButton("Open all", "open-all", () => {
    const secs = [...panel().querySelectorAll<HTMLElement>(".vane-sec")];
    const anyClosed = secs.some((x) => !openSections.has(x.dataset.sec ?? ""));
    for (const x of secs) setSectionOpen(x, anyClosed);
    saveSections();
    all.textContent = anyClosed ? "Close all" : "Open all";
  });
  const kinds = l.kind === "drone" ? DRONE_SECTIONS : ARP_SECTIONS;
  if (kinds.every((k) => openSections.has(k))) all.textContent = "Close all";
  return h(
    "div",
    { class: "vane-lane-head" },
    h(
      "span",
      { class: "vane-open-name" },
      h("span", { class: "vane-swatch", "aria-hidden": "true" }),
      laneLabel(state, l),
    ),
    h("span", { class: "vane-sub vane-lane-head-sub" }, sub),
    h("span", { class: "vane-detail-gap" }),
    all,
    ...extra,
    ...headActions(l),
  );
}
/** An arp lane's line: its name, where it plays and from what, Rate, Time, Shape moves through; Undo, Clear, Delete. */
function arpHead(l: LaneState, now: HTMLElement, shape: HTMLElement): HTMLElement {
  const shapeOpen = openSections.has("arp-shape");
  const toggle = h(
    "button",
    {
      class: "vane-text-btn vane-shape-toggle",
      type: "button",
      "data-vane": "sec-arp-shape",
      "aria-expanded": String(shapeOpen),
    },
    `Shape moves through ${shapeOpen ? "▾" : "▸"}`,
  );
  shape.hidden = !shapeOpen;
  toggle.addEventListener("click", () => {
    const open = shape.hidden;
    shape.hidden = !open;
    if (open) openSections.add("arp-shape");
    else openSections.delete("arp-shape");
    saveSections();
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = `Shape moves through ${open ? "▾" : "▸"}`;
  });
  return h(
    "div",
    { class: "vane-lane-head vane-arp-head" },
    h(
      "span",
      { class: "vane-open-name" },
      h("span", { class: "vane-swatch", "aria-hidden": "true" }),
      laneLabel(state, l),
    ),
    ...arpPickers(l, targets()),
    toggle,
    h("span", { class: "vane-sub vane-lane-head-sub" }, keysHint(l).replace(/^ · /, "")),
    h("span", { class: "vane-detail-gap" }),
    now,
    ...headActions(l),
  );
}
const ARP_SECTIONS = ["arp-notes", "arp-controls", "arp-shape"];
const DRONE_SECTIONS = [
  "drone-pitch",
  "drone-filter",
  "drone-sends",
  "drone-delay",
  "drone-inserts",
];

/** A Modulation source by name ("LFO 1 · Sine", "Energy", "Kick"). */
function sourceLabel(src: string): string {
  if ((LFO_SOURCES as readonly string[]).includes(src))
    return droneSourceName(src as DroneSource, globalLfos);
  return (SOURCE_NAMES as Record<string, string>)[src] ?? src;
}
/** "Density moving (LFO 1)": the sliders VANE's Modulation moves on this lane. */
function arpMoving(l: LaneState): string {
  if (state.mod.lane !== null && state.mod.lane !== l.id) return "";
  const moved = new Map<SliderKey, string[]>();
  for (const [src, row] of Object.entries(state.mod.amounts))
    for (const [k, v] of Object.entries(row ?? {}))
      if (v && Math.abs(v) > 0.001) {
        const list = moved.get(k as SliderKey) ?? [];
        list.push(sourceLabel(src));
        moved.set(k as SliderKey, list);
      }
  if (!moved.size) return "";
  const names = [...moved.keys()].map((k) => k[0].toUpperCase() + k.slice(1));
  const srcs = [...new Set([...moved.values()].flat())];
  return `${names.join(", ")} moving (${srcs.length > 2 ? `${srcs.length} sources` : srcs.join(", ")})`;
}
/** The Drone's Mod lines that move the given keys: "Cutoff moving (LFO 1)". */
function droneMoving(l: LaneState, keys: (k: string) => boolean): string {
  const lines = Object.entries(l.mods).filter(([k, m]) => keys(k) && m.src !== "off");
  if (!lines.length) return "";
  const srcs = [...new Set(lines.map(([, m]) => sourceLabel(m.src)))];
  return `${lines.map(([k]) => modKeyLabel(k)).join(", ")} moving (${srcs.length > 2 ? `${srcs.length} sources` : srcs.join(", ")})`;
}

function arpSpecs(l: LaneState): Omit<SectionSpec, "body" | "label">[] {
  const d = defaultLane(l.id, l.target);
  const n = poolOf(l).length;
  const changed = SLIDERS.some((k) => Math.abs(l[k] - d[k]) > 0.001);
  const shapesChanged = l.shapes.join() !== d.shapes.join() || Math.abs(l.shape - d.shape) > 0.001;
  return [
    {
      kind: "arp-notes",
      use: transport().running && !l.mute,
      summary: laneSentence(l, n)
        .map((p) => p.text)
        .join(""),
    },
    {
      kind: "arp-controls",
      use: changed,
      summary: SLIDERS.map((k) => sliderWord(l, k, n)).join(" · "),
      moving: arpMoving(l),
    },
    {
      kind: "arp-shape",
      use: shapesChanged,
      summary: `${l.shapes.map(orderName).join(" → ")} · on ${shapeReadout(l, l.shape)}`,
    },
  ];
}
/** A Keys lane: where your keys go ("your keys and MIDI play Synth"). */
function keysHint(l: LaneState): string {
  if (l.source !== "keys" || !host?.playKeysOn) return "";
  const to = l.keysFrom ?? l.target;
  return to ? ` · your keys and MIDI play ${targetName(to)}` : " · choose an instrument to play it";
}
function paintOpen(): void {
  const l = lane(state.selected);
  openLane.hidden = l.kind !== "arp";
  if (l.kind !== "arp") {
    open = null;
    openLane.replaceChildren();
    return;
  }
  const roll = h("canvas", {
    class: "vane-open-roll",
    role: "img",
    "aria-label": `${laneLabel(state, l)}: its notes, two bars around now`,
  });
  const now = h("span", { class: "vane-sub vane-open-now", "data-vane": "open-now" });
  const words = h("div", { class: "vane-open-said" }, sentenceEl(l));
  const pics = controlsEl(l);
  const shape = h("div", { class: "vane-shape-panel" }, shapeStops(l));
  openLane.style.setProperty("--vane-lane", `var(--vane-tone-${laneTone(l)})`);
  openLane.replaceChildren(
    arpHead(l, now, shape),
    shape,
    h(
      "div",
      { class: "vane-open-top" },
      roll,
      h(
        "div",
        { class: "vane-open-words" },
        h("span", { class: "vane-label vane-sub" }, "What it's doing"),
        words,
      ),
    ),
    pics,
  );
  open = { id: l.id, roll, now, words, pics };
  queueMicrotask(paintHeld);
}
/** A slider moved (or a Mod, Keys): the sentence, pictures, words and the lane's row follow; sliders and roll stay. */
function refreshOpen(): void {
  for (const l of state.lanes) if (l.kind === "arp") refreshRow(l);
  if (!open) return;
  const l = state.lanes.find((x) => x.id === open?.id);
  if (!l || l.kind !== "arp") return;
  open.words.replaceChildren(sentenceEl(l));
  const n = poolOf(l).length;
  for (const col of open.pics.querySelectorAll<HTMLElement>(".vane-ctl[data-key]")) {
    const k = col.dataset.key as SliderKey;
    col.querySelector(".vane-ctl-pic")?.replaceChildren(picSvg(l, k, n, "vane-pic", true));
    const word = col.querySelector(".vane-open-word");
    const said = sliderWord(l, k, n);
    if (word && word.textContent !== said) word.textContent = said;
  }
}
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let openPreview: { key: string; steps: { beat: number; length: number; note: number }[] } = {
  key: "",
  steps: [],
};
function drawOpen(ts: number): void {
  if (!open || !open.roll.isConnected) return;
  const l = state.lanes.find((x) => x.id === open?.id);
  if (!l) return;
  if (!colors) readColors();
  const c = colors!;
  const cv = open.roll;
  const w = cv.clientWidth;
  const hgt = cv.clientHeight;
  if (!w || !hgt) return;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
  if (cv.height !== Math.round(hgt * dpr)) cv.height = Math.round(hgt * dpr);
  const g = cv.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hgt);
  const t = transport();
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const bar = (l.barBeats * 4) / l.beatUnit;
  const span = bar * 2;
  const from = now - span / 2;
  // Notes: what it sent, and what it will likely play (driver.preview), from the edge of what's sent.
  const place = driver.place(l.id);
  const key = `${driver.sentTo.toFixed(4)}|${place?.steps}|${state.lanes.indexOf(l)}|${JSON.stringify(laneSettings(l))}`;
  if (key !== openPreview.key) {
    const ahead = driver.preview(l.id, now + span / 2) ?? [];
    openPreview = {
      key,
      steps: ahead
        .filter((s) => s.midi !== null)
        .map((s) => ({ beat: s.beat, length: s.lengthBeats, note: s.midi as number })),
    };
  }
  const sent = driver.sent.filter(
    (s) => s.lane === l.id && s.beat + s.length > from && s.beat < from + span,
  );
  const notes = [
    ...sent.map((s) => ({ beat: s.beat, length: s.length, note: s.note })),
    ...openPreview.steps,
  ];
  // Rows: every semitone the lane can play (its pool over its octaves), a note of air either side.
  const pool = poolOf(l);
  const oct = Math.ceil(1 + l.range * 3 - 1e-9);
  const spread = new Set<number>();
  for (let o = 0; o < oct; o++) for (const n of pool) spread.add(n + 12 * o);
  for (const n of notes) spread.add(n.note);
  const lo = (spread.size ? Math.min(...spread) : 60) - 1;
  const hi = (spread.size ? Math.max(...spread) : 72) + 1;
  const rows = hi - lo + 1;
  const rowH = hgt / rows;
  const keyW = 40;
  const x = (b: number) => keyW + ((b - from) / span) * (w - keyW);
  const y = (n: number) => hgt - (n - lo + 1) * rowH;
  const sounding =
    sent.filter((s) => s.beat <= now && s.beat + s.length > now).at(-1) ??
    sent.filter((s) => s.beat <= now).at(-1);
  // key strip and row lines
  g.font = `10px ${getComputedStyle(app).getPropertyValue("--nc-ui-font-readout") || "monospace"}`;
  g.textBaseline = "middle";
  g.textAlign = "right";
  for (let n = lo; n <= hi; n++) {
    const inPool = spread.has(n) && pool.some((p) => (((p - n) % 12) + 12) % 12 === 0);
    const isNow = sounding?.note === n;
    // the lane's notes: a faint wash across; the note sounding: its key filled
    if (isNow || inPool) {
      g.fillStyle = c.wash;
      g.fillRect(keyW, y(n), w - keyW, rowH);
      g.fillStyle = isNow ? c.tones[0] : c.wash;
      g.fillRect(0, y(n), keyW - 2, rowH);
    }
    if (rowH >= 8 && (inPool || n % 12 === 0)) {
      g.fillStyle = isNow ? c.paper : inPool ? c.ink : c.sub;
      g.fillText(noteName(n), keyW - 6, y(n) + rowH / 2);
    }
  }
  // beats and bars
  for (let b = Math.ceil(from); b < from + span; b++) {
    g.fillStyle = Math.abs(b / bar - Math.round(b / bar)) < 1e-6 ? c.sub : c.div;
    g.fillRect(Math.round(x(b)), 0, 1, hgt);
  }
  // the notes: played full, coming faint
  const tone = c.tones[0];
  for (const n of notes) {
    g.globalAlpha = n.beat > now ? 0.3 : 1;
    g.fillStyle = tone;
    g.fillRect(
      x(n.beat),
      y(n.note) + 1,
      Math.max(2, (n.length / span) * (w - keyW) - 1),
      Math.max(2, rowH - 2),
    );
  }
  g.globalAlpha = 1;
  // now, and the note sounding, its box breathing (still with reduced motion)
  g.fillStyle = c.ink;
  g.fillRect(Math.round(x(now)) - 1, 0, 2, hgt);
  if (sounding && t.running) {
    g.strokeStyle = tone;
    g.lineWidth = 2;
    g.globalAlpha = reducedMotion.matches ? 1 : 0.55 + 0.45 * Math.sin(ts / 160);
    const s = Math.max(10, rowH + 6);
    g.strokeRect(x(now) - s / 2, y(sounding.note) + rowH / 2 - s / 2, s, s);
    g.globalAlpha = 1;
  }
  g.textAlign = "left";
  g.textBaseline = "top";
  g.fillStyle = c.sub;
  g.fillText("PLAYED", keyW + 4, 4);
  g.textAlign = "right";
  g.fillText("COMING", w - 4, 4);
  // "Now: E4 · step 6 of 8", when it changes
  const said = sounding
    ? (() => {
        const st = stepInBar(l, sounding.beat);
        return `Now: ${noteName(sounding.note)} · step ${st.n} of ${st.of}`;
      })()
    : t.running
      ? "Now: a rest"
      : "Stopped. Play to hear it; the faint notes are what comes next.";
  if (open.now.textContent !== said) open.now.textContent = said;
}

function textButton(label: string, id: string, onClick: () => void): HTMLButtonElement {
  const b = h("button", { class: "vane-text-btn", type: "button", "data-vane": id }, label);
  b.addEventListener("click", onClick);
  return b;
}

// ------------------------------------------------------------------------------------------------- the Drone lane

const NEW_SYNTH = "__new";
/** A Drone's Plays: the instruments, and a new Synth of its own (Peter, 2026-12-02). */
function dronePlays(l: LaneState, list: StudioNotesTarget[]): HTMLElement {
  if (!host) return h("span", { class: "vane-sub" }, "Studio only");
  return select(
    "vane-plays",
    "Plays",
    [
      { value: "", label: "Nothing" },
      ...list.map((t) => ({ value: t.instance, label: t.name })),
      // Its new Synth, still loading.
      ...(l.target && !list.some((t) => t.instance === l.target)
        ? [{ value: l.target, label: "New Synth (loading)" }]
        : []),
      ...(host.addInstrument ? [{ value: NEW_SYNTH, label: "New Synth for this Drone" }] : []),
    ],
    l.target ?? "",
    (v) => {
      const target = v === NEW_SYNTH ? newSynth() : v || null;
      setLane(l.id, { target });
      pushDrone(lane(l.id));
    },
  );
}
function droneSummary(l: LaneState): string {
  const f = DRONE_FILTERS.find((x) => x.id === l.filter)?.label ?? "";
  const midi = droneNote(l);
  return `${poolName(l)} · ${noteName(midi)} · ${rateText(droneInterval(l.rate, l.rateSnap), l.rateSnap).split(" · ")[0]} · ${f}`;
}

/** The Drone's filter, as its instrument's own knobs (param controls at the beat now; ASTRID applies them as it plays). */
let paramSerial = 0;
function pushFilter(l: LaneState, at?: number): void {
  if (l.kind !== "drone" || !l.target || !source?.sendControls) return;
  const t = transport();
  const beat = at ?? (t.running ? t.beatAt(sharedNow()) : Math.max(0, t.beatAt(sharedNow())));
  const events: ControlEvent[] = filterParams(l.filter, l.cutoff, l.reso).map((p) => ({
    type: "param",
    id: `drone-${l.id}-${++paramSerial}`,
    beat,
    param: p.param,
    value: Math.round(p.value * 10000) / 10000,
  }));
  try {
    source.sendControls(events, l.target);
  } catch {
    // an older Studio: the filter stays as the instrument has it
  }
}
/** The Drone's sends, as its instrument's Mix strip A (Reverb) and B (Delay). */
function pushSends(l: LaneState): void {
  if (l.kind !== "drone" || !l.target) return;
  try {
    host?.setMixSends?.(l.target, { a: sendPlace(l.reverb), b: sendPlace(l.delay) });
  } catch {
    // an older Studio
  }
}
function pushDrone(l: LaneState): void {
  pushFilter(l);
  pushSends(l);
}
const pushDrones = () => {
  for (const l of state.lanes) if (l.kind === "drone") pushDrone(l);
};

function snapToggles<T extends string>(
  items: { id: T; label: string }[],
  on: T,
  pick: (v: T) => void,
  id: string,
): HTMLElement {
  return h(
    "div",
    { class: "vane-snap" },
    h("span", { class: "vane-snap-label" }, "Snap"),
    ...items.map((it) => quietToggle(it.label, it.id === on, `${id}-${it.id}`, () => pick(it.id))),
  );
}

// ---- a Drone slider's Mod line: Source and Depth under it; a grey band (the swing) and a tick (now) on it

interface ModReadout {
  lane: number;
  key: string;
  slider: HTMLElement;
  band: HTMLElement;
  tick: HTMLElement;
  /** Where the slider is set (0–1 on the slider). */
  base: () => number;
  /** The slider's readout for a place. */
  format: (v: number) => string;
  /** Note: its Mod moves in note units (−1…1), half the slider's travel. */
  half?: boolean;
  /** The source's own picture under the slider (a drum's hits, an LFO's wave; A Drone you can see). */
  pic?: HTMLCanvasElement;
}
const modReadouts = new Map<string, ModReadout>();

function modSourceOptions(key: string, picked: DroneSource) {
  const out: { value: string; label: string; group?: string; lfo?: true }[] = [
    { value: "off", label: "Off" },
  ];
  const hasLfos = !!host?.globalLfos;
  for (const s of LFO_SOURCES)
    if (hasLfos || picked === s)
      out.push({
        value: s,
        label: hasLfos
          ? droneSourceName(s, globalLfos)
          : `${droneSourceName(s, null)} (Studio only)`,
        group: "Global · the Studio's",
        lfo: true,
      });
  for (const s of ARIA_SOURCES) out.push({ value: s, label: SOURCE_NAMES[s], group: "ARIA" });
  for (const s of PLACE_SOURCES)
    if (droneOpens(s, key)) out.push({ value: s, label: SOURCE_NAMES[s], group: "Place" });
  // PETRA's drums (Peter, 2026-12-03, approved): the ones playing first, with their hits per bar.
  if (host?.onHits || isDrum(picked))
    for (const d of drumOrder())
      out.push({ value: d, label: drumListLabel(d), group: "PETRA · the drums" });
  return out;
}

/**
 * `slider` with its Mod line under it (or alone, Mod hidden). `base`: where the slider is set; `steps`: Note's scale
 * steps or semitones (Depth snaps to them); Rate's Depth snaps to straight rates (sixths of its travel) unless Free.
 */
function withMod(
  l: LaneState,
  key: string,
  slider: HTMLElement,
  base: () => number,
  format: (v: number) => string,
  opts: { half?: boolean; steps?: number; rateFree?: boolean } = {},
): HTMLElement {
  if (!l.modShow) return slider;
  const id = l.id;
  const line = l.mods[key];
  const band = h("span", { class: "vane-mod-band", "aria-hidden": "true" });
  const tick = h("span", { class: "vane-mod-tick", "aria-hidden": "true" });
  slider.classList.add("vane-mod-host");
  slider.append(band, tick);
  modReadouts.set(key, { lane: id, key, slider, band, tick, base, format, half: opts.half });
  const src = line?.src ?? "off";
  const sel = h("select", {
    class: "nc-select vane-mod-src",
    "aria-label": `${modKeyLabel(key)} modulation source`,
    "data-vane": `mod-${key}`,
  }) as HTMLSelectElement;
  let group: HTMLOptGroupElement | null = null;
  for (const o of modSourceOptions(key, src)) {
    const opt = h("option", { value: o.value }, o.label);
    if (o.lfo) opt.dataset.lfo = "";
    opt.dataset.full = o.label;
    if (o.group && (group as HTMLOptGroupElement | null)?.label !== o.group) {
      group = h("optgroup", { label: o.group });
      sel.append(group);
    } else if (!o.group) group = null;
    (group ?? sel).append(opt);
  }
  sel.value = src;
  sel.toggleAttribute("data-off", src === "off");
  // Closed, the list shows the short name ("Global LFO 3"); open, each with its wave and rate.
  const short = () => {
    const o = sel.selectedOptions[0];
    if (o) o.textContent = droneSourceShort(o.value as DroneSource);
  };
  const full = () => {
    for (const o of sel.options)
      o.textContent =
        o.dataset.lfo !== undefined
          ? droneSourceName(o.value as DroneSource, globalLfos)
          : (o.dataset.full ?? o.textContent);
  };
  short();
  sel.addEventListener("mousedown", full);
  sel.addEventListener("focus", full);
  sel.addEventListener("blur", short);
  sel.addEventListener("change", () => {
    const cur = lane(id);
    const pick = sel.value as DroneSource;
    const fresh = {
      ...(!cur.mods[key] && key.startsWith("ins:") ? { base: base() } : {}),
      ...(!cur.mods[key] && key === "rate" ? { depth: 1 / 6 } : {}),
      ...(!cur.mods[key] && key === "note" && opts.steps ? { depth: 2 / opts.steps } : {}),
    };
    const was = cur.mods[key];
    setLane(id, { mods: setDroneMod(cur.mods, key, { src: pick, ...fresh }) });
    if (pick === "off" && was) restoreDrone({ ...cur, mods: { [key]: was } });
  });
  const depthOut = h(
    "span",
    { class: "vane-mono vane-mod-depth" },
    line ? depthText(key, line, opts.steps) : "—",
  );
  const row = h(
    "div",
    { class: "vane-mod-line" },
    h("span", { class: "vane-mod-label" }, "Mod"),
    sel,
    depthOut,
  );
  if (!line) return h("div", { class: "vane-mod-cell" }, slider, row);
  const snap = (d: number) => {
    if (key === "rate" && !opts.rateFree) return Math.round(d * 6) / 6;
    if (key === "note" && opts.steps) return Math.round(d * opts.steps) / opts.steps;
    return Math.abs(d) < 0.01 ? 0 : d;
  };
  const depth = catchSlider(
    `mod-${id}-${key}-depth`,
    "Depth",
    (line.depth + 1) / 2,
    3,
    () => "",
    (v) => {
      const cur = lane(id);
      const d = snap(v * 2 - 1);
      setLane(id, { mods: setDroneMod(cur.mods, key, { depth: d }) }, false);
      const now = lane(id).mods[key];
      depthOut.textContent = now ? depthText(key, now, opts.steps) : "—";
    },
  );
  depth.classList.add("vane-bipolar", "vane-mod-depth-slider");
  const pic =
    isDrum(line.src) || isLfo(line.src)
      ? h("canvas", { class: "vane-mod-pic", "aria-hidden": "true" })
      : null;
  if (pic) {
    const r = modReadouts.get(key);
    if (r) r.pic = pic;
  }
  if (!isDrum(line.src))
    return h("div", { class: "vane-mod-cell" }, slider, ...(pic ? [pic] : []), row, depth);
  // A drum line: its shape one line under, opening the shape controls in place.
  const v = drumVoice(line.src);
  const shapeKey = `${id}|${key}`;
  const open = droneShapesOpen.has(shapeKey);
  const toggle = h(
    "button",
    {
      type: "button",
      class: "vane-drum-shape-toggle",
      "aria-expanded": String(open),
      "data-vane": `mod-${key}-shape`,
    },
    hitShapeText(line.hit),
  );
  const shape = createHitShape({
    id: `vane-${id}-${key}-hit`,
    shape: line.hit ?? shapeOf(state.mod, v),
    voice: SOURCE_NAMES[line.src],
    onChange: (next) => {
      const cur = lane(id);
      setLane(id, { mods: setDroneMod(cur.mods, key, { hit: next }) }, false);
      toggle.textContent = hitShapeText(next);
    },
  });
  shape.el.hidden = !open;
  toggle.addEventListener("click", () => {
    const now = !droneShapesOpen.has(shapeKey);
    if (now) droneShapesOpen.add(shapeKey);
    else droneShapesOpen.delete(shapeKey);
    shape.el.hidden = !now;
    toggle.setAttribute("aria-expanded", String(now));
  });
  return h(
    "div",
    { class: "vane-mod-cell" },
    slider,
    ...(pic ? [pic] : []),
    row,
    depth,
    toggle,
    shape.el,
  );
}
/** The Drone Mod lines whose drum shape is open (lane|key). */
const droneShapesOpen = new Set<string>();
function modKeyLabel(key: string): string {
  return (DRONE_MOD_KEYS as readonly string[]).includes(key)
    ? MOD_KEY_NAMES[key as DroneModKey]
    : modKeyName(key);
}

/** Each frame: the bands where each Mod line may swing its slider, and (playing) the tick where it is now. */
/** A Mod line's source under its slider: a drum's hits in the bar, or an LFO's wave over a bar; now as a tick. */
function drawModPic(
  cv: HTMLCanvasElement,
  src: DroneSource,
  t: ReturnType<typeof transport>,
): void {
  const beat = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const start = Math.floor(beat / 4) * 4;
  const now = t.running ? (beat - start) / 4 : null;
  const voice = hitSourceVoice(src);
  if (voice) {
    const from = t.running ? start : start - 4;
    const list = hits.between(voice, from, from + 4).map((x) => (x.beat - from) / 4);
    drawModSource(cv, seeColors(), { hits: list, now });
    return;
  }
  if (isLfo(src)) {
    const wave = Array.from({ length: 49 }, (_, i) => lfoValuesAt(start + (i / 48) * 4)[src] ?? 0);
    drawModSource(cv, seeColors(), { wave, now });
  }
}
function paintModBands(withText: boolean): void {
  if (!modReadouts.size) return;
  const t = transport();
  const playing = t.running && driver.playing;
  const now = playing ? sourcesNow() : null;
  for (const r of modReadouts.values()) {
    const l = state.lanes.find((x) => x.id === r.lane);
    const line = l?.mods[r.key];
    const input = r.slider.querySelector<HTMLInputElement>("input[type=range]");
    if (!l || !line || !input || !r.slider.isConnected) {
      r.band.hidden = true;
      r.tick.hidden = true;
      continue;
    }
    const base = r.base();
    if (r.pic) drawModPic(r.pic, line.src, t);
    const scaled: DroneMod = r.half ? { ...line, depth: line.depth / 2 } : line;
    const lfo = isLfo(line.src) ? globalLfos?.lfos[lfoIndex(line.src)] : null;
    const [lo, hi] = modBand(scaled, base, lfo ? lfoRange(lfo) : undefined);
    const inset = 6;
    const w = Math.max(1, input.offsetWidth - inset * 2);
    const x0 = input.offsetLeft + inset;
    const mid = input.offsetTop + input.offsetHeight / 2;
    r.band.hidden = false;
    r.band.style.left = `${x0 + lo * w}px`;
    r.band.style.width = `${Math.max(2, (hi - lo) * w)}px`;
    r.band.style.top = `${mid - 4}px`;
    if (!now) {
      r.tick.hidden = true;
      if (withText) {
        const out = r.slider.querySelector(".nc-readout");
        const text = r.format(base);
        if (out && out.textContent !== text) out.textContent = text;
      }
      continue;
    }
    const off = modOffset(scaled, now);
    const v = Math.max(0, Math.min(1, base + off));
    r.tick.hidden = false;
    r.tick.style.left = `${x0 + v * w - 1}px`;
    r.tick.style.top = `${mid - 7}px`;
    if (withText) {
      const out = r.slider.querySelector(".nc-readout");
      const text = `${r.format(base)} · now ${r.format(v)}`;
      if (out && out.textContent !== text) out.textContent = text;
    }
  }
}

// ---- A Drone you can see (Peter, 2026-12-03: "no visuals, no feedback, nothing beautiful and elegant to help the
// artist understand what they are doing and why they should care"; mockup "VANE — a Drone you can see", approved as
// drawn). Every Drone section opens on a picture of the sound and one sentence of what you'll hear; its closed line
// carries a thumbnail of the picture. Pictures move only while it plays (drawDroneSee); still with reduced motion.

interface SeePart {
  cv: HTMLCanvasElement;
  /** What the picture shows now; a change (or a new size) redraws it. */
  key: () => string;
  draw: (cv: HTMLCanvasElement) => void;
  /** Redrawn every frame while the Drone plays (the pulse, a moving filter). */
  live?: () => boolean;
  last: string;
}
let seeParts: SeePart[] = [];
/** The EQ cards' graphs: re-read and repainted when the EQ's dials change or the card resizes. */
let eqGraphs: { wrap: HTMLElement; key: string; keyNow: () => string; refresh: () => void }[] = [];
const seeWords = new Map<string, HTMLElement>();
function seeColors(): SeeColors {
  if (!colors) readColors();
  const c = colors!;
  return {
    tone: c.tones[0],
    brass: c.brass,
    ink: c.ink,
    sub: c.sub,
    div: c.div,
    wash: c.wash,
    paper: c.paper,
  };
}
function seePart(
  cls: string,
  key: () => string,
  draw: (cv: HTMLCanvasElement) => void,
  live?: () => boolean,
): HTMLCanvasElement {
  const cv = h("canvas", { class: cls, "aria-hidden": "true" });
  seeParts.push({ cv, key, draw, live, last: "" });
  return cv;
}
function drawDroneSee(): void {
  if (detail.hidden) return;
  for (const g of eqGraphs) {
    if (!g.wrap.isConnected || !g.wrap.clientWidth) continue;
    const k = g.keyNow();
    if (k === g.key) continue;
    g.key = k;
    g.refresh();
  }
  if (!seeParts.length) return;
  if (seeParts.some((p) => !p.cv.isConnected))
    seeParts = seeParts.filter((p) => p.cv.isConnected || !p.last);
  for (const part of seeParts) {
    if (!part.cv.isConnected || !part.cv.clientWidth) continue;
    const k = `${part.key()}|${part.cv.clientWidth}x${part.cv.clientHeight}`;
    if (k === part.last && !(part.live?.() && !reducedMotion.matches)) continue;
    part.last = k;
    part.draw(part.cv);
  }
}
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const dbOf = (gain: number) => (gain > 0 ? 20 * Math.log10(gain) : -60);
const dronePlaying = (l: LaneState) => transport().running && driver.playing && !l.mute;

/** Pitch & pulse: the scale as a ladder and two bars of the pulse around now. */
function pitchView(l: LaneState) {
  const sc = SCALES.find((x) => x.id === l.droneScale) ?? null;
  const steps = sc ? [...sc.steps, 12] : Array.from({ length: 13 }, (_, i) => i);
  const base = l.root + 12 * (l.octave + 1);
  const rungsMidi = steps.map((st) => base + st);
  const nearest = (m: number) =>
    rungsMidi.reduce(
      (best, r, i) => (Math.abs(r - m) < Math.abs(rungsMidi[best] - m) ? i : best),
      0,
    );
  const lit = nearest(droneNote(l));
  const line = l.mods.note;
  let reach: [number, number] | null = null;
  if (line) {
    const [a, b] = modBand({ ...line, depth: line.depth / 2 }, (l.note + 1) / 2);
    reach = [
      nearest(droneNote({ ...l, note: a * 2 - 1 })),
      nearest(droneNote({ ...l, note: b * 2 - 1 })),
    ];
  }
  const interval = droneInterval(l.rate, l.rateSnap);
  return { rungs: rungsMidi.map((m) => noteName(m)), lit, reach, interval, sc, step: 4 / interval };
}
function pitchWords(l: LaneState): string {
  const v = pitchView(l);
  const move = noteMoveText(l.note, l.noteSnap, !!l.droneScale);
  const degree = move === "root" ? "the root" : move;
  return pitchSentence(
    noteName(droneNote(l)),
    degree,
    v.sc ? `${NOTE_NAMES[l.root]} ${v.sc.name.toLowerCase()}` : null,
    v.interval,
    Math.round(10 + l.gate * 90),
  );
}
function drawPitchOf(l: LaneState, cv: HTMLCanvasElement, mini = false): void {
  const v = pitchView(l);
  const t = transport();
  const running = dronePlaying(l);
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const span = mini ? 4 : 8;
  const sent = driver.sent
    .filter((x) => x.lane === l.id && x.beat + x.length > now - span / 2)
    .map((x) => ({
      beat: x.beat,
      length: x.length,
      accent: Math.abs(x.beat - Math.round(x.beat)) < 1e-6,
    }));
  const ahead = (driver.preview(l.id, now + span / 2) ?? [])
    .filter((x) => x.midi !== null)
    .map((x) => ({
      beat: x.beat,
      length: x.lengthBeats,
      accent: Math.abs(x.beat - Math.round(x.beat)) < 1e-6,
    }));
  drawPitch(cv, seeColors(), {
    rungs: v.rungs,
    lit: v.lit,
    reach: v.reach,
    notes: [...sent, ...ahead],
    now,
    span,
    step: v.step,
    running,
    mini,
  });
}

/** Filter: where the cutoff is now (with its Mod), its reach. */
function filterView(l: LaneState) {
  const fc = cutoffHz(l.filter, l.cutoff);
  const line = l.mods.cutoff;
  let band: [number, number] | null = null;
  let now: number | null = null;
  let mod: { by: string; to: number; from?: number; drum?: boolean } | null = null;
  if (line && l.filter !== "off") {
    const lfo = isLfo(line.src) ? globalLfos?.lfos[lfoIndex(line.src)] : null;
    const [a, b] = modBand(line, l.cutoff, lfo ? lfoRange(lfo) : undefined);
    band = [cutoffHz(l.filter, a), cutoffHz(l.filter, b)];
    const far = Math.abs(b - l.cutoff) >= Math.abs(a - l.cutoff) ? b : a;
    mod = hitSourceVoice(line.src)
      ? {
          by: sourceLabel(line.src)
            .replace(/^PETRA · /, "")
            .toLowerCase(),
          to: cutoffHz(l.filter, far),
          drum: true,
        }
      : { by: sourceLabel(line.src), from: cutoffHz(l.filter, a), to: cutoffHz(l.filter, b) };
    if (dronePlaying(l))
      now = cutoffHz(l.filter, Math.max(0, Math.min(1, l.cutoff + modOffset(line, sourcesNow()))));
  }
  return { fc, band, now, mod, f0: midiHz(droneNote(l)) };
}
function filterWords(l: LaneState): string {
  const v = filterView(l);
  return filterSentence(l.filter, noteName(droneNote(l)), v.f0, v.fc, l.reso, v.mod);
}
function drawFilterOf(l: LaneState, cv: HTMLCanvasElement, mini = false): void {
  const v = filterView(l);
  drawFilter(cv, seeColors(), {
    filter: l.filter,
    fc: v.fc,
    reso: l.reso,
    f0: v.f0,
    band: v.band,
    now: v.now,
    mini,
  });
}

/** Sends: the room, and how many of the first three echoes you'd hear. */
function heardEchoes(l: LaneState, beats: number, feedback: number): number {
  const step = droneStepBeats(droneInterval(l.rate, l.rateSnap));
  return echoesOf(beats, step, feedback, 3).filter((e) => !e.onNote).length;
}
function sendsWords(l: LaneState): string {
  const d = host?.mixDelay?.() ?? null;
  return sendsSentence(
    sendDb(l.reverb),
    sendDb(l.delay),
    d ? delayWords(delayTimeText(d.beats)) : null,
    d && l.delay > 0.001 ? heardEchoes(l, d.beats, d.feedback) : null,
  );
}
function drawRoomOf(l: LaneState, cv: HTMLCanvasElement, mini = false): void {
  drawRoom(cv, seeColors(), {
    levelDb: dbOf(gainFromFader(l.level)),
    reverbDb: sendDb(l.reverb),
    delayDb: sendDb(l.delay),
    feedback: host?.mixDelay?.()?.feedback ?? 35,
    mini,
  });
}
function drawEchoesOf(l: LaneState, cv: HTMLCanvasElement, mini = false): void {
  const d = host?.mixDelay?.() ?? null;
  if (!d) return;
  const step = droneStepBeats(droneInterval(l.rate, l.rateSnap));
  drawEchoes(cv, seeColors(), { step, echoes: echoesOf(d.beats, step, d.feedback), mini });
}
/** The sentence and the picture, side by side, at the top of a section. */
function seeBlock(kind: string, words: string, pic: HTMLElement): HTMLElement {
  const p = h("p", { class: "vane-see-words", "data-vane": `see-${kind}` }, words);
  seeWords.set(kind, p);
  return h("div", { class: "vane-see" }, p, pic);
}
/** A slider moved: each section's sentence follows (its picture redraws by itself). */
function refreshSeeWords(l: LaneState): void {
  const words: Record<string, () => string> = {
    pitch: () => pitchWords(l),
    filter: () => filterWords(l),
    sends: () => sendsWords(l),
  };
  for (const [kind, f] of Object.entries(words)) {
    const el = seeWords.get(kind);
    const text = f();
    if (el && el.textContent !== text) el.textContent = text;
  }
}
const dialValues = (ins: StudioInsert): DialValues =>
  Object.fromEntries(ins.dials.map((d) => [d.key, d.value]));

/** The Drone's always-shown line: where it plays, its note and rate, the note now. */
function droneHeadSub(l: LaneState): string {
  const rate = rateText(droneInterval(l.rate, l.rateSnap), l.rateSnap).split(" · ")[0];
  return `${l.target ? `Plays ${targetName(l.target)}` : "Plays nothing yet"} · ${poolName(l)} · ${rate} · now ${noteName(droneNote(l))}`;
}
const PITCH_KEYS = new Set(["rate", "note", "gate"]);
const FILTER_KEYS = new Set(["cutoff", "reso"]);
const SEND_KEYS = new Set(["reverb", "delay", "level"]);
/** The Drone's sections as lines: in use, summary, what a Mod line moves (Lane sections, approved). */
function droneSpecs(l: LaneState): Omit<SectionSpec, "body" | "label">[] {
  const rate = rateText(droneInterval(l.rate, l.rateSnap), l.rateSnap).split(" · ")[0];
  const f = DRONE_FILTERS.find((x) => x.id === l.filter);
  const d = host?.mixDelay?.() ?? null;
  const ins = insertsOf(l) ?? [];
  const pitchMoving = droneMoving(l, (k) => PITCH_KEYS.has(k));
  return [
    {
      kind: "drone-pitch",
      use: (transport().running && !l.mute) || !!pitchMoving,
      summary: `${noteName(droneNote(l))} · ${noteMoveText(l.note, l.noteSnap, !!l.droneScale)} · ${rate} · gate ${Math.round(10 + l.gate * 90)}%`,
      moving: pitchMoving,
    },
    {
      kind: "drone-filter",
      use: l.filter !== "off",
      summary:
        l.filter === "off"
          ? "Off"
          : `${f?.label ?? l.filter} · ${hzText(cutoffHz(l.filter, l.cutoff))} · resonance ${Math.round(l.reso * 100)}%`,
      moving: droneMoving(l, (k) => FILTER_KEYS.has(k)),
    },
    {
      kind: "drone-sends",
      use: l.reverb > 0.001 || l.delay > 0.001,
      summary: `Reverb ${sendText(l.reverb)} · Delay ${sendText(l.delay)} · Level ${levelText(l.level)}`,
      moving: droneMoving(l, (k) => SEND_KEYS.has(k)),
    },
    {
      kind: "drone-delay",
      use: !!d && l.delay > 0.001,
      summary: d ? delaySummary(l, d) : "This Studio can't show Delay B's time yet",
    },
    {
      kind: "drone-inserts",
      use: ins.length > 0,
      summary: ins.length
        ? ins.map((x) => x.label).join(" · ")
        : `None on ${l.target ? targetName(l.target) : "its instrument"}`,
      moving: droneMoving(l, (k) => k.startsWith("ins:")),
    },
  ];
}
/** "1/8 dotted · the 2nd echo lands on a note". */
function delaySummary(l: LaneState, d: { beats: number; feedback: number }): string {
  const step = droneStepBeats(droneInterval(l.rate, l.rateSnap));
  const hidden = echoesOf(d.beats, step, d.feedback).findIndex((e) => e.onNote);
  const ord = ["1st", "2nd", "3rd", "4th"];
  return `${delayTimeText(d.beats)} · ${hidden < 0 ? "every echo falls between the notes" : hidden === 0 ? "the echoes land on the notes" : `the ${ord[hidden]} echo lands on a note`}`;
}

function paintDronePanel(l: LaneState): void {
  const id = l.id;
  modReadouts.clear();
  const set = (patch: Partial<LaneState>, rebuild = true) => setLane(id, patch, rebuild);
  const scale = SCALES.find((x) => x.id === l.droneScale);
  const nowNote = h("span", { class: "vane-mono" });
  const paintNow = () => {
    const cur = lane(id);
    nowNote.replaceChildren(
      "Now playing ",
      h("span", { class: "vane-drone-note" }, noteName(droneNote(cur))),
      ` · ${noteMoveText(cur.note, cur.noteSnap, !!cur.droneScale)}`,
    );
  };
  paintNow();
  const rootPick = select(
    "vane-drone-root",
    "Key",
    NOTE_NAMES.map((n, i) => ({ value: String(i), label: n })),
    String(l.root),
    (v) => set({ root: Number(v) }),
  );
  const octPick = select(
    "vane-drone-octave",
    "Octave",
    Array.from({ length: OCTAVE_MAX - OCTAVE_MIN + 1 }, (_, i) => ({
      value: String(OCTAVE_MIN + i),
      label: `Oct ${OCTAVE_MIN + i}`,
    })),
    String(l.octave),
    (v) => set({ octave: Number(v) }),
  );
  const scalePick = select(
    "vane-drone-scale",
    "Scale",
    [{ value: "", label: "No scale" }, ...SCALES.map((x) => ({ value: x.id, label: x.name }))],
    l.droneScale,
    (v) => set({ droneScale: v }),
  );
  const rate = catchSlider(
    "drone-rate",
    "Rate",
    l.rate,
    0,
    (v) => rateText(droneInterval(v, lane(id).rateSnap), lane(id).rateSnap),
    (v) => {
      set({ rate: v }, false);
      refreshDelayTime();
    },
  );
  const note = catchSlider(
    "drone-note",
    "Note",
    (l.note + 1) / 2,
    2,
    (v) => {
      const cur = lane(id);
      return `${noteMoveText(v * 2 - 1, cur.noteSnap, !!cur.droneScale)} · ${noteName(droneNote({ ...cur, note: v * 2 - 1 }))}`;
    },
    (v) => {
      set({ note: Math.abs(v - 0.5) < 0.01 ? 0 : v * 2 - 1 }, false);
      paintNow();
    },
  );
  note.classList.add("vane-bipolar");
  const gate = catchSlider(
    "drone-gate",
    "Gate",
    l.gate,
    3,
    (v) => `${Math.round(10 + v * 90)}%`,
    (v) => set({ gate: v }, false),
  );
  const cutoff = catchSlider(
    "drone-cutoff",
    "Cutoff",
    l.cutoff,
    4,
    (v) => (lane(id).filter === "off" ? "open" : hzText(cutoffHz(lane(id).filter, v))),
    (v) => {
      set({ cutoff: v }, false);
      pushFilter(lane(id));
    },
  );
  const reso = catchSlider(
    "drone-reso",
    "Resonance",
    l.reso,
    5,
    (v) =>
      lane(id).filter === "hp" || lane(id).filter === "off" ? "—" : `${Math.round(v * 100)}%`,
    (v) => {
      set({ reso: v }, false);
      pushFilter(lane(id));
    },
  );
  const reverb = catchSlider("drone-reverb", "Reverb · A", l.reverb, 5, sendText, (v) => {
    set({ reverb: v }, false);
    pushSends(lane(id));
  });
  const delay = catchSlider("drone-delay", "Delay · B", l.delay, 6, sendText, (v) => {
    set({ delay: v }, false);
    pushSends(lane(id));
  });
  const level = catchSlider("drone-level", "Level", l.level, 6, levelText, (v) => {
    set({ level: v }, false);
    const row = table.querySelector(`.vane-row[data-lane="${id}"] .vane-row-level`);
    if (row) row.textContent = levelText(v);
  });
  level.classList.add("vane-level");
  const rateShort = (v: number) => {
    const snap = lane(id).rateSnap;
    return rateText(droneInterval(v, snap), snap).split(" · ")[0];
  };
  const noteShort = (v: number) => noteName(droneNote({ ...lane(id), note: v * 2 - 1 }));
  const cutText = (v: number) =>
    lane(id).filter === "off" ? "open" : hzText(cutoffHz(lane(id).filter, v));
  const scaleSteps = l.noteSnap === "scale" && l.droneScale ? 7 : 12;
  const modded = Object.keys(l.mods).length;
  const modToggle = h(
    "span",
    { class: "vane-mod-show" },
    h("span", { class: "vane-label vane-sub" }, "Mod"),
    quietToggle("Show", l.modShow, "mod-show", () => set({ modShow: true })),
    quietToggle("Hide", !l.modShow, "mod-hide", () => set({ modShow: false })),
    h("span", { class: "vane-sub vane-mod-count" }, modded ? `${modded} moving` : "none moving"),
  );
  const target = l.target ? targetName(l.target) : null;
  const canSend = !!host?.setMixSends;
  const canFilter = !!source?.sendControls && !!l.target && /^astrid-synth/.test(l.target);
  const specs = droneSpecs(l);
  seeParts = [];
  eqGraphs = [];
  seeWords.clear();
  const lid = l.id;
  const cur = () => lane(lid);
  const live = () => dronePlaying(cur());
  const pitchKey = () =>
    JSON.stringify([
      cur().root,
      cur().octave,
      cur().droneScale,
      cur().note,
      cur().rate,
      cur().rateSnap,
      cur().gate,
      cur().mods.note,
    ]);
  const filterKey = () =>
    JSON.stringify([
      cur().filter,
      cur().cutoff,
      cur().reso,
      cur().root,
      cur().octave,
      cur().note,
      cur().mods.cutoff,
    ]);
  const roomKey = () =>
    JSON.stringify([cur().level, cur().reverb, cur().delay, host?.mixDelay?.()]);
  const echoKey = () => JSON.stringify([cur().rate, cur().rateSnap, host?.mixDelay?.()]);
  const filterLive = () => live() && !!cur().mods.cutoff;
  const thumbs = {
    pitch: seePart("vane-sec-thumb", pitchKey, (cv) => drawPitchOf(cur(), cv, true), live),
    filter: seePart("vane-sec-thumb", filterKey, (cv) => drawFilterOf(cur(), cv, true), filterLive),
    sends: seePart("vane-sec-thumb", roomKey, (cv) => drawRoomOf(cur(), cv, true)),
    delay: seePart("vane-sec-thumb", echoKey, (cv) => drawEchoesOf(cur(), cv, true)),
    inserts: seePart(
      "vane-sec-thumb",
      () =>
        JSON.stringify((insertsOf(cur()) ?? []).map((x) => [x.type, x.dials.map((d) => d.value)])),
      (cv) => {
        const first = (insertsOf(cur()) ?? [])[0];
        if (first) drawInsert(cv, seeColors(), first.type, dialValues(first));
        else cv.getContext("2d")?.clearRect(0, 0, cv.width, cv.height);
      },
    ),
  };
  const pitchSee = seeBlock(
    "pitch",
    pitchWords(l),
    seePart("vane-see-pic vane-see-pitch", pitchKey, (cv) => drawPitchOf(cur(), cv), live),
  );
  const filterSee = seeBlock(
    "filter",
    filterWords(l),
    seePart("vane-see-pic", filterKey, (cv) => drawFilterOf(cur(), cv), filterLive),
  );
  const sendsSee = seeBlock(
    "sends",
    sendsWords(l),
    seePart("vane-see-pic vane-see-room", roomKey, (cv) => drawRoomOf(cur(), cv)),
  );
  detail.style.setProperty("--vane-lane", `var(--vane-tone-${laneTone(l)})`);
  detail.replaceChildren(
    laneHead(l, droneHeadSub(l), [modToggle]),
    laneSection({
      ...specs[0],
      label: "Pitch & pulse",
      thumb: thumbs.pitch,
      body: [
        pitchSee,
        h(
          "div",
          { class: "vane-drone-grid" },
          h(
            "div",
            { class: "vane-drone-key" },
            h("span", { class: "vane-label vane-sub" }, "Key"),
            h("div", { class: "vane-pair" }, rootPick, octPick),
            h("span", { class: "vane-label vane-sub" }, "Scale (optional)"),
            scalePick,
            nowNote,
          ),
          h(
            "div",
            { class: "vane-drone-col" },
            withMod(l, "rate", rate, () => lane(id).rate, rateShort, {
              rateFree: l.rateSnap === "free",
            }),
            snapToggles(RATE_SNAPS, l.rateSnap, (v) => set({ rateSnap: v }), "rate-snap"),
          ),
          h(
            "div",
            { class: "vane-drone-col" },
            withMod(l, "note", note, () => (lane(id).note + 1) / 2, noteShort, {
              half: true,
              steps: scaleSteps,
            }),
            scale
              ? snapToggles(
                  [
                    { id: "scale" as const, label: "In scale" },
                    { id: "chromatic" as const, label: "Chromatic" },
                  ],
                  l.noteSnap,
                  (v) => set({ noteSnap: v }),
                  "note-snap",
                )
              : h("span", { class: "vane-sub" }, "Chromatic (no scale)"),
          ),
          h(
            "div",
            { class: "vane-drone-col" },
            withMod(
              l,
              "gate",
              gate,
              () => lane(id).gate,
              (v) => `${Math.round(10 + v * 90)}%`,
            ),
          ),
        ),
      ],
    }),
    laneSection({
      ...specs[1],
      label: "Filter",
      thumb: thumbs.filter,
      body: [
        filterSee,
        h(
          "div",
          { class: "vane-drone-grid vane-drone-rule" },
          h(
            "div",
            { class: "vane-drone-key" },
            h("span", { class: "vane-label vane-sub" }, "Filter"),
            h(
              "div",
              { class: "vane-snap" },
              ...DRONE_FILTERS.map((f) =>
                quietToggle(f.label, f.id === l.filter, `filter-${f.id}`, () => {
                  set({ filter: f.id });
                  pushFilter(lane(id));
                }),
              ),
            ),
            h(
              "p",
              { class: "vane-note" },
              canFilter
                ? `Moves ${target}'s own filter (its Filter, Resonance and High-pass) while it plays.`
                : l.target
                  ? `${target} has no filter VANE can move: sends only.`
                  : "Choose an instrument for the Drone.",
            ),
          ),
          withMod(l, "cutoff", cutoff, () => lane(id).cutoff, cutText),
          withMod(l, "reso", reso, () => lane(id).reso, pct),
          h("div", {}),
        ),
      ],
    }),
    laneSection({
      ...specs[2],
      label: "Sends",
      thumb: thumbs.sends,
      body: [
        sendsSee,
        h(
          "div",
          { class: "vane-drone-grid vane-drone-rule" },
          h(
            "div",
            { class: "vane-drone-key" },
            h("span", { class: "vane-label vane-sub" }, "Sends"),
            h(
              "p",
              { class: "vane-note" },
              !canSend
                ? "This Studio can't set sends from VANE yet."
                : target
                  ? `${target}'s sends in the Mix: A · Reverb, B · Delay.`
                  : "Choose an instrument for the Drone.",
            ),
          ),
          withMod(l, "reverb", reverb, () => lane(id).reverb, sendText),
          withMod(l, "delay", delay, () => lane(id).delay, sendText),
          withMod(l, "level", level, () => lane(id).level, levelText),
        ),
      ],
    }),
    laneSection({
      ...specs[3],
      label: "Delay · B time",
      thumb: thumbs.delay,
      body: [delayTimeRow(lane(id))],
    }),
    laneSection({ ...specs[4], label: "Inserts", thumb: thumbs.inserts, body: insertsSection(l) }),
  );
}

// ---- Delay B's time (Peter, 2026-12-03, mockup "VANE colour, round 3", Delay B, approved): the Mix's shared Delay B,
// its time named, a choice of four, and where the echoes of one Drone note land against its pulse.

function delayTimeRow(l: LaneState): HTMLElement {
  const d = host?.mixDelay?.() ?? null;
  const key = h(
    "div",
    { class: "vane-drone-key" },
    h("span", { class: "vane-label vane-sub" }, "Delay · B time"),
    h(
      "p",
      { class: "vane-note" },
      d
        ? "The Mix's Delay B, shared: Time sets it for every instrument that sends to B."
        : "This Studio can't show Delay B's time yet.",
    ),
  );
  if (!d)
    return h("div", { class: "vane-drone-grid vane-drone-rule", "data-vane": "delay-time" }, key);
  const on = delayTimeOf(d.beats);
  const times = h(
    "div",
    { class: "vane-snap" },
    h("span", { class: "vane-snap-label" }, "Time"),
    // Each time says how many of the first three echoes you'd hear at this Rate (A Drone you can see).
    ...DELAY_TIMES.map((t) =>
      quietToggle(
        `${t.label} · hear ${heardEchoes(l, t.beats, d.feedback)}`,
        t === on,
        `delay-time-${t.label.replace(/[^a-z0-9]+/gi, "-")}`,
        () => {
          host?.setMixDelay?.(t.beats);
          refreshDelayTime();
        },
      ),
    ),
  );
  const step = droneStepBeats(droneInterval(l.rate, l.rateSnap));
  const echoes = echoesOf(d.beats, step, d.feedback);
  // One note and its echoes against the pulse, hidden ones outlined in Brass (A Drone you can see).
  const lid = l.id;
  const pic = seePart(
    "vane-see-pic vane-see-echoes",
    () => JSON.stringify([lane(lid).rate, lane(lid).rateSnap, host?.mixDelay?.()]),
    (cv) => drawEchoesOf(lane(lid), cv),
  );
  pic.setAttribute("role", "img");
  const hidden = echoes.findIndex((e) => e.onNote);
  const ord = ["1st", "2nd", "3rd", "4th"];
  const said =
    hidden < 0
      ? `At ${delayTimeText(d.beats)} every echo falls between the Drone's notes.`
      : hidden === 0
        ? `At ${delayTimeText(d.beats)} the echoes land on the Drone's own notes: they're hidden.`
        : `At ${delayTimeText(d.beats)} the first ${hidden === 1 ? "echo falls" : `${hidden} echoes fall`} between the Drone's notes; the ${ord[hidden]} lands on one and is hidden.`;
  pic.setAttribute("aria-label", said);
  return h(
    "div",
    { class: "vane-drone-grid vane-drone-rule", "data-vane": "delay-time" },
    key,
    h(
      "div",
      { class: "vane-drone-col vane-echo-cell" },
      times,
      pic,
      h("p", { class: "vane-note", "data-vane": "delay-said" }, said),
    ),
  );
}
/** Redraw Delay B's row in place (the Mix moved it, a Time was picked, or the Drone's Rate changed). */
function refreshDelayTime(): void {
  const el = document.querySelector<HTMLElement>('[data-vane="delay-time"]');
  const l = state.lanes.find((x) => x.id === state.selected);
  if (!el || !l || l.kind !== "drone") return;
  const focused = (document.activeElement as HTMLElement | null)?.dataset.vane;
  const next = delayTimeRow(l);
  el.replaceWith(next);
  const d = host?.mixDelay?.() ?? null;
  updateSection(detail, {
    kind: "drone-delay",
    use: !!d && l.delay > 0.001,
    summary: d ? delaySummary(l, d) : "This Studio can't show Delay B's time yet",
  });
  if (focused?.startsWith("delay-time-"))
    next.querySelector<HTMLElement>(`[data-vane="${focused}"]`)?.focus();
}
host?.onMixDelay?.(() => refreshDelayTime());

// ---- the Drone's Inserts (Peter, 2026-12-02: "make all the Hack params available in the Drone control portal")

/** Which Inserts show their More dials (by lane and Insert). */
const insertsMore = new Set<string>();
/** The chain shape the panel was drawn with, and the readouts by `ref|key`, for updates in place. */
let insertsDrawn = "";
const insertReadouts = new Map<
  string,
  { slider: HTMLElement | null; select: HTMLSelectElement | null; dial: StudioInsertDial }
>();
let insertDragging: string | null = null;

function insertsOf(l: LaneState): StudioInsert[] | null {
  if (!l.target || !host?.mixInserts) return null;
  try {
    return host.mixInserts(l.target);
  } catch {
    return null;
  }
}

function insertsSection(l: LaneState): HTMLElement[] {
  insertReadouts.clear();
  if (!host?.mixInserts) return [];
  const list = insertsOf(l);
  insertsDrawn = chainShape(list);
  const target = l.target ? targetName(l.target) : null;
  const head = h(
    "div",
    { class: "vane-drone-key" },
    h("span", { class: "vane-label vane-sub" }, "Inserts"),
    h(
      "p",
      { class: "vane-note" },
      !target
        ? "Choose an instrument for the Drone."
        : list?.length
          ? `${target}'s Hacks in the Mix, every dial. A move here is a move on its strip.`
          : `None on ${target} yet. Add Hacks from its Inserts in the Mix; they appear here.`,
    ),
  );
  if (!l.target || !list?.length)
    return [
      h(
        "div",
        { class: "vane-drone-grid vane-drone-rule" },
        head,
        h("div", {}),
        h("div", {}),
        h("div", {}),
      ),
    ];
  // A Drone you can see (approved): the chain left to right, as on the strip; each Insert a card with a picture of
  // what it does and one line; its dials under "Dials ▸".
  const chain = h(
    "div",
    { class: "vane-ins-chain", "aria-label": "Signal chain" },
    h("span", { class: "vane-ins-node" }, target ?? "Its instrument"),
    ...list.flatMap((ins) => [
      h("span", { class: "vane-ins-arrow", "aria-hidden": "true" }, "→"),
      h("span", { class: "vane-ins-node", "data-on": ins.bypass ? undefined : "true" }, ins.label),
    ]),
    h("span", { class: "vane-ins-arrow", "aria-hidden": "true" }, "→"),
    h("span", { class: "vane-ins-node" }, "Mix · sends A, B"),
  );
  // One row per Insert (Peter, 2026-12-03, his mock: "Arrange the hacks for a Lane like this"): its card on the left,
  // its dials beside it, always shown (Peter, 2026-12-04: "Don't make the user click Dials").
  const rows = h(
    "div",
    { class: "vane-ins-rows" },
    ...list.map((ins, n) =>
      h("div", { class: "vane-ins-row" }, insertCard(l, ins, n), insertBlock(l, ins, n)),
    ),
  );
  return [
    h("div", { class: "vane-drone-grid vane-drone-rule vane-inserts-head" }, head),
    chain,
    rows,
  ];
}
function insertCard(l: LaneState, ins: StudioInsert, n: number): HTMLElement {
  const lid = l.id;
  const now = () => (insertsOf(lane(lid)) ?? []).find((x) => x.ref === ins.ref) ?? ins;
  const words = h("p", { class: "vane-ins-words" }, insertWords(ins.type, dialValues(ins)));
  const nums = h("span", { class: "vane-mono vane-sub vane-ins-nums" });
  const numsOf = (x: StudioInsert) =>
    x.dials
      .filter((d) => !d.more)
      .slice(0, 5)
      .map((d) => `${d.label.toLowerCase()} ${d.text}`)
      .join(" · ");
  nums.textContent = numsOf(ins);
  const cardHead = () =>
    h(
      "div",
      { class: "vane-ins-card-head" },
      h("span", { class: "vane-mono vane-sub" }, String(n + 1).padStart(2, "0")),
      h("span", { class: "vane-insert-name" }, ins.label),
      ...(ins.bypass ? [h("span", { class: "vane-sub" }, "bypassed")] : []),
    );
  const refreshText = (x: StudioInsert) => {
    const w = insertWords(x.type, dialValues(x));
    if (words.textContent !== w) words.textContent = w;
    const nm = numsOf(x);
    if (nums.textContent !== nm) nums.textContent = nm;
  };
  // The EQ (Peter, 2026-12-03: "For EQ - show the 5-band graphic UI used in ASTRID"): the Mix's own graph, its five
  // nodes to drag, its curve and spectrum; the Studio hands the control (mixInsertEqGraph).
  const eq =
    ins.type === "eq" && l.target
      ? (host?.mixInsertEqGraph?.(l.target, ins.ref) as EqGraphControl | null | undefined)
      : null;
  if (eq) {
    let current = eq;
    const wrap = renderEqGraph(current, () => current);
    wrap.classList.add("vane-ins-eq");
    grabNearestBand(wrap);
    const target = l.target as string;
    eqGraphs.push({
      wrap,
      key: "",
      keyNow: () => `${JSON.stringify(now().dials.map((d) => d.value))}|${wrap.clientWidth}`,
      refresh: () => {
        const next = host?.mixInsertEqGraph?.(target, ins.ref) as EqGraphControl | null | undefined;
        if (next) {
          current = next;
          patchEqGraph(wrap, current);
        }
        paintEqGraph(wrap);
        refreshText(now());
      },
    });
    return h(
      "div",
      { class: "vane-ins-card", "data-insert": ins.type },
      cardHead(),
      wrap,
      words,
      nums,
    );
  }
  const pic = seePart(
    "vane-ins-pic",
    () => JSON.stringify(now().dials.map((d) => d.value)),
    (cv) => {
      const x = now();
      drawInsert(cv, seeColors(), x.type, dialValues(x));
      refreshText(x);
    },
  );
  pic.setAttribute("role", "img");
  pic.setAttribute("aria-label", `${ins.label}: what it does to the sound`);
  return h(
    "div",
    { class: "vane-ins-card", "data-insert": ins.type },
    cardHead(),
    pic,
    words,
    nums,
  );
}

/**
 * A press anywhere on the EQ's plot takes the nearest band's dot (Peter, 2026-12-04: "user can click and drag the bands
 * in the visual"): the press is handed to that dot, which then drags as if it had been hit, so the 8 px dot is not the
 * only way in.
 */
function grabNearestBand(wrap: HTMLElement): void {
  wrap.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || !event.isTrusted) return;
      const t = event.target as Element | null;
      if (!t?.closest(".nc-eq-plot") || t.closest(".nc-eq-node")) return;
      let best: HTMLElement | null = null;
      let far = Number.POSITIVE_INFINITY;
      for (const n of wrap.querySelectorAll<HTMLElement>(".nc-eq-node")) {
        const r = n.getBoundingClientRect();
        if (!r.width) continue;
        const d = Math.hypot(
          r.left + r.width / 2 - event.clientX,
          r.top + r.height / 2 - event.clientY,
        );
        if (d < far) {
          far = d;
          best = n;
        }
      }
      if (!best) return;
      event.preventDefault();
      event.stopPropagation();
      best.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          isPrimary: event.isPrimary,
          button: event.button,
          buttons: event.buttons,
          clientX: event.clientX,
          clientY: event.clientY,
          shiftKey: event.shiftKey,
        }),
      );
    },
    true,
  );
}
function insertBlock(l: LaneState, ins: StudioInsert, n: number): HTMLElement {
  const moreKey = `${l.id}|${ins.ref}`;
  const more = ins.dials.filter((d) => d.more);
  const open = insertsMore.has(moreKey);
  const shown = ins.dials.filter((d) => !d.more || open);
  const toggle = more.length
    ? quietToggle(open ? "Less" : `More (${more.length})`, open, `insert-more-${n}`, () => {
        if (open) insertsMore.delete(moreKey);
        else insertsMore.add(moreKey);
        paintDetail();
      })
    : null;
  // Beside its card (which names it): the dials, then More / Less.
  return h(
    "div",
    { class: "vane-insert", "data-insert": ins.type },
    h("div", { class: "vane-insert-dials" }, ...shown.map((d, i) => insertDial(l, ins, d, i))),
    ...(toggle ? [h("div", { class: "vane-insert-more" }, toggle)] : []),
  );
}

function insertDial(l: LaneState, ins: StudioInsert, d: StudioInsertDial, i: number): HTMLElement {
  const key = `${ins.ref}|${d.key}`;
  const send = (value: number) => {
    if (!l.target) return null;
    try {
      return host?.setMixInsert?.(l.target, ins.ref, d.key, value) ?? null;
    } catch {
      return null;
    }
  };
  if (d.options?.length) {
    const sel = select(
      "vane-insert-option",
      d.label,
      d.options.map((o) => ({ value: String(o.value), label: o.label })),
      String(d.value),
      (v) => {
        send(Number(v));
      },
    ) as HTMLSelectElement;
    insertReadouts.set(key, { slider: null, select: sel, dial: d });
    return h(
      "label",
      { class: "vane-insert-opt" },
      h("span", { class: "vane-insert-label" }, d.label),
      sel,
    );
  }
  let text = d.text;
  const el = catchSlider(
    `ins-${l.id}-${ins.ref}-${d.key}`,
    d.label,
    dialToSlider(d, d.value),
    (i % 7) as number,
    () => text,
    (p) => {
      insertDragging = key;
      const mk = insertModKey(ins.ref, d.key);
      const cur = lane(l.id);
      if (cur.mods[mk]) setLane(l.id, { mods: setDroneMod(cur.mods, mk, { base: p }) }, false);
      const got = send(sliderToDial(d, p));
      if (got) text = got.text;
      const out = el.querySelector(".nc-readout");
      if (out) out.textContent = text;
      window.clearTimeout(dragTimer);
      dragTimer = window.setTimeout(() => {
        insertDragging = null;
      }, 400);
    },
  );
  insertReadouts.set(key, { slider: el, select: null, dial: d });
  const mk = insertModKey(ins.ref, d.key);
  const unit = d.text.replace(/^[−+\-\d.,\s]+/, "").trim();
  const places = d.step && d.step >= 1 ? 0 : d.step && d.step >= 0.1 ? 1 : 2;
  const fmt = (p: number) => `${sliderToDial(d, p).toFixed(places)}${unit ? ` ${unit}` : ""}`;
  return withMod(
    lane(l.id),
    mk,
    el,
    () => lane(l.id).mods[mk]?.base ?? dialToSlider(d, d.value),
    fmt,
  );
}
let dragTimer = 0;

/** An Insert changed in the Studio: redraw if the chain changed shape, else move the dials to their new values. */
function insertsMoved(instance: string): void {
  if (view !== "lanes") return;
  const l = state.lanes.find((x) => x.id === state.selected);
  if (!l || l.kind !== "drone" || l.target !== instance) return;
  const list = insertsOf(l);
  if (chainShape(list) !== insertsDrawn) {
    paintDetail();
    return;
  }
  for (const ins of list ?? [])
    for (const d of ins.dials) {
      const key = `${ins.ref}|${d.key}`;
      const r = insertReadouts.get(key);
      if (!r || key === insertDragging) continue;
      if (r.select) {
        if (r.select.value !== String(d.value)) r.select.value = String(d.value);
        continue;
      }
      if (!r.slider || r.dial.value === d.value) continue;
      // A dial the Mod moves keeps its place as set; a hand on the strip while it rests sets a new one.
      const mk = insertModKey(ins.ref, d.key);
      if (l.mods[mk]) {
        if (modsLive.has(l.id)) continue;
        setLane(l.id, { mods: setDroneMod(l.mods, mk, { base: dialToSlider(d, d.value) }) }, false);
      }
      r.dial.value = d.value;
      const input = r.slider.querySelector<HTMLInputElement>("input[type=range]");
      if (input) input.value = String(dialToSlider(d, d.value));
      paintFill(r.slider, dialToSlider(d, d.value));
      const out = r.slider.querySelector(".nc-readout");
      if (out) out.textContent = d.text;
    }
}
host?.onMixInserts?.((instance) => insertsMoved(instance));

// ------------------------------------------------------------------------------------------------- the weave

const WINDOW_BEATS = 16;
const strips = new Map<number, HTMLCanvasElement>();
function paintWeave(): void {
  strips.clear();
  const rows = state.lanes.map((l, i) => {
    const c = h("canvas", { class: "vane-strip", "aria-hidden": "true" });
    strips.set(l.id, c);
    return h(
      "div",
      { class: "vane-weave-row" },
      h(
        "span",
        { class: "vane-weave-name" },
        laneLabel(state, l),
        h("span", { class: "vane-meter" }, ` ${l.barBeats}/${l.beatUnit}`),
      ),
      c,
    );
  });
  weave.replaceChildren(...rows);
}
let colors: {
  vane: string;
  ink: string;
  sub: string;
  div: string;
  /** Colour A: the four lane tones and Brass, resolved (they are color-mix()es, which a canvas can't read). */
  tones: string[];
  brass: string;
  /** The open lane's roll: its pool rows' wash, and the label colour on a filled row. */
  wash: string;
  paper: string;
} | null = null;
function readColors() {
  const cs = getComputedStyle(app);
  const probe = h("span", { hidden: "" });
  app.append(probe);
  const resolve = (v: string) => {
    probe.style.color = `var(${v})`;
    return getComputedStyle(probe).color;
  };
  colors = {
    vane: cs.getPropertyValue("--nc-ui-instrument-vane").trim(),
    ink: cs.getPropertyValue("--nc-ui-text").trim(),
    sub: cs.getPropertyValue("--nc-ui-text-sub").trim(),
    div: cs.getPropertyValue("--nc-ui-divider").trim(),
    tones: [1, 2, 3, 4].map((i) => resolve(`--vane-tone-${i}`)),
    brass: resolve("--vane-brass"),
    wash: resolve("--vane-wash"),
    paper: resolve("--nc-ui-module-bg-stack-1"),
  };
  probe.remove();
}
/** Each lane's coming notes for the weave (driver.preview), kept until what it has sent or its settings change. */
const weaveAhead = new Map<
  number,
  { key: string; notes: { beat: number; length: number; note: number }[] }
>();
function drawWeave(): void {
  if (!colors) readColors();
  const c = colors!;
  const t = transport();
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  // Living lanes (Peter, 2026-12-03, approved): now in the middle, two bars either side; left played, right what each
  // lane will play next, faint; a note in a catch ringed in Brass; a lane's swatch lit while it sounds.
  const from = now - WINDOW_BEATS / 2;
  const caught = catcher.catches.filter(
    (k) => k.beat >= from - 0.5 && k.beat <= from + WINDOW_BEATS,
  );
  for (const l of state.lanes) {
    const cv = strips.get(l.id);
    if (!cv) continue;
    const w = cv.clientWidth;
    const hgt = cv.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(hgt * dpr)) cv.height = Math.round(hgt * dpr);
    const g = cv.getContext("2d");
    if (!g) continue;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    const x = (b: number) => ((b - from) / WINDOW_BEATS) * w;
    // Studio 4/4 bars, hairline grey
    g.fillStyle = c.div;
    for (let b = Math.ceil(from / 4) * 4; b < from + WINDOW_BEATS; b += 4)
      g.fillRect(Math.round(x(b)), 0, 1, hgt);
    // the lane's own bars, in its tone (Colour A)
    const tone = c.tones[laneTone(l) - 1] ?? c.vane;
    const bar = (l.barBeats * 4) / l.beatUnit;
    g.fillStyle = tone;
    for (let b = Math.ceil(from / bar) * bar; b < from + WINDOW_BEATS; b += bar)
      g.fillRect(Math.round(x(b)), 0, 1, hgt);
    // what it will play next, from the edge of what it has sent
    const place = driver.place(l.id);
    const key = `${driver.sentTo.toFixed(4)}|${place?.steps}|${JSON.stringify(laneSettings(l))}`;
    let ahead = weaveAhead.get(l.id);
    if (!ahead || ahead.key !== key) {
      ahead = {
        key,
        notes: (driver.preview(l.id, from + WINDOW_BEATS) ?? [])
          .filter((s) => s.midi !== null)
          .map((s) => ({ beat: s.beat, length: s.lengthBeats, note: s.midi as number })),
      };
      weaveAhead.set(l.id, ahead);
    }
    // its notes: pitch as height, in its tone; the downbeat in ink
    const notes = driver.sent.filter((s) => s.lane === l.id && s.beat + s.length > from);
    const all = [...notes.map((s) => s.note), ...ahead.notes.map((s) => s.note)];
    if (all.length) {
      const lo = Math.min(...all);
      const hi = Math.max(...all);
      const y = (n: number) => (hi === lo ? hgt / 2 : (hgt - 6) * (1 - (n - lo) / (hi - lo)) + 2);
      const width = (len: number) => Math.max(1.5, (len / WINDOW_BEATS) * w - 1);
      g.fillStyle = tone;
      g.globalAlpha = l.mute ? 0.15 : 0.3;
      for (const s of ahead.notes) g.fillRect(x(s.beat), y(s.note), width(s.length), 2);
      for (const s of notes) {
        g.fillStyle = s.downbeat ? c.ink : tone;
        g.globalAlpha = s.beat > now ? 0.3 : l.mute ? 0.3 : 1;
        g.fillRect(x(s.beat), y(s.note), width(s.length), 2);
        if (
          caught.some(
            (k) =>
              k.lanes.includes(l.id) &&
              k.notes.includes(s.note) &&
              s.beat <= k.beat + 0.5 &&
              s.beat + s.length > k.beat,
          )
        ) {
          g.globalAlpha = 1;
          g.strokeStyle = c.brass;
          g.lineWidth = 1.5;
          g.strokeRect(x(s.beat) - 1.5, y(s.note) - 2.5, width(s.length) + 3, 7);
        }
      }
      g.globalAlpha = 1;
    }
    // now
    g.fillStyle = c.ink;
    g.fillRect(Math.round(x(now)), 0, t.running ? 2 : 1, hgt);
    // the lane's swatch in its row: lit while one of its notes sounds
    const sounding = t.running && notes.some((s) => s.beat <= now && s.beat + s.length > now);
    const sw = table.querySelector<HTMLElement>(`.vane-row[data-lane="${l.id}"] .vane-swatch`);
    if (sw && sw.hasAttribute("data-on") !== sounding) sw.toggleAttribute("data-on", sounding);
    // The selected lane's Notes (arp) or Pitch & pulse (Drone) section: in use while it plays, blinking with its notes;
    // an arp's line says what it plays now.
    if (l.id === state.selected) {
      const panel = l.kind === "drone" ? detail : openLane;
      const kind = l.kind === "drone" ? "drone-pitch" : "arp-notes";
      const mark = panel.querySelector<HTMLElement>(`.vane-sec[data-sec="${kind}"] .vane-sec-mark`);
      if (mark) {
        const moving = mark.hasAttribute("data-moving");
        const use = (t.running && !l.mute) || moving;
        if (mark.hasAttribute("data-on") !== use) mark.toggleAttribute("data-on", use);
        if (mark.hasAttribute("data-lit") !== sounding) mark.toggleAttribute("data-lit", sounding);
      }
      if (l.kind === "arp") {
        const sum = openLane.querySelector('.vane-sec[data-sec="arp-notes"] .vane-sec-sum');
        const cur = notes.filter((s) => s.beat <= now).at(-1);
        const sentence = laneSentence(l, poolOf(l).length)
          .map((p) => p.text)
          .join("");
        const text =
          t.running && cur
            ? (() => {
                const st = stepInBar(l, cur.beat);
                return `Playing · now ${noteName(cur.note)} · step ${st.n} of ${st.of} · ${sentence}`;
              })()
            : sentence;
        if (sum && sum.textContent !== text) sum.textContent = text;
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------- the Catcher view

const ROLL_BEATS = 8;
function setCatcher(patch: Partial<VaneState["catcher"]>, rebuild = true): void {
  apply({ ...state, catcher: { ...state.catcher, ...patch } }, false);
  if (rebuild) paintCatch();
}
const setHarvest = (patch: Partial<VaneState["catcher"]["harvest"]>, rebuild = true) =>
  setCatcher({ harvest: { ...state.catcher.harvest, ...patch } }, rebuild);

let roll: HTMLCanvasElement | null = null;
let catchList: HTMLElement | null = null;
let rateLine: HTMLElement | null = null;
let nowPlaying: HTMLElement | null = null;

/** A Catcher or Harvest slider: the kit slider, a ramp step as its fill (as a lane's). */
function catchSlider(
  id: string,
  label: string,
  value: number,
  index: number,
  format: (v: number) => string,
  onInput: (v: number) => void,
): HTMLElement {
  const sl = createSlider({
    id,
    label,
    min: 0,
    max: 1,
    step: 0.001,
    value,
    format,
    onInput: (v) => {
      paintFill(sl.el, v);
      onInput(v);
    },
  });
  sl.el.classList.add("vane-slider", "vane-catch-slider");
  sl.el.style.setProperty("--vane-ramp", `var(--nc-ui-slider-ramp-${index + 1})`);
  paintFill(sl.el, value);
  return sl.el;
}
function quietToggle(
  label: string,
  on: boolean,
  id: string,
  onClick: () => void,
  title?: string,
): HTMLButtonElement {
  const b = h(
    "button",
    {
      class: "vane-text-btn vane-hold",
      type: "button",
      "aria-pressed": String(on),
      "data-vane": id,
    },
    label,
  );
  if (title) b.title = title;
  b.addEventListener("click", onClick);
  return b;
}
const lanesText = (c: Catch) =>
  c.lanes
    .map((id) => {
      const l = state.lanes.find((x) => x.id === id);
      return l ? laneLabel(state, l) : `Lane ${id}`;
    })
    .join(" · ");
function barBeat(b: number): string {
  const bar = Math.floor(b / 4) + 1;
  const beat = Math.floor(b - (bar - 1) * 4) + 1;
  return `${bar}.${beat}`;
}

function paintCatch(): void {
  const cs = state.catcher;
  const hv = cs.harvest;
  const list = targets();
  roll = h("canvas", {
    class: "vane-roll",
    "aria-label": "What the lanes play together, the last two bars",
  });
  catchList = h("ol", { class: "vane-catches", "aria-label": "Catches" });
  rateLine = h("p", { class: "vane-note" });
  nowPlaying = h("span", { class: "vane-mono" });

  const listen = h(
    "section",
    { class: "vane-src", "aria-label": "What to listen for" },
    sourceHead(
      "Catcher · what to listen for",
      quietToggle(
        cs.silent ? "Sources silent" : "Sources heard",
        cs.silent,
        "silent",
        () => setCatcher({ silent: !cs.silent }),
        "Silent: the lanes play for the Catcher only, so you hear only the catches",
      ),
    ),
    h(
      "div",
      { class: "vane-kinds" },
      h("span", { class: "vane-kinds-label" }, "Chords"),
      ...CHORD_KINDS.map((k) =>
        quietToggle(k.label, cs.kinds[k.id], `kind-${k.id}`, () =>
          setCatcher({ kinds: { ...cs.kinds, [k.id]: !cs.kinds[k.id] } }),
        ),
      ),
    ),
    h(
      "div",
      { class: "vane-catch-sliders" },
      catchSlider(
        "catch-window",
        "Window",
        cs.window,
        0,
        (v) => `${windowText(v)} together`,
        (v) => setCatcher({ window: v }, false),
      ),
      catchSlider(
        "catch-strict",
        "Strict",
        cs.strict,
        2,
        (v) => STRICT_TEXT[strictness(v)],
        (v) => setCatcher({ strict: v }, false),
      ),
      catchSlider("catch-rarity", "Rarity", cs.rarity, 4, rarityText, (v) =>
        setCatcher({ rarity: v }, false),
      ),
      catchSlider(
        "catch-hold",
        "Hold",
        cs.hold,
        6,
        (v) => `≤ ${holdBars(v)} bar${holdBars(v) === 1 ? "" : "s"}`,
        (v) => setCatcher({ hold: v }, false),
      ),
    ),
    rateLine,
  );

  const plays = select(
    "vane-harvest-plays",
    "Harvest plays",
    [
      { value: "", label: "Nothing" },
      ...list.filter((t) => t.takesNotes).map((t) => ({ value: t.instance, label: t.name })),
    ],
    hv.target ?? "",
    (v) => setHarvest({ target: v || null }),
  );
  const rate = select(
    "vane-harvest-rate",
    "Harvest rate",
    LANE_RATES.map((r) => ({ value: String(r.value), label: r.short })),
    String(hv.interval),
    (v) => setHarvest({ interval: Number(v) }, false),
  );
  const harvest = h(
    "section",
    { class: "vane-src", "aria-label": "Harvest" },
    sourceHead(
      "Harvest arp",
      quietToggle(hv.on ? "On" : "Off", hv.on, "harvest", () => setHarvest({ on: !hv.on })),
    ),
    h(
      "p",
      { class: "vane-note" },
      "Arpeggiates the latest catch until the next one, for at most the Hold.",
    ),
    h(
      "div",
      { class: "vane-harvest-row" },
      h("label", { class: "vane-inline" }, "Plays", plays),
      h("label", { class: "vane-inline" }, "Rate", rate),
    ),
    h(
      "div",
      { class: "vane-catch-sliders" },
      catchSlider(
        "harvest-shape",
        "Shape",
        hv.shape,
        0,
        (v) => shapeReadout({ ...state.lanes[0], shapes: [...LANE_SHAPES] }, v),
        (v) => setHarvest({ shape: v }, false),
      ),
      catchSlider(
        "harvest-range",
        "Range",
        hv.range,
        2,
        (v) => `${(1 + v * 3).toFixed(1)} oct`,
        (v) => setHarvest({ range: v }, false),
      ),
      catchSlider(
        "harvest-gate",
        "Gate",
        hv.gate,
        4,
        (v) => `${Math.round(10 + v * 90)}%`,
        (v) => setHarvest({ gate: v }, false),
      ),
      catchSlider("harvest-level", "Level", hv.level, 6, levelText, (v) =>
        setHarvest({ level: v }, false),
      ),
    ),
    h("p", { class: "vane-now" }, "Now ", nowPlaying),
  );

  catchView.replaceChildren(
    h(
      "section",
      { class: "vane-together", "aria-label": "What they play together" },
      h(
        "div",
        { class: "vane-moves-head" },
        h("span", { class: "vane-label" }, "What they play together · last 2 bars"),
        h("span", { class: "vane-sub" }, "Caught notes ringed; each catch named where it landed."),
      ),
      h("div", { class: "vane-together-body" }, roll, catchList),
    ),
    h("div", { class: "vane-catch-cols" }, listen, harvest),
  );
  catchesSeen = -1;
  paintCatchLive();
}

/** The list of catches, the catch rate and what the Harvest plays (4 times a second). */
function paintCatchLive(): void {
  if (!catchList || !rateLine || !nowPlaying) return;
  const all = catcher.catches;
  if (all.length !== catchesSeen) {
    catchesSeen = all.length;
    const last = all.slice(-8).reverse();
    catchList.replaceChildren(
      ...(last.length
        ? last.map((c, i) =>
            h(
              "li",
              { class: "vane-catch", "data-latest": String(i === 0) },
              h("span", { class: "vane-catch-name" }, c.name),
              h("span", { class: "vane-mono" }, barBeat(c.beat)),
              h("span", { class: "vane-sub" }, lanesText(c)),
            ),
          )
        : [
            h(
              "li",
              { class: "vane-sub" },
              state.lanes.length < 2
                ? "Add a second lane: catches come where lines cross."
                : "Listening…",
            ),
          ]),
    );
  }
  const t = transport();
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const r = catcher.rate(now, 32);
  rateLine.textContent = !t.running
    ? "Catch rate shows while playing."
    : `Catch rate about ${r < 0.1 ? r.toFixed(2) : r.toFixed(1)} per bar · last 32 bars${r > 2 ? " · busy: raise Rarity or Strict" : r < 0.05 && now > 32 ? " · rare: lower Strict or widen the Window" : ""}`;
  const latest = all.at(-1);
  const hv = state.catcher.harvest;
  nowPlaying.textContent = !hv.on
    ? "off"
    : !harvestNotes.length || !latest
      ? "waiting for a catch"
      : `${latest.name} · ${LANE_RATES.find((x) => x.value === hv.interval)?.short ?? ""}${hv.target ? ` · on ${targetName(hv.target)}` : " · choose an instrument"}`;
}

/** The roll: every lane's notes (a grey each), caught notes ringed in Indigo, each catch named. */
function drawCatch(): void {
  const cv = roll;
  if (!cv) return;
  if (!colors) readColors();
  const c = colors!;
  const w = cv.clientWidth;
  const hgt = cv.clientHeight;
  if (!w || !hgt) return;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
  if (cv.height !== Math.round(hgt * dpr)) cv.height = Math.round(hgt * dpr);
  const g = cv.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hgt);
  const t = transport();
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const from = now - ROLL_BEATS;
  const x = (b: number) => ((b - from) / ROLL_BEATS) * w;
  const top = 18;
  g.fillStyle = c.div;
  for (let b = Math.ceil(from); b <= now; b++) g.fillRect(Math.round(x(b)), top, 1, hgt - top);
  const notes = driver.sent.filter(
    (s) => s.lane !== HARVEST_ID && s.beat + s.length > from && s.beat <= now,
  );
  const catches = catcher.catches.filter((k) => k.beat >= from - 0.5 && k.beat <= now);
  if (notes.length) {
    const lo = Math.min(...notes.map((s) => s.note)) - 1;
    const hi = Math.max(...notes.map((s) => s.note)) + 1;
    const y = (n: number) => top + (hgt - top - 6) * (1 - (n - lo) / Math.max(1, hi - lo));
    const order = state.lanes.map((l) => l.id);
    const shade = [c.ink, c.sub, c.sub, c.div];
    for (const s of notes) {
      const i = Math.max(0, order.indexOf(s.lane));
      g.fillStyle = shade[i] ?? c.sub;
      g.globalAlpha = i === 2 ? 0.6 : 1;
      g.fillRect(x(s.beat), y(s.note) - 2, Math.max(2, (s.length / ROLL_BEATS) * w - 1), 4);
      g.globalAlpha = 1;
      const caught = catches.some(
        (k) =>
          k.lanes.includes(s.lane) &&
          k.notes.includes(s.note) &&
          s.beat <= k.beat + 0.5 &&
          s.beat + s.length > k.beat,
      );
      if (caught) {
        g.strokeStyle = c.brass;
        g.lineWidth = 1.5;
        g.strokeRect(
          x(s.beat) - 1.5,
          y(s.note) - 3.5,
          Math.max(2, (s.length / ROLL_BEATS) * w - 1) + 3,
          7,
        );
      }
    }
  }
  g.font = `500 11px ${getComputedStyle(app).getPropertyValue("--nc-ui-font-ui") || "sans-serif"}`;
  g.textBaseline = "top";
  for (const k of catches) {
    g.fillStyle = c.brass;
    g.fillRect(Math.round(x(k.beat)), top - 4, 1, hgt - top + 4);
    g.fillText(k.name, x(k.beat) + 4, 0);
  }
}

// ------------------------------------------------------------------------------------------------- modulation

/** ARIA's signals now (null: none yet, or no ARIA). */
const aria: Record<AriaSource, number | null> = {
  energy: null,
  tiltX: null,
  tiltY: null,
  heading: null,
};
let shakeLevel = 0;
let ariaStatus: { state: string; station: string | null } | null = null;
let offSituation: (() => void) | null = null;
let wantsKey = "";
const ariaUsed = (src: readonly ModSource[]) =>
  src.some((s) => Object.keys(state.mod.amounts[s] ?? {}).length > 0);
/** Ask ARIA only for what is used (or shown). */
function syncWants(): void {
  const open = view === "mod";
  const energy = open || ariaUsed(["energy"]);
  const motion = open || ariaUsed(["tiltX", "tiltY", "heading"]) || state.mod.event !== "none";
  const key = `${energy}${motion}`;
  if (key === wantsKey) return;
  wantsKey = key;
  offSituation?.();
  offSituation = null;
  if (!energy && !motion) return;
  try {
    offSituation = host?.situationIn?.(receiveSituation, { energy, motion }) ?? null;
  } catch {
    offSituation = null;
  }
}
function receiveSituation(raw: unknown): void {
  const m = parseSituationMessage(raw);
  if (!m) return;
  if (m.kind === "energy") {
    const f = m.frames.at(-1);
    if (f) aria.energy = f.value;
  } else if (m.kind === "motion") {
    const f = m.frames.at(-1);
    if (f) {
      aria.tiltX = f.tiltX;
      aria.tiltY = f.tiltY;
      aria.heading = f.heading;
      shakeLevel = f.shake;
    }
  } else if (m.kind === "shake") {
    if (state.mod.event !== "none") shakePending = true;
  } else if (m.kind === "status") {
    ariaStatus = { state: m.state, station: m.station?.name ?? null };
  } else if (m.kind === "off" && m.reason === "removed") {
    for (const k of ARIA_SOURCES) aria[k] = null;
    shakeLevel = 0;
    ariaStatus = null;
  }
}
function ariaName(): string | null {
  try {
    return host?.situationSources?.()[0]?.name ?? null;
  } catch {
    return null;
  }
}

/** The Place: this browser's (shared with ASTRID's Place), never a song's or a link's. */
const PLACE_KEY = "netcomposer.astrid.place.v1";
interface PlaceSaved {
  on: boolean;
  amount: number;
}
function readPlace(): PlaceSaved {
  try {
    const raw = JSON.parse(store()?.getItem(PLACE_KEY) ?? "null") as Partial<PlaceSaved> | null;
    const amount =
      typeof raw?.amount === "number" && Number.isFinite(raw.amount)
        ? Math.min(100, Math.max(0, Math.round(raw.amount)))
        : 100;
    return { on: raw?.on === true, amount };
  } catch {
    return { on: false, amount: 100 };
  }
}
let place = readPlace();
let where: LatLon | null = null;
let placeStatus: "off" | "asking" | "on" | "blocked" | "none" = "off";
function locate(): void {
  const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
  if (!geo) {
    placeStatus = "none";
    return;
  }
  placeStatus = "asking";
  geo.getCurrentPosition(
    (pos) => {
      where = readLatLon({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      placeStatus = where ? "on" : "none";
      if (view === "mod") paintMod();
    },
    () => {
      placeStatus = "blocked";
      if (view === "mod") paintMod();
    },
    { maximumAge: 10 * 60 * 1000, timeout: 20000 },
  );
}
function turnPlace(on: boolean): void {
  place = { ...place, on };
  try {
    store()?.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // private mode: this visit only
  }
  if (on) locate();
  else placeStatus = "off";
  paintMod();
}

/** The Global LFOs at a beat (on the Studio's clock), as the matrix reads them. */
function lfoValuesAt(beat: number): SourceValues {
  const v: SourceValues = {};
  if (!globalLfos) return v;
  const t = transport();
  const at = t.running ? t.timeAt(beat) : sharedNow();
  for (const s of LFO_SOURCES) {
    const i = lfoIndex(s);
    const l = globalLfos.lfos[i];
    if (l) v[s] = lfoValue(l, i, { beat, seconds: audioSeconds(at), bpm: bpmAt(t, beat) });
  }
  return v;
}

function sourceValues(): SourceValues {
  const v: SourceValues = {};
  if (globalLfos) {
    const t = transport();
    const at = sharedNow();
    const beat = t.beatAt(at);
    for (const s of LFO_SOURCES) {
      const i = lfoIndex(s);
      const l = globalLfos.lfos[i];
      if (l) v[s] = lfoValue(l, i, { beat, seconds: audioSeconds(at), bpm: bpmAt(t, beat) });
    }
  }
  for (const s of ARIA_SOURCES) v[s] = ariaValue(s, aria[s]);
  if (place.on && where) Object.assign(v, placeValues(where, place.amount / 100));
  return v;
}

/** The Studio's bar now (null: stopped). */
function studioBar(): number | null {
  const t = transport();
  return t.running ? Math.floor(t.beatAt(sharedNow()) / 4) : null;
}
let shakePending = false;
let accentBar: number | null = null;
let heldBar: number | null = null;
let held: Partial<Record<SliderKey, number>> = {};
let lastTick = performance.now();
/** Each tick: move the live offsets toward the modulation (Smoothed, Held per bar or Instant), and Shake on the bar. */
function modTick(): void {
  const now = performance.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  const bar = studioBar();
  const m = state.mod;
  const values = sourceValues();
  let target = offsets(m, values, "situation");
  const fast = offsets(m, values, "lfo");
  if (m.response === "bar") {
    if (bar !== heldBar) held = target;
    target = held;
  }
  if (bar !== heldBar) {
    if (shakePending) {
      shakePending = false;
      shake(m.event, bar);
    }
    heldBar = bar;
  } else if (shakePending && bar === null) {
    shakePending = false;
    shake(m.event, null);
  }
  let changed = false;
  for (const l of state.lanes) {
    const on = m.lane === null || m.lane === l.id;
    const cur = liveSlow.get(l.id) ?? {};
    const was = live.get(l.id) ?? {};
    const next: Partial<Record<SliderKey, number>> = {};
    const total: Partial<Record<SliderKey, number>> = {};
    for (const k of SLIDERS) {
      let t = on ? (target[k] ?? 0) : 0;
      if (k === "accent" && on && accentBar !== null && bar === accentBar) t = 1;
      const c = cur[k] ?? 0;
      const n =
        m.response === "smooth" && !(k === "accent" && accentBar === bar) ? smooth(c, t, dt) : t;
      const v = Math.abs(n) < 1e-4 ? 0 : n;
      if (v) next[k] = v;
      const sum = Math.max(-0.5, Math.min(0.5, v + (on ? (fast[k] ?? 0) : 0)));
      const all = Math.abs(sum) < 1e-4 ? 0 : sum;
      if (all) total[k] = all;
      const before = was[k] ?? 0;
      if (Math.abs(all - before) > 1e-3 || (all === 0 && before !== 0)) changed = true;
    }
    liveSlow.set(l.id, next);
    live.set(l.id, total);
  }
  if (accentBar !== null && bar !== null && bar > accentBar) accentBar = null;
  if (changed) syncDriver();
}
/** Shake: the event the Modulation sets, on the lanes it applies to. */
function shake(event: ModEvent, bar: number | null): void {
  if (event === "accent") {
    if (bar !== null) accentBar = bar;
    return;
  }
  if (event !== "shape" && event !== "rotate") return;
  let next = state;
  for (const l of state.lanes) {
    if (state.mod.lane !== null && state.mod.lane !== l.id) continue;
    next = patchLane(next, l.id, event === "shape" ? nextShape(l) : rotateStep(l));
  }
  apply(next, view === "lanes");
}

function setMod(patch: Partial<VaneState["mod"]>, rebuild = true): void {
  apply({ ...state, mod: { ...state.mod, ...patch } }, false);
  syncWants();
  if (rebuild) paintMod();
}

// The Modulation view: Sources (ARIA, Place) on the left, the Moves matrix on the right.
const meters = new Map<ModSource | "shake", { fill: HTMLElement; text: HTMLElement }>();
function meterRow(key: ModSource | "shake", name: string): HTMLElement {
  const fill = h("span", { class: "vane-meter-fill" });
  const text = h("span", { class: "vane-meter-value" }, "—");
  meters.set(key, { fill, text });
  return h(
    "div",
    { class: "vane-meter-row" },
    h("span", { class: "vane-meter-name" }, name),
    h("span", { class: "vane-meter-track", "aria-hidden": "true" }, fill),
    text,
  );
}
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`;
let ariaHead: HTMLElement | null = null;
function paintModLive(): void {
  const set = (k: ModSource | "shake", pct: number | null, text: string) => {
    const m = meters.get(k);
    if (!m) return;
    m.fill.style.setProperty(
      "--vane-p",
      `${Math.round(Math.max(0, Math.min(1, pct ?? 0)) * 100)}%`,
    );
    m.text.textContent = pct === null ? "—" : text;
  };
  set("energy", aria.energy, aria.energy === null ? "" : aria.energy.toFixed(2));
  set("tiltX", aria.tiltX === null ? null : (aria.tiltX + 1) / 2, signed(aria.tiltX ?? 0));
  set("tiltY", aria.tiltY === null ? null : (aria.tiltY + 1) / 2, signed(aria.tiltY ?? 0));
  set("heading", aria.heading, `${Math.round((aria.heading ?? 0) * 360)}°`);
  set(
    "shake",
    aria.tiltX === null ? null : shakeLevel,
    shakeLevel > 0.05 ? shakeLevel.toFixed(2) : "still",
  );
  if (ariaHead) ariaHead.textContent = ariaLine();
  if (place.on && where) {
    const s = placeSound(where, place.amount / 100);
    const v = placeValues(where, place.amount / 100);
    set("distance", s.u, s.u.toFixed(2));
    set("bearing", s.bearing / 360, `${Math.round(s.bearing)}°`);
    set(
      "latitude",
      Math.abs(where.lat) / 90,
      `${Math.abs(where.lat).toFixed(1)}° ${where.lat >= 0 ? "N" : "S"}`,
    );
    set("character", (field(where, 1) + 1) / 2, signed(v.character));
  } else for (const k of PLACE_SOURCES) set(k, null, "");
  const lv = globalLfos ? sourceValues() : {};
  for (const k of LFO_SOURCES) {
    const x = lv[k];
    set(k, x === undefined || x === null ? null : (x + 1) / 2, signed(x ?? 0));
  }
  if (lfoHead)
    lfoHead.textContent = !host?.globalLfos ? "Open VANE in the Studio" : "Set in the LFO module";
  if (lfoList) {
    const text = LFO_SOURCES.map(lfoRowName).join("\n");
    if (lfoList.textContent !== text) lfoList.textContent = text;
  }
}
let lfoHead: HTMLElement | null = null;
let lfoList: HTMLElement | null = null;
/** "LFO 1 · Sine 0.25 Hz". */
function lfoRowName(k: LfoSource): string {
  const i = lfoIndex(k);
  const l = globalLfos?.lfos[i];
  return l ? `LFO ${i + 1} · ${lfoSummary(l)}` : `LFO ${i + 1}`;
}
function ariaLine(): string {
  const name = ariaName();
  if (!host?.situationIn) return "Open VANE in the Studio";
  if (!name) return "No ARIA in this Studio";
  const st = ariaStatus;
  return [name, st?.station ?? "Ground", st?.state ?? "…"].join(" · ");
}

function compass(home: number | null): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 44 44");
  svg.setAttribute("class", "vane-compass");
  svg.setAttribute("role", "img");
  const ring = document.createElementNS(NS, "circle");
  for (const [k, v] of [
    ["cx", "22"],
    ["cy", "22"],
    ["r", "20"],
  ])
    ring.setAttribute(k, v);
  ring.setAttribute("class", "vane-compass-ring");
  const dot = document.createElementNS(NS, "circle");
  for (const [k, v] of [
    ["cx", "22"],
    ["cy", "22"],
    ["r", "1.5"],
  ])
    dot.setAttribute(k, v);
  dot.setAttribute("class", "vane-compass-dot");
  svg.append(ring, dot);
  if (home !== null) {
    const a = (home * Math.PI) / 180;
    const line = document.createElementNS(NS, "line");
    for (const [k, v] of [
      ["x1", "22"],
      ["y1", "22"],
      ["x2", String(22 + 18 * Math.sin(a))],
      ["y2", String(22 - 18 * Math.cos(a))],
    ])
      line.setAttribute(k, v);
    line.setAttribute("class", "vane-compass-needle");
    svg.append(line);
    svg.setAttribute("aria-label", `Home, Shelter Island, lies ${Math.round(home)}° from here`);
  } else svg.setAttribute("aria-label", "Shelter Island");
  return svg;
}

function sourceHead(title: string, right: HTMLElement | string): HTMLElement {
  return h("div", { class: "vane-src-head" }, h("span", { class: "vane-label" }, title), right);
}

/** One matrix cell: a bipolar amount, −100…+100, centred. Drag across it; double-click returns it to 0. */
function modCell(s: ModSource, k: SliderKey, index: number): HTMLElement {
  if (!opens(s, k))
    return h("span", {
      class: "vane-cell-mod",
      "data-off": "true",
      title: "Place keeps the score: Gate, Velocity and Accent only",
    });
  const cell = h("span", {
    class: "vane-cell-mod",
    role: "slider",
    tabindex: "0",
    "aria-label": `${SOURCE_NAMES[s]} to ${k[0].toUpperCase()}${k.slice(1)}`,
    "aria-valuemin": "-100",
    "aria-valuemax": "100",
  });
  cell.style.setProperty("--vane-ramp", `var(--nc-ui-slider-ramp-${index + 1})`);
  const bar = h("span", { class: "vane-cell-bar" });
  const thumb = h("span", { class: "vane-cell-thumb" });
  const text = h("span", { class: "vane-cell-text" });
  cell.append(
    h("span", { class: "vane-cell-track" }),
    h("span", { class: "vane-cell-mid" }),
    bar,
    thumb,
    text,
  );
  const show = (v: number) => {
    const amt = Math.round(v * 100);
    bar.style.setProperty("--vane-a", `${Math.min(0, amt) / 2 + 50}%`);
    bar.style.setProperty("--vane-w", `${Math.abs(amt) / 2}%`);
    thumb.style.setProperty("--vane-a", `${50 + amt / 2}%`);
    cell.dataset.set = amt ? "true" : "false";
    text.textContent = amt ? `${amt > 0 ? "+" : "−"}${Math.abs(amt)}` : "";
    cell.setAttribute("aria-valuenow", String(amt));
  };
  const get = () => state.mod.amounts[s]?.[k] ?? 0;
  const put = (v: number) => {
    const snapped = Math.abs(v) < 0.04 ? 0 : Math.round(v * 20) / 20;
    setMod(setAmount(state.mod, s, k, snapped), false);
    show(get());
  };
  show(get());
  const fromX = (e: PointerEvent) => {
    const r = cell.getBoundingClientRect();
    return Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
  };
  cell.addEventListener("pointerdown", (e) => {
    cell.setPointerCapture(e.pointerId);
    put(fromX(e));
  });
  cell.addEventListener("pointermove", (e) => {
    if (cell.hasPointerCapture(e.pointerId)) put(fromX(e));
  });
  cell.addEventListener("dblclick", () => put(0));
  cell.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 0.25 : 0.05;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") put(get() + step);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") put(get() - step);
    else if (e.key === "Home" || e.key === "Backspace" || e.key === "Delete" || e.key === "0")
      put(0);
    else return;
    e.preventDefault();
  });
  return cell;
}

// ---- PETRA's drums in the Modulation (Peter, 2026-12-03, "VANE — PETRA's drums in Modulation", approved)

/** The drum row whose shape the panel shows. */
let drumSel: HitVoice = "kick";
/** Each drum's last-bar ticks in the Sources, and the shape panel's plot (painted each frame). */
const drumTicks = new Map<DrumSource, { g: SVGGElement; text: HTMLElement; key: string }>();
let drumShape: { voice: HitVoice; handle: HitShapeHandle } | null = null;

/** A drum row's name: a button that shows its shape and opens it in the panel. */
function drumName(d: DrumSource): HTMLElement {
  const v = drumVoice(d);
  const b = h(
    "button",
    {
      type: "button",
      class: "vane-mod-name vane-drum-name",
      "data-drum": v,
      "aria-pressed": String(v === drumSel),
      title: "Shape this drum's row",
    },
    SOURCE_NAMES[d],
    h("span", { class: "vane-sub vane-drum-shape-text" }, hitShapeText(shapeOf(state.mod, v))),
  );
  b.addEventListener("click", () => {
    drumSel = v;
    paintMod();
  });
  return b;
}

const SVGNS = "http://www.w3.org/2000/svg";
/** The PETRA block: each drum playing (its last bar, hits per bar), then the selected row's shape. */
function drumBlock(rows: readonly DrumSource[]): HTMLElement {
  drumTicks.clear();
  const playing = DRUM_SOURCES.filter((d) => d !== "hits:any" && drumPerBar(d) > 0);
  const lines = playing.map((d) => {
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 160 14");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("vane-drum-ticks");
    const base = document.createElementNS(SVGNS, "line");
    base.setAttribute("x1", "0");
    base.setAttribute("x2", "160");
    base.setAttribute("y1", "13.5");
    base.setAttribute("y2", "13.5");
    const g = document.createElementNS(SVGNS, "g");
    svg.append(base, g);
    const text = h("span", { class: "vane-meter-value" }, "");
    drumTicks.set(d, { g, text, key: "" });
    return h(
      "div",
      { class: "vane-meter-row" },
      h("span", { class: "vane-meter-name" }, SOURCE_NAMES[d]),
      svg,
      text,
    );
  });
  const v = drumSel;
  const d = `hits:${v}` as DrumSource;
  const handle = createHitShape({
    id: `vane-drum-${v}`,
    shape: shapeOf(state.mod, v),
    voice: SOURCE_NAMES[d],
    markColor: "var(--vane-indigo)",
    onChange: (next) => {
      setMod(setShape(state.mod, v, next), false);
      const btn = modView.querySelector<HTMLElement>(`.vane-drum-name[data-drum="${v}"]`);
      if (btn?.firstChild)
        btn.firstChild.textContent = `${SOURCE_NAMES[d]} · ${hitShapeText(next)}`;
      syncDriver();
    },
  });
  drumShape = rows.includes(d) ? { voice: v, handle } : null;
  return h(
    "div",
    { class: "vane-src", "data-vane": "drums" },
    sourceHead(
      "PETRA · the drums",
      h("span", { class: "vane-mono" }, playing.length ? "Rhythm · playing" : "Nothing playing"),
    ),
    ...lines,
    h(
      "p",
      { class: "vane-note" },
      "The last bar of each drum in the pattern. A drum that isn't playing moves nothing.",
    ),
    ...(drumShape
      ? [
          h(
            "div",
            { class: "vane-drum-panel", "data-vane": "drum-shape" },
            h(
              "div",
              { class: "vane-src-head" },
              h("span", { class: "vane-label" }, `${SOURCE_NAMES[d]} · shape`),
              h("span", { class: "vane-sub" }, "for its whole row"),
            ),
            handle.el,
          ),
        ]
      : []),
  );
}

/** Each frame: every drum's last bar, and the shape panel's bar with the notes its row moves. */
function paintDrums(): void {
  if (!drumTicks.size && !drumShape) return;
  const beat = drumBeat();
  if (!Number.isFinite(beat)) return;
  const start = Math.floor(beat / 4) * 4 - 4;
  for (const [d, t] of drumTicks) {
    const key = `${hits.version}|${start}`;
    if (t.key === key) continue;
    t.key = key;
    const list = hits.between(drumVoice(d), start, start + 4);
    t.g.replaceChildren(
      ...list.map((x) => {
        const r = document.createElementNS(SVGNS, "rect");
        r.setAttribute("x", (((x.beat - start) / 4) * 158).toFixed(1));
        r.setAttribute("y", String(13 - (4 + 6 * x.velocity)));
        r.setAttribute("width", "2");
        r.setAttribute("height", String(4 + 6 * x.velocity));
        return r;
      }),
    );
    t.text.textContent = `${list.length} / bar`;
  }
  if (drumShape) {
    const v = drumShape.voice;
    const shape = shapeOf(state.mod, v);
    const lanes = state.mod.lane === null ? null : state.mod.lane;
    const notes = driver.sent
      .filter(
        (n) =>
          n.beat >= start &&
          n.beat < start + 4 &&
          (lanes === null || n.lane === lanes) &&
          n.lane !== HARVEST_ID,
      )
      .filter((n, i, all) => lanes !== null || n.lane === all[0]?.lane)
      .map((n) => {
        const x = hits.value(v, shape, n.beat);
        return { beat: n.beat, value: shape.shape === "step" ? (x + 1) / 2 : x };
      });
    drumShape.handle.plot(
      hits.between(v, start, start + 4),
      start,
      (b) => {
        const x = hits.value(v, shape, b);
        return shape.shape === "step" ? x : x;
      },
      `${hits.version}|${notes.length}`,
      notes,
    );
  }
}

function paintMod(): void {
  meters.clear();
  // ARIA
  ariaHead = h("span", { class: "vane-mono" }, ariaLine());
  const ariaBlock = h(
    "div",
    { class: "vane-src" },
    sourceHead("ARIA", ariaHead),
    ...ARIA_SOURCES.map((s) => meterRow(s, SOURCE_NAMES[s])),
    meterRow("shake", "Shake"),
    h(
      "p",
      { class: "vane-note" },
      "The ground, the phone in your hand: the situation moves the lanes around where you set them.",
    ),
  );
  // Place
  const toggle = h(
    "button",
    {
      class: "vane-toggle",
      type: "button",
      "aria-pressed": String(place.on),
      "data-vane": "place",
    },
    place.on ? "On" : "Off",
  );
  toggle.addEventListener("click", () => turnPlace(!place.on));
  const s = place.on && where ? placeSound(where, 1) : null;
  const whereLine = !place.on
    ? "Off: the lanes play as set."
    : placeStatus === "asking"
      ? "Finding your place…"
      : placeStatus === "blocked"
        ? "This browser said no to its location."
        : placeStatus === "none"
          ? "No location here."
          : where
            ? latLonText(where)
            : "…";
  const placeBlock = h(
    "div",
    { class: "vane-src" },
    sourceHead("Place", toggle),
    h(
      "div",
      { class: "vane-place" },
      compass(s ? s.home : null),
      h(
        "div",
        { class: "vane-place-text" },
        h("span", {}, whereLine),
        h("span", { class: "vane-mono" }, s ? placeOffsetText(s) : "SI 0 km"),
      ),
    ),
    ...PLACE_SOURCES.map((p) => meterRow(p, SOURCE_NAMES[p])),
    h(
      "p",
      { class: "vane-note" },
      "Your place colours how the lanes are played, never what they play: the notes and rhythms stay the score. It belongs to your browser, never to a song or a link.",
    ),
  );
  // Global LFOs (the Studio's; Peter, 2026-12-02)
  lfoHead = h("span", { class: "vane-sub" }, "");
  lfoList = h("span", { class: "vane-mono vane-lfo-list" }, LFO_SOURCES.map(lfoRowName).join("\n"));
  const lfoBlock = h(
    "div",
    { class: "vane-src", "data-vane": "global-lfos" },
    sourceHead("Global LFOs", lfoHead),
    ...LFO_SOURCES.map((k) => meterRow(k, `LFO ${lfoIndex(k) + 1}`)),
    lfoList,
    h(
      "p",
      { class: "vane-note" },
      "The Studio's four LFOs, in phase in every instrument. They move the lanes as they are shaped: never smoothed or held.",
    ),
  );
  // Moves
  const applies = select(
    "vane-applies",
    "Applies to",
    [
      { value: "all", label: "All lanes" },
      ...state.lanes.map((l, i) => ({ value: String(l.id), label: laneLabel(state, l) })),
    ],
    state.mod.lane === null || !state.lanes.some((l) => l.id === state.mod.lane)
      ? "all"
      : String(state.mod.lane),
    (v) => setMod({ lane: v === "all" ? null : Number(v) }),
  );
  const head = h(
    "div",
    { class: "vane-mod-grid vane-mod-head", "aria-hidden": "true" },
    h("span", {}),
    ...SLIDERS.map((k) => h("span", {}, k[0].toUpperCase() + k.slice(1))),
  );
  const drums = host?.onHits || drumsUsed(state.mod).length ? drumRows() : [];
  if (drums.length && !drums.some((d) => drumVoice(d) === drumSel)) drumSel = drumVoice(drums[0]);
  const rows = [...MOD_SOURCES.filter((src) => !isDrum(src)), ...drums].map((src) =>
    h(
      "div",
      {
        class: "vane-mod-grid vane-mod-row",
        "data-group": isDrum(src) ? "drum" : isPlace(src) ? "place" : isLfo(src) ? "lfo" : "aria",
        "data-first": String(
          src === PLACE_SOURCES[0] || src === LFO_SOURCES[0] || src === drums[0],
        ),
        ...(isDrum(src) && drumVoice(src) === drumSel ? { "data-selected": "" } : {}),
      },
      isDrum(src)
        ? drumName(src)
        : h(
            "span",
            { class: "vane-mod-name" },
            SOURCE_NAMES[src],
            " ",
            h(
              "span",
              { class: "vane-sub" },
              isPlace(src) ? "Place" : isLfo(src) ? "Studio" : "ARIA",
            ),
          ),
      ...SLIDERS.map((k, i) => modCell(src, k, i)),
    ),
  );
  const event = select("vane-event", "A shake, on the next bar", MOD_EVENTS, state.mod.event, (v) =>
    setMod({ event: v as ModEvent }, false),
  );
  const response = select("vane-response", "Response", MOD_RESPONSES, state.mod.response, (v) =>
    setMod({ response: v as ModResponse }, false),
  );
  const moves = h(
    "section",
    { class: "vane-moves", "aria-label": "Moves" },
    h(
      "div",
      { class: "vane-moves-head" },
      h("span", { class: "vane-label" }, "Moves"),
      h(
        "span",
        { class: "vane-sub" },
        "Drag across a cell: right pushes the slider up, left pulls it down. Around where you set it, never past its ends.",
      ),
      h("label", { class: "vane-inline" }, "Applies to", applies),
    ),
    head,
    ...rows,
    h(
      "div",
      { class: "vane-moves-foot" },
      h("label", { class: "vane-inline" }, "A shake, on the next bar", event),
      h("label", { class: "vane-inline" }, "Response", response),
    ),
  );
  modView.replaceChildren(
    h(
      "section",
      { class: "vane-sources", "aria-label": "Sources" },
      ariaBlock,
      placeBlock,
      lfoBlock,
      ...(drums.length ? [drumBlock(drums)] : []),
    ),
    moves,
  );
  paintModLive();
}

// ------------------------------------------------------------------------------------------------- paint and run

// ---- own Play (as CALLIOPE's)

/** This copy's id with the Studio's play owner ("vane", "vane#2"). */
const MY_ID = host?.instance ?? (INSTANCE === 1 ? "vane" : `vane#${INSTANCE}`);
const playOwner = host ? studioPlay() : null;
/** Out of this run of the clock: another instrument's own Play, LUPA alone, or VANE's own Stop. */
let sittingOut = false;
/** Whether this run of the clock includes VANE: the Studio's Play or its own. */
function startIncludes(): boolean {
  if (!host || !playOwner) return true;
  const owner = playOwner.owner();
  return owner === null || owner === "studio" || owner === MY_ID;
}
/** VANE plays now (its Play reads Stop). */
function playingNow(): boolean {
  return transport().running && driver.playing && !sittingOut;
}
/** Come into a running clock on the next step, the lanes where they would be (never restarted). */
function comeIn(): void {
  sittingOut = false;
  const t = transport();
  if (!t.running || driver.playing) return;
  driver.start(t.beatAt(Math.max(t.startTime ?? sharedNow(), sharedNow())), true);
}
function goOut(): void {
  sittingOut = true;
  if (driver.playing) driver.stop();
}
/** Stopped: start the Studio's clock with VANE alone. Running: come in (Play along) or go out (Stop). */
function ownPlay(): void {
  const t = transport();
  if (t.running) {
    if (playingNow()) {
      goOut();
      playOwner?.out?.(MY_ID);
    } else comeIn();
  } else {
    playOwner?.claim(MY_ID);
    sittingOut = false;
    (clock as unknown as { play?(r: { at: number }): boolean } | null)?.play?.({ at: sharedNow() });
  }
  paintStatus();
}
playOwner?.member?.(MY_ID, () => playingNow());
playOwner?.onAll(() => {
  if (sittingOut || !driver.playing) comeIn();
  paintStatus();
});
// A start decides again whether VANE is in (before the driver follows it).
clock?.onChange((c) => {
  if (c.kind === "start") {
    sittingOut = !startIncludes();
    // Each Drone's filter, from the beat the run starts (an instrument applies param controls while it plays).
    window.setTimeout(pushDrones, 0);
  }
});

function paintStatus(): void {
  const t = transport();
  const on = playingNow();
  const lupaJams = t.running && playOwner?.owner() === "looper";
  const canPlay = !!host && !!source && !!clock;
  ownPlayButton.hidden = !canPlay;
  const label = on ? "Stop" : t.running ? "Play along" : "Play";
  const key = `${on}|${label}`;
  if (ownPlayButton.dataset.key !== key) {
    ownPlayButton.dataset.key = key;
    ownPlayButton.dataset.on = String(on);
    ownPlayButton.setAttribute("aria-pressed", String(on));
    ownPlayButton.replaceChildren(
      h("span", { class: on ? "vane-stop-mark" : "vane-play-mark", "aria-hidden": "true" }),
      label,
    );
  }
  const l = lane(state.selected);
  const place = driver.place(l.id);
  const where = !host
    ? "Open VANE in the Studio to play it."
    : !source
      ? "This Studio is too old for VANE."
      : on
        ? lupaJams
          ? "In LUPA's loop."
          : "Playing."
        : t.running
          ? lupaJams
            ? "LUPA is looping. Play along to come in."
            : "The Studio plays without VANE. Play along to come in."
          : "Play plays VANE's lanes alone. The Studio's Play plays everything.";
  statusLine.textContent = `${where}  ${place ? `${laneLabel(state, l)} · step ${place.steps.toLocaleString()}` : ""}`;
}
// ---- Keys lanes played from VANE (Peter, 2026-12-03: "If I'm in a Lane and it's in Keys mode, I should be able to
// play the keyboard and hear the instrument it is targeting"). While a Keys lane is selected on the Lanes view, the
// Studio hands VANE's computer keys and MIDI keys to the instrument the lane listens to (its Keys from, else its own
// instrument): it plays them, reports them as played, and the lane arpeggiates what is held.

let keysRoutedTo: string | null = null;
/** Where the selected lane's keys are played, or null (not a Keys lane, or no instrument). */
function keysTarget(): string | null {
  if (view !== "lanes") return null;
  const l = state.lanes.find((x) => x.id === state.selected);
  if (!l || l.kind !== "arp" || l.source !== "keys") return null;
  return l.keysFrom ?? l.target ?? null;
}
function syncKeysRoute(): void {
  const to = keysTarget();
  if (to === keysRoutedTo) return;
  keysRoutedTo = to;
  try {
    host?.playKeysOn?.(to);
  } catch {
    // an older Studio
  }
}
/** Keys typed inside VANE's own frame go where the Studio's would (not into a field or a list being typed in). */
const typesHere = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName !== "INPUT") return false;
  const type = (el as HTMLInputElement).type;
  return !["range", "button", "checkbox", "radio", "submit"].includes(type);
};
for (const type of ["keydown", "keyup"] as const)
  document.addEventListener(type, (e) => {
    if (!keysRoutedTo || !host?.forwardKey) return;
    if (type === "keydown" && (e.ctrlKey || e.metaKey || e.isComposing || typesHere(e.target)))
      return;
    const taken = host.forwardKey(type, {
      code: e.code,
      key: e.key,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      repeat: e.repeat,
    });
    if (taken) e.preventDefault();
  });

function paint(): void {
  for (const [v, b] of viewButtons) b.setAttribute("aria-current", v === view ? "page" : "false");
  lanesView.hidden = view !== "lanes";
  modView.hidden = view !== "mod";
  catchView.hidden = view !== "catch";
  addButton.hidden = view !== "lanes";
  if (view === "lanes") {
    paintWeave();
    paintTable();
    paintOpen();
    paintDetail();
    placeOpen();
  } else if (view === "catch") paintCatch();
  else paintMod();
  paintStatus();
  addButton.disabled = state.lanes.length >= MAX_LANES;
  syncKeysRoute();
}

sync();
paint();
if (clock) followClock(clock, driver, sharedNow, { include: () => !sittingOut });
/** The instruments seen in the Studio this visit (a lane's instrument leaving is one seen, then gone). */
const seenTargets = new Set<string>(targets().map((t) => t.instance));
host?.onNotesTargets?.(() => {
  // A lane whose instrument left keeps its other settings; it plays nothing until one is picked. Only an instrument
  // seen and then gone counts: a Drone's new Synth is not in the list until it has loaded.
  const ids = new Set(targets().map((t) => t.instance));
  const gone = [...seenTargets].filter((t) => !ids.has(t));
  for (const t of ids) seenTargets.add(t);
  for (const t of gone) seenTargets.delete(t);
  let next = state;
  for (const l of state.lanes)
    if (l.target && gone.includes(l.target)) next = patchLane(next, l.id, { target: null });
  if (next.catcher.harvest.target && gone.includes(next.catcher.harvest.target))
    next = {
      ...next,
      catcher: { ...next.catcher, harvest: { ...next.catcher.harvest, target: null } },
    };
  apply(next);
  // A new Synth for a Drone has its strip and its filter now.
  pushDrones();
});
// Keys in: every hand-played note in the Studio; a change re-reads the Keys lanes on the next step.
host?.onPlayed?.((source, events) => {
  if (!Array.isArray(events) || !keys.take(source, events as PlayedLike[])) return;
  if (state.lanes.some((l) => l.source === "keys" && l.keysFrom === source)) {
    syncDriver();
    paintHeld();
  }
});
// The pump runs off a worker's clock (nc-clock createTicker), so a busy or hidden page doesn't slow its timer; a stall
// on the page itself stretches the driver's lead (driver.ts MAX_AHEAD_S).
createTicker(
  () => {
    modTick();
    driver.pump();
    driveDroneMods();
  },
  { intervalMs: TICK_MS },
).start();
reportUses();
syncWants();
host?.onSituationSources?.(() => {
  wantsKey = "";
  syncWants();
  if (view === "mod") paintMod();
});
window.addEventListener("storage", (e) => {
  if (e.key !== PLACE_KEY) return;
  place = readPlace();
  if (place.on) locate();
  if (view === "mod") paintMod();
});
if (place.on) locate();
let lastStatus = 0;
const frame = (ts: number) => {
  if (view === "lanes") {
    drawWeave();
    drawOpen(ts);
    drawDroneSee();
    paintModBands(true);
  } else if (view === "catch") drawCatch();
  else if (view === "mod") paintDrums();
  if (ts - lastStatus > 250) {
    lastStatus = ts;
    paintStatus();
    if (view === "mod") paintModLive();
    else if (view === "catch") paintCatchLive();
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  colors = null;
});
new MutationObserver(() => {
  colors = null;
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-nc-theme", "data-nc-skin"],
});
// Tests and the console: the Drone's Mod as it runs.
(window as Window & { __vane?: unknown }).__vane = {
  state: () => state,
  /** What each lane sent lately (beats, notes), and PETRA's hits as heard (tests). */
  sent: () => driver.sent.slice(),
  hits: () => ({ knownTo: hitsKnownTo, hat: hits.between("hat", -1e9, 1e9).map((h) => h.beat) }),
  lfos: () => globalLfos,
  modsLive: () => [...modsLive.keys()],
  live: () => Object.fromEntries(live),
  now: (id: number) => {
    const l = state.lanes.find((x) => x.id === id);
    return l ? droneMoved(l, sourcesNow()) : null;
  },
};
