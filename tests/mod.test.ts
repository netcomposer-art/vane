import { SHELTER_ISLAND } from "@netcomposer/meridian";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MOD,
  ariaValue,
  moved,
  offsets,
  opens,
  placeValues,
  sanitizeMod,
  setAmount,
} from "../src/mod";

describe("VANE modulation", () => {
  it("Place moves only how lanes are played: Gate, Velocity, Accent", () => {
    expect(opens("distance", "gate")).toBe(true);
    expect(opens("distance", "shape")).toBe(false);
    expect(opens("bearing", "density")).toBe(false);
    expect(opens("energy", "shape")).toBe(true);
    const m = setAmount(DEFAULT_MOD, "latitude", "rotate", 0.8);
    expect(m.amounts.latitude?.rotate).toBeUndefined();
    const saved = sanitizeMod({ amounts: { character: { range: 1, gate: 0.4 } } });
    expect(saved.amounts.character).toEqual({ gate: 0.4 });
  });

  it("Shelter Island is the zero: every Place value is 0 there", () => {
    const v = placeValues(SHELTER_ISLAND);
    for (const x of Object.values(v)) expect(Math.abs(x)).toBeLessThan(1e-9);
    const hermosa = placeValues({ lat: 33.8622, lon: -118.3995 });
    expect(hermosa.distance).toBeCloseTo(0.66, 1);
    expect(hermosa.bearing).toBeLessThan(0); // west
  });

  it("offsets: amount × signal, half the travel at most; a slider never passes its ends", () => {
    let m = setAmount(DEFAULT_MOD, "energy", "density", 0.8);
    m = setAmount(m, "distance", "gate", 1);
    const o = offsets(m, { energy: ariaValue("energy", 1), distance: 0.66 });
    expect(o.density).toBeCloseTo(0.4);
    expect(o.gate).toBeCloseTo(0.33);
    expect(moved(0.9, o.density)).toBe(1);
    expect(offsets(m, { energy: null }).density).toBeUndefined();
  });

  it("ARIA's Energy and Heading centre on 0.5; tilt is as it is", () => {
    expect(ariaValue("energy", 0.5)).toBe(0);
    expect(ariaValue("tiltX", -0.3)).toBe(-0.3);
    expect(ariaValue("heading", null)).toBeNull();
  });
});

describe("Shake events", () => {
  it("Next Shape order steps through the stops and wraps", async () => {
    const { defaultLane, nextShape } = await import("../src/state");
    const l = { ...defaultLane(1), shapes: ["up", "down", "blossom-up"] as never };
    expect(nextShape(l).shape).toBe(0.5);
    expect(nextShape({ ...l, shape: 1 }).shape).toBe(0);
  });
  it("Rotate a step moves one note round the pool", async () => {
    const { defaultLane, rotateStep } = await import("../src/state");
    const l = defaultLane(1); // C major triad, one octave: three notes
    expect(rotateStep(l).rotate).toBeCloseTo(1 / 3);
    expect(rotateStep({ ...l, rotate: 2 / 3 }).rotate).toBe(0);
  });
});
