import { describe, expect, it } from "vitest";
import { Keys } from "../src/keys";
import { defaultLane, lanePool, laneSettings } from "../src/state";

const on = (id: string, note: number) => ({ type: "note", id, on: true, note });
const off = (id: string) => ({ type: "note", id, on: false });

describe("Keys in (Peter, 2026-12-01)", () => {
  it("a lane plays the keys held now; without Hold, nothing once they are let go", () => {
    const k = new Keys();
    k.take("astrid-synth", [on("a", 64), on("b", 60), on("c", 67)]);
    expect(k.notes("astrid-synth", false).sort()).toEqual([60, 64, 67]);
    k.take("astrid-synth", [off("a"), off("b"), off("c")]);
    expect(k.notes("astrid-synth", false)).toEqual([]);
  });
  it("Hold keeps the last chord; a key with nothing held starts a new one, a key while held joins", () => {
    const k = new Keys();
    k.take("s", [on("a", 60), on("b", 64)]);
    k.take("s", [off("a"), off("b")]);
    expect(k.notes("s", true)).toEqual([60, 64]);
    k.take("s", [on("c", 62)]);
    expect(k.notes("s", true)).toEqual([62]);
    k.take("s", [on("d", 65), off("c")]);
    k.take("s", [off("d")]);
    expect(k.notes("s", true)).toEqual([62, 65]);
  });
  it("ignores pattern notes and other instruments", () => {
    const k = new Keys();
    k.take("nyx", [{ ...on("p", 36), pattern: true }]);
    k.take("other", [on("x", 50)]);
    expect(k.notes("nyx", true)).toEqual([]);
    expect(k.notes("astrid-synth", true)).toEqual([]);
  });
  it("a Keys lane's pool is the keys, sorted, whatever its root and chord", () => {
    const l = { ...defaultLane(1), source: "keys" as const };
    expect(lanePool(l, [67, 60, 64, 60])).toEqual([60, 64, 67]);
    expect(laneSettings(l).notes).toEqual([]);
  });
});
