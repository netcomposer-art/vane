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
