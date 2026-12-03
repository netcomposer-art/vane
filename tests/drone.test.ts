import { describe, expect, it } from "vitest";
import {
  cutoffHz,
  droneInterval,
  droneLaneSettings,
  droneMidi,
  filterParams,
  noteMoveText,
  rateSlider,
  rateText,
} from "../src/drone";

const DORIAN = [0, 2, 3, 5, 7, 9, 10];

describe("the Drone lane (Peter, 2026-12-02)", () => {
  it("Rate: 1/2 to stutter; Straight snaps to plain notes, Dotted + triplet adds those, Free glides", () => {
    expect(droneInterval(0, "straight")).toBe(2);
    expect(droneInterval(1, "straight")).toBe(128);
    expect(droneInterval(rateSlider(8), "straight")).toBe(8);
    expect(droneInterval(rateSlider(8) + 0.03, "straight")).toBe(8);
    expect(droneInterval(rateSlider(12), "all")).toBe(12);
    expect(droneInterval(rateSlider(12), "straight")).not.toBe(12);
    const free = droneInterval(0.45, "free");
    expect([2, 4, 8, 16, 32, 64, 128]).not.toContain(free);
    expect(rateText(8, "straight")).toBe("1/8 · 8 per bar");
    expect(rateText(128, "straight")).toMatch(/stutter/);
  });

  it("Note: the root at 0; scale steps in a scale (wrapping octaves); semitones when chromatic or no scale", () => {
    expect(droneMidi(2, 2, DORIAN, 0, "scale")).toBe(38); // D2
    expect(droneMidi(2, 2, DORIAN, 1 / 7, "scale")).toBe(40); // E2: step 2 of Dorian
    expect(droneMidi(2, 2, DORIAN, 1, "scale")).toBe(50); // 7 steps: D3
    expect(droneMidi(2, 2, DORIAN, -1 / 7, "scale")).toBe(36); // C2, below the root
    expect(droneMidi(2, 2, DORIAN, 1 / 12, "chromatic")).toBe(39);
    expect(droneMidi(2, 2, null, 1 / 12, "scale")).toBe(39);
    expect(noteMoveText(1 / 7, "scale", true)).toBe("+1 step");
    expect(noteMoveText(-3 / 12, "chromatic", true)).toBe("−3 st");
    expect(noteMoveText(0, "scale", true)).toBe("root");
  });

  it("plays one note on its grid, gate from a tick to legato", () => {
    const s = droneLaneSettings(38, 8, 0);
    expect(s.notes).toEqual([38]);
    expect(s.gate).toBe(10);
    expect(droneLaneSettings(38, 8, 1).gate).toBe(100);
  });

  it("Filter: LP opens the high-pass; HP opens the low-pass; BP closes both around a centre; Off opens both", () => {
    const get = (f: Parameters<typeof filterParams>[0], c = 0.5) =>
      Object.fromEntries(filterParams(f, c, 0.3).map((p) => [p.param, p.value]));
    expect(get("lp").hpf).toBe(0);
    expect(get("lp").cutoff).toBeGreaterThan(0);
    expect(get("lp").cutoff).toBeLessThan(1);
    expect(get("hp").cutoff).toBe(1);
    expect(get("hp").hpf).toBeGreaterThan(0);
    expect(get("bp").hpf).toBeGreaterThan(0);
    expect(get("bp").cutoff).toBeLessThan(1);
    expect(get("off")).toEqual({ cutoff: 1, hpf: 0 });
    for (const f of ["lp", "hp", "bp"] as const)
      for (const v of Object.values(get(f, 1))) expect(v).toBeLessThanOrEqual(1);
    expect(cutoffHz("hp", 1)).toBeCloseTo(1000);
  });
});

describe("Drone sends", () => {
  it("an audio taper: 50% is −10 dB, 25% −20 dB, 100% 0 dB; off below −54 dB", async () => {
    const { sendText, sendPlace } = await import("../src/drone");
    expect(sendText(0)).toBe("off");
    expect(sendText(1)).toBe("0.0 dB");
    expect(sendText(0.5)).toBe("−10.0 dB");
    expect(sendText(0.25)).toBe("−20.0 dB");
    expect(sendText(0.02)).toBe("off");
    // The Mix's place: its own law, −54 dB to 0 dB, even in dB.
    expect(sendPlace(1)).toBe(1);
    expect(sendPlace(0.5)).toBeCloseTo(1 - 10 / 54, 6);
    expect(sendPlace(0)).toBe(0);
  });
});
