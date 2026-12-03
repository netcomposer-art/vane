import { HitTrack, type NoteEvent } from "@netcomposer/nc-notes";
import { describe, expect, it } from "vitest";
import { Driver, type LaneSpec } from "../src/driver";
import { defaultLane, laneSettings } from "../src/state";

/** 120 BPM: two beats a second, from time 0. */
function rig(specs: LaneSpec[]) {
  let now = 0;
  const sent: { target: string; events: NoteEvent[] }[] = [];
  const offs: string[] = [];
  const transport = {
    running: true,
    startTime: 0,
    beatAt: (t: number) => t * 2,
    timeAt: (b: number) => b / 2,
  };
  const d = new Driver({
    transport: () => transport,
    now: () => now,
    sink: {
      send: (events, target) => sent.push({ target, events: [...events] }),
      off: (reason) => offs.push(String(reason)),
      restart: () => offs.push("restart"),
    },
  });
  d.setLanes(specs);
  return {
    d,
    sent,
    offs,
    at(t: number) {
      now = t;
      d.pump();
    },
    notes: (target?: string) =>
      sent.filter((s) => !target || s.target === target).flatMap((s) => s.events),
  };
}
const spec = (id: number, target: string, patch = {}): LaneSpec => {
  const l = { ...defaultLane(id, target), ...patch };
  return { id, target, on: true, level: 1, settings: laneSettings(l) };
};

describe("VANE driver", () => {
  it("sends each lane to its own instrument, a quarter second ahead, on the grid", () => {
    const r = rig([spec(1, "astrid-synth#1"), spec(2, "nyx#1", { interval: 4 })]);
    r.d.start(0, false);
    for (let t = 0; t <= 2; t += 0.02) r.at(t);
    const a = r.notes("astrid-synth#1");
    const n = r.notes("nyx#1");
    expect(a.slice(0, 4).map((e) => e.startBeat)).toEqual([0, 0.5, 1, 1.5]);
    expect(n.slice(0, 3).map((e) => e.startBeat)).toEqual([0, 1, 2]);
    expect(a.slice(0, 4).map((e) => e.note)).toEqual([60, 64, 67, 60]);
    // never more than AHEAD_S (0.25 s = half a beat at 120) past now
    expect(Math.max(...a.map((e) => e.startBeat))).toBeLessThan(2 * 2 + 0.5 + 1e-9);
  });

  it("a slider change lands on the next unsent step and never restarts the lane", () => {
    const r = rig([spec(1, "astrid-synth#1")]);
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    const before = r.notes().length;
    r.d.setLanes([spec(1, "astrid-synth#1", { chord: "minor" })]);
    for (let t = 1.02; t <= 2; t += 0.02) r.at(t);
    const notes = r.notes().map((e) => e.note);
    // C major up: 60 64 67 60 64 …; after the change C minor keeps its place (the 64 slot becomes 63)
    expect(notes.slice(0, before).every((n) => [60, 64, 67].includes(n))).toBe(true);
    expect(notes.slice(before).some((n) => n === 63)).toBe(true);
    expect(r.offs).toEqual(["restart"]);
    expect(r.d.place(1)?.steps).toBe(notes.length);
  });

  it("Stop keeps each lane's place; Play from the top moves the grid there", () => {
    const r = rig([spec(1, "astrid-synth#1")]);
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    const played = r.d.place(1)!.played;
    r.d.stop();
    expect(r.offs.at(-1)).toBe("stop");
    r.d.start(0, false);
    r.at(0);
    const first = r.sent.at(-1)!.events[0];
    expect(first.startBeat).toBe(0);
    expect(r.d.place(1)!.played).toBeGreaterThan(played);
  });

  it("a muted lane keeps counting but sends nothing; a lane with no instrument sends nothing", () => {
    const r = rig([
      { ...spec(1, "astrid-synth#1"), on: false },
      { ...spec(2, "x"), target: null },
    ]);
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    expect(r.sent.length).toBe(0);
    expect(r.d.place(1)!.steps).toBeGreaterThan(0);
  });

  it("Level scales velocity", () => {
    const r = rig([{ ...spec(1, "astrid-synth#1", { velocity: 0.8, accent: 0 }), level: 0.5 }]);
    r.d.start(0, false);
    r.at(0.2);
    expect(r.notes()[0].velocity).toBeCloseTo(0.4);
  });
});

describe("VANE driver: the Catcher's feed (Peter, 2026-12-01)", () => {
  it("a quiet lane plays on for the Catcher but sends nothing; every pump reports what was played", () => {
    const r = rig([spec(1, "astrid-synth#1"), { ...spec(2, "nyx#1"), quiet: true }]);
    const heard: number[] = [];
    (r.d as unknown as { o: { onSteps: (p: { lane: number }[]) => void } }).o.onSteps = (p) =>
      heard.push(...p.map((x) => x.lane));
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    expect(r.notes("nyx#1")).toHaveLength(0);
    expect(r.notes("astrid-synth#1").length).toBeGreaterThan(0);
    expect(heard).toContain(1);
    expect(heard).toContain(2);
    expect(r.d.sent.some((s) => s.lane === 2 && s.quiet)).toBe(true);
  });

  it("a lane clocked by the hi-hat steps on each hat, keeps its place, and only as far as the drum has told", () => {
    let now = 0;
    const sent: NoteEvent[] = [];
    const transport = {
      running: true,
      startTime: 0,
      beatAt: (t: number) => t * 2,
      timeAt: (b: number) => b / 2,
    };
    const hits = new HitTrack();
    let knownTo = Number.NEGATIVE_INFINITY;
    const d = new Driver({
      transport: () => transport,
      now: () => now,
      sink: { send: (events) => sent.push(...events), off: () => {}, restart: () => {} },
      hits: { between: (v, a, b) => hits.between(v, a, b), knownTo: () => knownTo },
    });
    const lane = { ...spec(1, "astrid-synth#1"), clock: "hat" as const };
    d.setLanes([lane]);
    d.start(0, false);
    // Hats on 0, 0.75, 1, 1.5 (a swung, uneven line), told up to beat 1.2 so far.
    hits.add([0, 0.75, 1, 1.5].map((beat) => ({ beat, voice: "hat" as const, velocity: 1 })));
    knownTo = 1.2;
    for (let t = 0; t <= 2; t += 0.02) {
      now = t;
      d.pump();
    }
    expect(sent.map((e) => e.startBeat)).toEqual([0, 0.75, 1]);
    expect(sent.map((e) => e.note)).toEqual([60, 64, 67]);
    // Gate: a share of the gap to the next hat (0.75 → 1: a quarter beat).
    expect(sent[1].lengthBeats).toBeCloseTo(0.25 * 0.685, 3);
    knownTo = 4;
    now += 0.02;
    d.pump();
    expect(sent.map((e) => e.startBeat)).toEqual([0, 0.75, 1, 1.5]);
    // Back on its rate: the grid from where the driver is, the melody where it was.
    d.setLanes([{ ...lane, clock: null }]);
    now = 3;
    d.pump();
    const after = sent.slice(4);
    expect(after[0].note).toBe(64);
  });
});

describe("PETRA's drums move a lane at each note's beat (Peter, 2026-12-03, approved)", () => {
  it("a 1/16 lane reads its modulate on a 1/48 grid: each note gets its own beat", () => {
    const read: number[] = [];
    const base = spec(1, "astrid-synth#1", { interval: 16 });
    const r = rig([
      {
        ...base,
        slice: 1 / 48,
        modulate: (beat: number) => {
          read.push(beat);
          return {
            settings: base.settings,
            level: Math.abs(beat - Math.round(beat)) < 1e-9 ? 1 : 0.5,
          };
        },
      },
    ]);
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    const n = r.notes();
    const on: number[] = [];
    const off: number[] = [];
    for (const e of n.slice(0, 8)) {
      expect(read.some((b) => Math.abs(b - e.startBeat) < 1e-9)).toBe(true);
      (Math.abs(e.startBeat - Math.round(e.startBeat)) < 1e-9 ? on : off).push(e.velocity);
    }
    // The notes on the beat took level 1, the others 0.5: each read at its own beat.
    expect(Math.min(...on)).toBeGreaterThan(1.8 * Math.max(...off));
  });
});

describe("Living lanes: what a lane will play next (Peter, 2026-12-03, approved)", () => {
  it("the preview is what the lane then plays, for an order without chance", () => {
    const r = rig([spec(1, "astrid-synth#1", { shape: 0, shapes: ["up", "down"] })]);
    r.d.start(0, false);
    for (let t = 0; t <= 1; t += 0.02) r.at(t);
    const from = r.d.sentTo;
    const ahead = r.d.preview(1, from + 4) ?? [];
    expect(ahead.length).toBeGreaterThan(4);
    expect(ahead[0].beat).toBeGreaterThanOrEqual(from - 1e-9);
    for (let t = 1; t <= 4; t += 0.02) r.at(t);
    const played = r
      .notes("astrid-synth#1")
      .filter((e) => e.startBeat >= from - 1e-9 && e.startBeat < from + 4);
    const guessed = ahead.filter((s) => s.midi !== null && s.beat < r.d.sentTo);
    expect(guessed.map((s) => [s.beat, s.midi])).toEqual(
      played.filter((e) => e.startBeat < r.d.sentTo).map((e) => [e.startBeat, e.note]),
    );
  });
  it("leaves the lane where it was", () => {
    const r = rig([spec(1, "astrid-synth#1")]);
    r.d.start(0, false);
    r.at(0.5);
    const before = r.d.place(1);
    r.d.preview(1, r.d.sentTo + 8);
    expect(r.d.place(1)).toEqual(before);
  });
});
