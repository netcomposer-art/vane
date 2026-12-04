import { describe, expect, it } from "vitest";
import {
  filterSentence,
  harmonicsThrough,
  insertWords,
  pitchSentence,
  sendsSentence,
} from "../src/drone-see";

describe("A Drone you can see: the words (Peter, 2026-12-03, approved as drawn)", () => {
  it("says the pitch and pulse", () => {
    expect(pitchSentence("C3", "the root", "C minor", 16, 56)).toBe(
      "C3, the root of C minor, sixteen times a bar, each note just over half its step.",
    );
  });
  it("counts the harmonics a filter lets through, from the note's own", () => {
    const c3 = 130.81;
    expect(harmonicsThrough("lp", c3, 1600, 0.2)).toBe(12);
    expect(harmonicsThrough("off", c3, 1600, 0.2)).toBe(harmonicsThrough("off", c3, 20000, 0));
    expect(filterSentence("lp", "C3", c3, 1600, 0.6, { by: "PETRA · Rim", to: 2400 })).toBe(
      "Lets twelve of C3's harmonics through, with a ring at 1.6 kHz: bright. PETRA · Rim moves it to 2.4 kHz.",
    );
    expect(filterSentence("off", "C3", c3, 1600, 0)).toMatch(/^Open/);
  });
  it("says the room, and when the echoes are hidden", () => {
    expect(sendsSentence(-60, -8.9, "a dotted eighth", 0)).toBe(
      "Mostly dry, no reverb, a clear echo a dotted eighth behind. At this rate every echo lands on a note: you won't hear them.",
    );
    expect(sendsSentence(-60, -60, null, null)).toBe("Dry, no reverb, no echo.");
  });
  it("says what an Insert does", () => {
    expect(insertWords("phaser", { rate: 20, depth: 76, mix: 28 })).toBe(
      "A slow sweep, deep, mixed in at 28%.",
    );
    expect(insertWords("eq", { low_db: -12, mid_db: 5, high_db: 6 })).toBe(
      "Less low end (-12 dB), a lift in the middle, a little air on top.",
    );
  });
});
