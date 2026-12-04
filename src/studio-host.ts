/**
 * VANE's side of the Studio bridge (nc-studio src/bridge.ts is the other side). VANE makes no sound: it takes the
 * Studio's clock and is a note source on the notes bus (nc-notes' notes contract v1), sending each lane to its own
 * instrument. Standalone (no Studio, or one too old to have a notes bus) it gets null and only edits.
 *
 * Trimmed from CALLIOPE's studio-host.ts (the same bridge, the parts VANE uses).
 */
import type {
  ControlEvent,
  GlobalLfos,
  NoteEvent,
  NotesOffReason,
  TargetRole,
} from "@netcomposer/nc-notes";
import type { SituationWants } from "@netcomposer/nc-situation";
import type { ClockLike } from "./clock-follow";

/** One Insert (Hack) on a channel, as the Studio hands it over. */
export interface StudioInsert {
  ref: string;
  type: string;
  label: string;
  bypass: boolean;
  dials: StudioInsertDial[];
}
export interface StudioInsertDial {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number | null;
  value: number;
  text: string;
  options?: { value: number; label: string }[];
  more?: true;
  log?: true;
}

/** How VANE plays one target. */
export interface StudioNotesTargetSetting {
  role: TargetRole;
  on: boolean;
  transpose?: number;
}

/** VANE's handle on the notes bus (nc-studio NotesSource). */
export interface StudioNotesSource {
  readonly id: string;
  readonly name: string;
  /** `target`: only that instance gets these events (each lane plays its own instrument). */
  send(events: readonly NoteEvent[], target?: string): void;
  restart(): void;
  off(reason?: NotesOffReason, atBeat?: number): void;
  /** Controls (nc-notes `controls`): the Drone's `param` events move its instrument's filter. */
  sendControls?(events: readonly ControlEvent[], target?: string): void;
  setTarget(target: string, setting: StudioNotesTargetSetting): void;
  removeTarget(target: string): void;
  remove(): void;
  /** What plays now and next, for the Studio's status chip (null: nothing). */
  status?(status: { now: string; next: string } | null): void;
}

/** One of the Studio's instances, as a possible target. */
export interface StudioNotesTarget {
  readonly instance: string;
  readonly name: string;
  readonly type: string;
  readonly n: number;
  readonly takesNotes: boolean;
  readonly takesPitch?: boolean;
  readonly layerOnly?: boolean;
}

export interface StudioHost {
  readonly instance?: string;
  storageKey?(base: string): string;
  readonly clock?: ClockLike;
  notesSource?(name: string): StudioNotesSource;
  notesTargets?(): StudioNotesTarget[];
  onNotesTargets?(listener: () => void): () => void;
  /** The situation bus (ARIA's signals): listen, saying what is wanted. Each message is foreign: check it. */
  situationIn?(receiver: (message: unknown) => void, wants: SituationWants): () => void;
  /** The situation sources now ("ARIA 1"). */
  situationSources?(): { id: string; name: string }[];
  onSituationSources?(listener: () => void): () => void;
  /** The hits bus (PETRA as a modulation source): every drum hit about to play, with its beat (nc-notes `hits`). */
  onHits?(listener: (message: unknown) => void): () => void;
  /** Hear what is played by hand on every instance (nc-notes `played`): the source instance and its events. */
  onPlayed?(listener: (source: string, events: unknown[]) => void): () => void;
  /** Add an instrument (its tab not shown): `{ v: 1, type: "astrid-synth" }`; the new instance id, or null. */
  addInstrument?(request: { v: 1; type: string }): string | null;
  /** An instrument's Mix sends (A · Reverb, B · Delay), 0–1 from off to 0 dB; null: no strip. */
  mixSends?(instance: string): { a: number; b: number } | null;
  setMixSends?(instance: string, sends: { a?: number; b?: number }): void;
  /** While VANE's tab shows, the Studio hands its play keys and MIDI keys to `target` (null: VANE's own). */
  playKeysOn?(target: string | null): void;
  /** A key pressed inside VANE's frame, handed on to where its keys go; true when taken. */
  forwardKey?(
    type: "keydown" | "keyup",
    event: { code: string; key?: string; shiftKey?: boolean; altKey?: boolean; repeat?: boolean },
  ): boolean;
  /** The Mix's Delay B (shared): the time it plays in beats and its Feedback (0–90); set its time; hear changes. */
  mixDelay?(): { beats: number; feedback: number } | null;
  setMixDelay?(beats: number): { beats: number; feedback: number } | null;
  onMixDelay?(listener: (delay: { beats: number; feedback: number } | null) => void): () => void;
  /** An instrument's Inserts in the Mix (its channel's Hacks): every effect, every dial (nc-studio ModuleInsert). */
  mixInserts?(instance: string): StudioInsert[] | null;
  /** An EQ Insert's graph: the Mix's own nc-ui eqGraph control (bands, the exact curve, the spectrum). */
  mixInsertEqGraph?(instance: string, ref: string): unknown | null;
  setMixInsert?(
    instance: string,
    ref: string,
    key: string,
    value: number,
  ): { value: number; text: string } | null;
  onMixInserts?(listener: (instance: string) => void): () => void;
  /** The Studio's AudioContext: the Global LFOs' Hz run on its time. */
  readonly ctx?: AudioContext;
  /** The Studio's four Global LFOs (nc-notes global-lfo.ts), as set in the LFO module; absent on older Studios. */
  globalLfos?(): GlobalLfos;
  onGlobalLfos?(listener: (lfos: GlobalLfos) => void): () => void;
  /** Which Global LFOs VANE's Mod lines pick, for the LFO module's "Used by". */
  reportLfoUse?(uses: { lfo: number; label: string }[]): void;
}

/** Who started the Studio's clock (nc-studio play-owner.ts): an instrument's own Play plays it alone. */
export interface StudioPlay {
  owner(): string | null;
  claim(id: string): void;
  onAll(listener: () => void): () => void;
  member?(id: string, isIn: () => boolean): () => void;
  out?(id: string): void;
}

interface StudioApi {
  readonly version: number;
  attach(app: string, options?: { instance?: number }): StudioHost | null;
  readonly play?: StudioPlay;
}

/** The Studio's play owner (null: standalone, or a Studio without one). */
export function studioPlay(): StudioPlay | null {
  try {
    if (typeof window === "undefined" || window.parent === window) return null;
    const api = (window.parent as Window & { ncStudio?: StudioApi }).ncStudio;
    return api && api.version === 1 ? (api.play ?? null) : null;
  } catch {
    return null;
  }
}

/** This copy's instance number (`?instance=<n>` on its URL), 1 by default. */
export function studioInstance(): number {
  try {
    const n = Number(new URLSearchParams(window.location.search).get("instance"));
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 1;
  } catch {
    return 1;
  }
}

let cached: StudioHost | null | undefined;

/** Attach to the Studio as `app` (null: standalone, or a Studio without what VANE needs). */
export function studioHost(app: string, instance: number = studioInstance()): StudioHost | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    if (typeof window === "undefined" || window.parent === window) return cached;
    const api = (window.parent as Window & { ncStudio?: StudioApi }).ncStudio;
    if (api && api.version === 1) cached = api.attach(app, { instance });
  } catch {
    // A cross-origin parent throws on property access: not the Studio.
  }
  return cached;
}
