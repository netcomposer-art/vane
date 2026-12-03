import { describe, expect, it } from "vitest";
import {
  MAX_LANES,
  addLane,
  audible,
  defaultState,
  lanePool,
  patchLane,
  poolName,
  removeLane,
  sanitizeState,
} from "../src/state";

describe("VANE state", () => {
  it("old or broken saves load", () => {
    expect(sanitizeState(null)).toEqual(defaultState());
    const s = sanitizeState({
      lanes: [{ id: 3, chord: "nope", interval: 7, barBeats: 99, beatUnit: 5, shapes: ["off"] }],
    });
    expect(s.lanes[0].chord).toBe("major");
    expect(s.lanes[0].interval).toBe(8);
    expect(s.lanes[0].barBeats).toBe(16);
    expect(s.lanes[0].beatUnit).toBe(4);
    expect(s.lanes[0].shapes).toEqual(["up", "up-down", "outside-in", "random"]);
    expect(s.selected).toBe(3);
  });

  it("a new lane copies the selected one; four at most; the last can't be removed", () => {
    let s = patchLane(defaultState(), 1, { chord: "minor-7", root: 4 });
    s = addLane(s)!;
    expect(s.lanes[1]).toMatchObject({ id: 2, chord: "minor-7", root: 4 });
    expect(s.selected).toBe(2);
    s = addLane(addLane(s)!)!;
    expect(s.lanes.length).toBe(MAX_LANES);
    expect(addLane(s)).toBeNull();
    let one = defaultState();
    one = removeLane(one, 1);
    expect(one.lanes.length).toBe(1);
  });

  it("pools: a chord from its root and octave, a scale over one octave", () => {
    const s = patchLane(defaultState(), 1, { chord: "minor-7", root: 4, octave: 4 });
    expect(lanePool(s.lanes[0])).toEqual([64, 67, 71, 74]);
    expect(poolName(s.lanes[0])).toBe("Em7");
    const sc = patchLane(defaultState(), 1, { source: "scale", scale: "major" });
    expect(lanePool(sc.lanes[0])).toEqual([60, 62, 64, 65, 67, 69, 71]);
  });

  it("mute and solo", () => {
    let s = addLane(addLane(defaultState())!)!;
    s = patchLane(s, 2, { mute: true });
    expect([...audible(s)]).toEqual([1, 3]);
    s = patchLane(s, 3, { solo: true });
    expect([...audible(s)]).toEqual([3]);
  });
});

describe("Level and Clear (Peter, 2026-12-01)", () => {
  it("Level is a dB fader: equal travel, equal change in loudness; old saves keep their loudness", async () => {
    const { gainFromFader, faderFromGain, levelText, sanitizeState, LEVEL_RANGE_DB } = await import(
      "../src/state"
    );
    expect(gainFromFader(1)).toBe(1);
    expect(gainFromFader(0)).toBe(0);
    expect(20 * Math.log10(gainFromFader(0.75))).toBeCloseTo(-LEVEL_RANGE_DB / 4);
    expect(faderFromGain(gainFromFader(0.6))).toBeCloseTo(0.6);
    expect(levelText(1)).toBe("0.0 dB");
    expect(levelText(0)).toBe("−∞");
    const old = sanitizeState({ v: 1, lanes: [{ id: 1, level: 0.5 }] });
    expect(gainFromFader(old.lanes[0].level)).toBeCloseTo(0.5);
    const now = sanitizeState({ v: 1, taper: "db", lanes: [{ id: 1, level: 0.5 }] });
    expect(now.lanes[0].level).toBe(0.5);
  });
  it("Clear keeps the instrument, Level, Mute and Solo; deleting the last lane clears it", async () => {
    const { clearLane, defaultState, patchLane, removeLane } = await import("../src/state");
    const s = patchLane(defaultState(), 1, {
      target: "nyx",
      chord: "minor-7",
      density: 0.2,
      level: 0.4,
      mute: true,
    });
    const c = clearLane(s, 1).lanes[0];
    expect([c.target, c.chord, c.density, c.level, c.mute]).toEqual(["nyx", "major", 1, 0.4, true]);
    expect(removeLane(s, 1).lanes).toHaveLength(1);
    expect(removeLane(s, 1).lanes[0].chord).toBe("major");
  });
});

describe("Lane names (Peter, 2026-12-01)", () => {
  it("a name is one trimmed line, at most 24 characters; empty is Lane n; Clear keeps it, a new lane has none", async () => {
    const { addLane, cleanName, clearLane, defaultState, laneLabel, patchLane, sanitizeState } =
      await import("../src/state");
    expect(cleanName("  Low\n  pulse  ")).toBe("Low pulse");
    expect(cleanName("x".repeat(40))).toHaveLength(24);
    let s = patchLane(defaultState(), 1, { name: "Low pulse" });
    expect(laneLabel(s, s.lanes[0])).toBe("Low pulse");
    expect(clearLane(s, 1).lanes[0].name).toBe("Low pulse");
    s = addLane(s)!;
    expect(laneLabel(s, s.lanes[1])).toBe("Lane 2");
    expect(sanitizeState({ v: 1, taper: "db", lanes: [{ id: 1, name: 7 }] }).lanes[0].name).toBe(
      "",
    );
  });
});

describe("Rate on each PETRA hit (Peter, 2026-12-03)", () => {
  it("an arp lane keeps its drum; a drone or an unknown drum plays its rate", () => {
    const s = sanitizeState({
      lanes: [
        { id: 1, clock: "hat" },
        { id: 2, kind: "drone", clock: "kick" },
        { id: 3, clock: "cowbell" },
      ],
    });
    expect(s.lanes.map((l) => l.clock)).toEqual(["hat", null, null]);
  });
});
