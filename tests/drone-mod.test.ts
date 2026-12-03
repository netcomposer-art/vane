import { DEFAULT_GLOBAL_LFOS } from "@netcomposer/nc-notes";
import { describe, expect, it } from "vitest";
import { Driver, type LaneSpec, MOD_SLICE } from "../src/driver";
import {
  type DroneSourcesNow,
  depthText,
  droneOpens,
  droneSourceName,
  droneSourceValue,
  insertModKey,
  lfoUses,
  modBand,
  modOffset,
  sanitizeDroneMods,
  setDroneMod,
} from "../src/drone-mod";
import { defaultDrone, sanitizeState } from "../src/state";

const at = (over: Partial<DroneSourcesNow> = {}): DroneSourcesNow => ({
  lfos: DEFAULT_GLOBAL_LFOS,
  beat: 0,
  seconds: 1,
  bpm: 120,
  values: { energy: 0.5, distance: 0.4 },
  ...over,
});

describe("Drone Mod lines", () => {
  it("Place never moves Rate or Note", () => {
    expect(droneOpens("distance", "rate")).toBe(false);
    expect(droneOpens("bearing", "note")).toBe(false);
    expect(droneOpens("distance", "cutoff")).toBe(true);
    expect(droneOpens("lfo1", "rate")).toBe(true);
    expect(setDroneMod({}, "note", { src: "distance" })).toEqual({});
  });

  it("sanitizes: Off and unknown keys dropped, depth clamped, Insert keys kept with their base", () => {
    const m = sanitizeDroneMods({
      cutoff: { src: "lfo1", depth: 3 },
      gate: { src: "off", depth: 0.5 },
      bogus: { src: "lfo2", depth: 0.5 },
      "ins:fx-1|rate": { src: "energy", depth: -0.4, base: 0.3 },
      rate: { src: "distance", depth: 0.5 },
    });
    expect(m).toEqual({
      cutoff: { src: "lfo1", depth: 1 },
      "ins:fx-1|rate": { src: "energy", depth: -0.4, base: 0.3 },
    });
    expect(insertModKey("fx-1", "rate")).toBe("ins:fx-1|rate");
  });

  it("a new line starts at a quarter; Off clears it", () => {
    const m = setDroneMod({}, "cutoff", { src: "lfo2" });
    expect(m.cutoff).toEqual({ src: "lfo2", depth: 0.25 });
    expect(setDroneMod(m, "cutoff", { src: "off" })).toEqual({});
  });

  it("reads the Global LFOs on the Studio's clock, and ARIA and Place", () => {
    // LFO 1: sine 0.25 Hz; at 1 s it is a quarter cycle in: the top.
    expect(droneSourceValue("lfo1", at())).toBeCloseTo(1, 5);
    expect(droneSourceValue("energy", at())).toBe(0.5);
    expect(droneSourceValue("tiltX", at())).toBeNull();
    expect(droneSourceValue("lfo1", at({ lfos: null }))).toBeNull();
    expect(modOffset({ src: "lfo1", depth: 0.4 }, at())).toBeCloseTo(0.4, 5);
    expect(modOffset({ src: "tiltX", depth: 0.4 }, at())).toBe(0);
  });

  it("bands: both ways for LFOs and ARIA; Distance one way; never past the ends", () => {
    expect(modBand({ src: "lfo1", depth: 0.2 }, 0.5)).toEqual([0.3, 0.7]);
    expect(modBand({ src: "lfo1", depth: -0.2 }, 0.9)).toEqual([0.7, 1]);
    expect(modBand({ src: "distance", depth: 0.3 }, 0.5)).toEqual([0.5, 0.8]);
    expect(modBand({ src: "distance", depth: -0.3 }, 0.1)).toEqual([0, 0.1]);
  });

  it("reads Depth as the slider reads: Rate in straight steps, Note in steps, the rest in %", () => {
    expect(depthText("rate", { src: "lfo3", depth: 1 / 6 })).toBe("±1");
    expect(depthText("note", { src: "lfo2", depth: 3 / 7 }, 7)).toBe("±3");
    expect(depthText("cutoff", { src: "lfo1", depth: 0.48 })).toBe("±48%");
    expect(depthText("reverb", { src: "distance", depth: 0.3 })).toBe("+30%");
  });

  it("names the Global LFOs with wave and rate, and reports which lines use them", () => {
    expect(droneSourceName("lfo1", DEFAULT_GLOBAL_LFOS)).toBe("Global LFO 1 · Sine 0.25 Hz");
    expect(droneSourceName("lfo2", null)).toBe("Global LFO 2");
    expect(droneSourceName("energy", null)).toBe("Energy");
    const uses = lfoUses(
      { cutoff: { src: "lfo1", depth: 0.4 }, gate: { src: "energy", depth: 0.2 } },
      (k) => `Drone · ${k}`,
    );
    expect(uses).toEqual([{ lfo: 0, label: "Drone · cutoff" }]);
  });

  it("a lane keeps its lines and their Show through a save", () => {
    const d = {
      ...defaultDrone(2),
      mods: { note: { src: "lfo2" as const, depth: 3 / 7 } },
      modShow: false,
    };
    const back = sanitizeState(JSON.parse(JSON.stringify({ v: 1, lanes: [d], selected: 2 })));
    expect(back.lanes[0].mods).toEqual({ note: { src: "lfo2", depth: 3 / 7 } });
    expect(back.lanes[0].modShow).toBe(false);
    expect(sanitizeState({ v: 1, lanes: [defaultDrone(1)] }).lanes[0].modShow).toBe(true);
  });
});

describe("the driver reads a Drone's Mod on each slice", () => {
  it("changes the note on the next step, never mid-note, and the level per note", () => {
    const sent: { note: number; velocity: number; startBeat: number }[] = [];
    let now = 0;
    const transport = {
      running: true,
      startTime: 0,
      beatAt: (t: number) => t * 2,
      timeAt: (b: number) => b / 2,
    };
    const driver = new Driver({
      transport: () => transport,
      now: () => now,
      sink: {
        send: (ev) => {
          for (const e of ev) sent.push(e);
        },
        off: () => {},
        restart: () => {},
      },
    });
    const asked: number[] = [];
    const spec: LaneSpec = {
      id: 1,
      target: "astrid-synth",
      on: true,
      level: 1,
      settings: { notes: [48], interval: 8, gate: 50, velocity: 1 },
      modulate: (beat) => {
        asked.push(beat);
        // Up a fifth from beat 1 on; half level from beat 1 on.
        const up = beat >= 1 - 1e-9;
        return {
          settings: { notes: [up ? 55 : 48], interval: 8, gate: 50, velocity: 1 },
          level: up ? 0.5 : 1,
        };
      },
    };
    driver.setLanes([spec]);
    driver.start(0, false);
    now = 1; // beat 2
    driver.pump();
    expect(asked.length).toBeGreaterThan(8);
    for (let i = 1; i < asked.length; i++)
      expect(asked[i] - asked[i - 1]).toBeLessThanOrEqual(MOD_SLICE + 1e-9);
    const before = sent.filter((e) => e.startBeat < 1);
    const after = sent.filter((e) => e.startBeat >= 1);
    expect(before.every((e) => e.note === 48 && e.velocity === 1)).toBe(true);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((e) => e.note === 55 && e.velocity === 0.5)).toBe(true);
  });
});

describe("VANE's Modulation takes the Global LFOs", () => {
  it("LFO rows move every slider; split from ARIA and Place so they are never smoothed", async () => {
    const { offsets, opens, sanitizeMod, setAmount, DEFAULT_MOD } = await import("../src/mod");
    expect(opens("lfo1", "shape")).toBe(true);
    let m = setAmount(DEFAULT_MOD, "lfo1", "shape", 0.5);
    m = setAmount(m, "energy", "gate", 1);
    const v = { lfo1: 1, energy: 0.5 };
    expect(offsets(m, v, "lfo")).toEqual({ shape: 0.25 });
    expect(offsets(m, v, "situation")).toEqual({ gate: 0.25 });
    expect(offsets(m, v)).toEqual({ shape: 0.25, gate: 0.25 });
    expect(sanitizeMod(JSON.parse(JSON.stringify(m))).amounts.lfo1).toEqual({ shape: 0.5 });
  });
});

describe("the band follows a Global LFO's Amount and Offset", () => {
  it("one-way LFO (0…+1) swings only up from where the slider is set", () => {
    expect(modBand({ src: "lfo2", depth: 0.4 }, 0.5, [0, 1])).toEqual([0.5, 0.9]);
    expect(modBand({ src: "lfo2", depth: -0.4 }, 0.5, [0, 1])).toEqual([0.09999999999999998, 0.5]);
    expect(modBand({ src: "lfo1", depth: 0.4 }, 0.5, [-0.3, 0.3])[1]).toBeCloseTo(0.62, 6);
  });
});

describe("a Drone Mod line from a PETRA drum (Peter, 2026-12-03, approved)", () => {
  it("keeps its shape and reads the hits at the note's beat", async () => {
    const { HitTrack } = await import("@netcomposer/nc-notes");
    const { sanitizeDroneMods, modOffset, hitShapeText } = await import("../src/drone-mod");
    const mods = sanitizeDroneMods({
      gate: { src: "hits:snare", depth: 0.5, hit: { shape: "hit", decay: 1 } },
    });
    expect(mods.gate?.hit?.decay).toBe(1);
    expect(hitShapeText(mods.gate?.hit)).toBe("Hit · 1/4");
    const hits = new HitTrack();
    hits.add([{ beat: 2, voice: "snare", velocity: 1 }]);
    const at = (beat: number): DroneSourcesNow => ({
      lfos: null,
      beat,
      seconds: 0,
      bpm: 120,
      values: {},
      hits,
    });
    expect(modOffset(mods.gate, at(2))).toBe(0.5);
    expect(modOffset(mods.gate, at(1.5))).toBe(0);
    expect(modOffset(mods.gate, { ...at(2), hits: null })).toBe(0);
  });
});
