/**
 * VANE's driver: runs one nc-notes ArpLane per lane on the Studio clock and sends each lane's notes to its own
 * instrument over the notes bus, a little ahead of time (AHEAD_S), never "play now".
 *
 * The lanes never restart (Peter, 2026-12-01). A setting changes the lane in place and lands on the first step not
 * yet sent. AHEAD_S is short (a quarter second: ASTRID's 150 ms lookahead plus margin) so a slider is heard quickly
 * without resending. Stop keeps every lane's place; Play from an earlier bar moves the grid there (ArpLane.seek).
 *
 * Pure: no DOM, no timers. The page calls pump() from a ticker and setLanes() on every change.
 */
import {
  ArpLane,
  type ArpLaneSettings,
  type HitVoice,
  type LaneStep,
  type NoteEvent,
  type NotesOffReason,
  seededRandom,
} from "@netcomposer/nc-notes";

/** How far ahead of now the driver sends (s). */
export const AHEAD_S = 0.25;
/** Its tick (ms). */
export const TICK_MS = 20;
/**
 * A stall on the page (scrolling, a repaint; Peter, 2026-12-02: "occasionally hiccup … connected to movements in the
 * browser") shows as a long gap between pumps: the lead then stretches to cover a stall that size, up to this, and
 * relaxes after STALL_CALM_S without one (as ASTRID's scheduler does).
 */
export const MAX_AHEAD_S = 0.5;
export const STALL_CALM_S = 8;

export interface TransportLike {
  readonly running: boolean;
  readonly startTime: number | null;
  beatAt(time: number): number;
  timeAt(beat: number): number;
}

/** Where the notes go (the Studio's notes bus source). */
export interface NotesSink {
  send(events: readonly NoteEvent[], target: string): void;
  off(reason?: NotesOffReason, atBeat?: number): void;
  restart(): void;
}

/** One lane as the driver needs it. */
export interface LaneSpec {
  id: number;
  target: string | null;
  /** Heard (not muted, not soloed away). */
  on: boolean;
  /** 0–1, multiplies each note's velocity. */
  level: number;
  /** In the weave but not sent (the Catcher's "Sources: silent"): it plays on, for the Catcher only. */
  quiet?: boolean;
  settings: Partial<ArpLaneSettings>;
  /**
   * A Drone's Mod lines (drone-mod.ts): its settings and level at a beat. Read at the start of each slice of at most
   * MOD_SLICE beats, so a modulated Rate, Note, Gate or Level lands on the next note, never mid-note.
   */
  modulate?: (beat: number) => { settings: Partial<ArpLaneSettings>; level: number };
  /** How often `modulate` is read (beats; default MOD_SLICE). PETRA's drums read it on a 1/48 grid, so each note
   * on the grid takes the drums at its own beat. */
  slice?: number;
  /**
   * Rate "on each PETRA hit" (Peter, 2026-12-03: "a note change to the hi hat"): the lane steps on each hit of this
   * drum instead of its rate grid (nc-notes ArpLane.stepAt), keeping its place. Null or absent: its rate.
   */
  clock?: HitVoice | null;
}

/** The hits a clocked lane steps on (the Studio's hits bus, nc-notes HitTrack). */
export interface HitsSource {
  /** Every hit of `voice` in [from, to). */
  between(voice: HitVoice, from: number, to: number): readonly { beat: number }[];
  /** The drum has told every hit before this beat (−Infinity: nothing yet). */
  knownTo(): number;
}

/** A modulated lane is read at least this often (beats). */
export const MOD_SLICE = 1 / 8;

export interface DriverOptions {
  transport: () => TransportLike;
  sink: NotesSink;
  /** Shared time now (s), the clock's timebase. */
  now: () => number;
  aheadSec?: number;
  /** A lane's random seed (default: its id, so a lane repeats as it did). */
  seed?: (id: number) => number;
  /** After each pump: what every lane in the weave played in it (sent or quiet), and the beat it reached. */
  onSteps?: (played: readonly Sent[], until: number) => void;
  /** PETRA's hits, for lanes clocked by a drum. */
  hits?: HitsSource;
}

interface Live {
  lane: ArpLane;
  spec: LaneSpec;
  /** A drum-clocked lane: hits before this beat are stepped. */
  hitTo: number;
  /** Its last gap between hits (beats), for Gate when the next hit isn't told yet. */
  gap: number;
}

/** A clocked lane's first gap guess (a 1/8). */
const FIRST_GAP = 0.5;

/** A sent note, for the page's lane views (what sounds when). */
export interface Sent {
  lane: number;
  beat: number;
  length: number;
  note: number;
  downbeat: boolean;
  /** Not sent (Sources: silent). */
  quiet?: boolean;
}

export class Driver {
  private lanes = new Map<number, Live>();
  private playingNow = false;
  /** Sent up to (not including) this beat. */
  private to = 0;
  private hit = 0;
  private readonly baseAhead: number;
  private ahead: number;
  private lastPump: number | null = null;
  private calmAt = 0;
  /** Notes sent lately (the page reads and trims it). */
  sent: Sent[] = [];
  readonly stats = { sent: 0, runs: 0 };

  constructor(private readonly o: DriverOptions) {
    this.baseAhead = o.aheadSec ?? AHEAD_S;
    this.ahead = this.baseAhead;
  }

  /** How far ahead it sends now (s): the base, or more after a stall. */
  get lead(): number {
    return this.ahead;
  }

  get playing(): boolean {
    return this.playingNow;
  }
  get sentTo(): number {
    return this.to;
  }
  /** A lane's place (steps taken, notes played), for the page. */
  place(id: number): { steps: number; played: number } | null {
    return this.lanes.get(id)?.lane.place ?? null;
  }

  /**
   * What a lane will likely play next, from where it has sent to up to `toBeat` (Living lanes, Peter 2026-12-03: "what
   * each lane will play next, faint"). A copy of its ArpLane at its place, run ahead with its own seed: exact for
   * every order but Random and Range's chance, which are a guess. Null for a lane stepped by a drum (its steps wait
   * for hits) or not in the driver.
   */
  preview(id: number, toBeat: number): LaneStep[] | null {
    const live = this.lanes.get(id);
    if (!live || live.spec.clock) return null;
    const copy = new ArpLane({
      random: seededRandom((this.o.seed?.(id) ?? id * 7919) + live.lane.place.steps),
      settings: live.lane.settings,
    });
    // The copy starts where the lane is in its pattern (ArpLane keeps these counts private; its own `place` reads them).
    const at = copy as unknown as { taken: number; played: number };
    at.taken = live.lane.place.steps;
    at.played = live.lane.place.played;
    return this.to < toBeat ? copy.steps(this.to, toBeat) : [];
  }

  /** The lanes now. A lane kept by id keeps its ArpLane (its place); a new id makes one; a missing id is dropped. */
  setLanes(specs: readonly LaneSpec[]): void {
    const keep = new Set(specs.map((s) => s.id));
    for (const id of [...this.lanes.keys()]) if (!keep.has(id)) this.lanes.delete(id);
    for (const spec of specs) {
      const live = this.lanes.get(spec.id);
      if (live) {
        const was = live.spec.clock ?? null;
        live.lane.set(spec.settings);
        live.spec = spec;
        const now = spec.clock ?? null;
        // Clocked from here on, or back on the rate grid from here: the lane keeps its place either way.
        if (now !== was) {
          if (now) live.hitTo = this.to;
          else if (this.playingNow) live.lane.seek(this.to);
        }
      } else {
        const lane = new ArpLane({
          random: seededRandom(this.o.seed?.(spec.id) ?? spec.id * 7919),
          settings: spec.settings,
        });
        if (this.playingNow) lane.seek(this.to);
        this.lanes.set(spec.id, { lane, spec, hitTo: this.to, gap: FIRST_GAP });
      }
    }
  }

  /** The clock started at `beat` (join: it was already running). Every lane goes on from its place. */
  start(beat: number, join: boolean): void {
    this.playingNow = true;
    this.to = beat;
    this.stats.runs++;
    if (!join) this.o.sink.restart();
    for (const live of this.lanes.values()) {
      live.lane.seek(beat);
      live.hitTo = beat;
    }
    this.pump();
  }

  stop(): void {
    if (!this.playingNow) return;
    this.playingNow = false;
    this.o.sink.off("stop");
  }

  /** Send every lane's steps up to AHEAD_S from now. */
  pump(): void {
    const now = this.o.now();
    const gap = this.lastPump === null ? 0 : now - this.lastPump;
    this.lastPump = now;
    if (gap > this.ahead * 0.5) {
      this.ahead = Math.min(MAX_AHEAD_S, Math.max(this.ahead, gap + 0.15));
      this.calmAt = now + STALL_CALM_S;
    } else if (this.ahead > this.baseAhead && now >= this.calmAt) this.ahead = this.baseAhead;
    if (!this.playingNow) return;
    const t = this.o.transport();
    if (!t.running) return;
    const until = t.beatAt(now + this.ahead);
    if (!(until > this.to)) return;
    const played: Sent[] = [];
    for (const live of this.lanes.values()) {
      const { lane, spec } = live;
      const steps: (LaneStep & { level: number })[] = [];
      const clock = spec.clock ?? null;
      if (clock) {
        // On each hit of the drum, as far as the drum has told (a hit told late, after its window went, is lost).
        const hits = this.o.hits;
        const end = hits ? Math.min(until, hits.knownTo()) : live.hitTo;
        if (hits && end > live.hitTo) {
          const list = hits.between(clock, live.hitTo, end);
          for (const h of list) {
            const next = hits.between(clock, h.beat + 1e-3, h.beat + 4)[0];
            if (next) live.gap = Math.max(1 / 64, next.beat - h.beat);
            let level = spec.level;
            if (spec.modulate) {
              const m = spec.modulate(h.beat);
              lane.set(m.settings);
              level = m.level;
            }
            steps.push({ ...lane.stepAt(h.beat, live.gap), level });
          }
          live.hitTo = end;
        }
      } else if (spec.modulate) {
        for (let b = this.to, guard = 0; b < until - 1e-9 && guard < 4096; guard++) {
          const m = spec.modulate(b);
          lane.set(m.settings);
          const next = Math.min(
            until,
            Math.floor((b + 1e-9) / (spec.slice ?? MOD_SLICE)) * (spec.slice ?? MOD_SLICE) +
              (spec.slice ?? MOD_SLICE),
          );
          for (const s of lane.steps(b, next)) steps.push({ ...s, level: m.level });
          b = next;
        }
      } else for (const s of lane.steps(this.to, until)) steps.push({ ...s, level: spec.level });
      if (!spec.on) continue;
      const send = !!spec.target && !spec.quiet;
      const events: NoteEvent[] = [];
      for (const s of steps) {
        if (s.midi === null) continue;
        const one: Sent = {
          lane: spec.id,
          beat: s.beat,
          length: s.lengthBeats,
          note: s.midi,
          downbeat: s.downbeat,
          ...(send ? {} : { quiet: true }),
        };
        this.sent.push(one);
        played.push(one);
        if (!send) continue;
        const span = clock ? live.gap : lane.stepBeats;
        const gate = Math.max(0.1, Math.min(1, s.lengthBeats / span));
        events.push({
          note: s.midi,
          velocity: Math.max(0, Math.min(1, s.velocity * s.level)),
          startBeat: s.beat,
          lengthBeats: s.lengthBeats,
          role: "arp",
          offsetSec: 0,
          spanBeats: span,
          gate,
          hit: ++this.hit,
          root: s.midi,
        });
      }
      if (events.length && spec.target) {
        this.stats.sent += events.length;
        this.o.sink.send(events, spec.target);
      }
    }
    this.to = until;
    this.o.onSteps?.(played, until);
    if (this.sent.length > 2000) this.sent.splice(0, this.sent.length - 2000);
  }
}
