import { describe, expect, it } from "vitest";
import { chainShape, dialToSlider, sliderToDial } from "../src/inserts";

describe("the Drone's Inserts (Peter, 2026-12-02)", () => {
  it("a frequency moves on a log scale; others linearly, to their step", () => {
    const hz = { min: 20, max: 2000, log: true as const, step: 1 };
    expect(dialToSlider(hz, 200)).toBeCloseTo(0.5);
    expect(sliderToDial(hz, 0.5)).toBe(200);
    const pct = { min: 0, max: 100, step: 1 };
    expect(dialToSlider(pct, 25)).toBe(0.25);
    expect(sliderToDial(pct, 0.257)).toBe(26);
    expect(sliderToDial({ min: 0, max: 1, step: 0.01 }, 0.333)).toBe(0.33);
  });
  it("the chain's shape changes with an effect added or bypassed, not with a dial", () => {
    const a = [{ ref: "s1", type: "chorus", label: "Chorus", bypass: false, dials: [] }];
    const moved = [
      {
        ...a[0],
        dials: [{ key: "mix", label: "Mix", min: 0, max: 100, step: 1, value: 9, text: "" }],
      },
    ];
    expect(chainShape(a)).toBe(chainShape(moved));
    expect(chainShape(a)).not.toBe(chainShape([{ ...a[0], bypass: true }]));
    expect(chainShape(null)).toBe("none");
  });
});
