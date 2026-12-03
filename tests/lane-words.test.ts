import { describe, expect, it } from "vitest";
import {
  laneSentence,
  octavesText,
  sliderPicture,
  sliderWord,
  stepInBar,
  stepName,
  stepsPerBar,
} from "../src/lane-words";
import { defaultLane } from "../src/state";

const lane = (patch = {}) => ({ ...defaultLane(1, "astrid-synth#1"), ...patch });
const text = (l: ReturnType<typeof lane>, n = 3) =>
  laneSentence(l, n)
    .map((p) => p.text)
    .join("");

describe("Living lanes: a lane in words (Peter, 2026-12-03, approved)", () => {
  it("says what the lane does, in plain words", () => {
    const l = lane({
      shape: 0,
      shapes: ["up-down", "random"],
      density: 0.75,
      range: 1 / 3,
      gate: 0.65,
      accent: 0.3,
    });
    expect(text(l)).toBe(
      "Climbs up, then back down the C major chord (3 notes) over two octaves, playing 6 of every 8 eighths, notes a little short, the first of each bar louder.",
    );
    expect(
      laneSentence(l, 3)
        .filter((p) => p.key)
        .map((p) => p.key),
    ).toEqual(["shape", "pool", "range", "density", "gate", "accent"]);
  });
  it("between two Shape stops, says both", () => {
    expect(text(lane({ shape: 0.4, shapes: ["up", "random"] }))).toMatch(
      /^Mostly climbs, sometimes wanders at random, through the C major chord/,
    );
  });
  it("names rates, octaves, bars and steps", () => {
    expect(stepName(16)).toBe("sixteenths");
    expect(stepName(12, false)).toBe("eighth triplet");
    expect(octavesText(1)).toBe("one octave");
    expect(octavesText(2.5)).toBe("two and a half octaves");
    expect(stepsPerBar({ interval: 16, barBeats: 7, beatUnit: 8 })).toBe(14);
    expect(stepInBar({ interval: 8, barBeats: 4, beatUnit: 4 }, 6.5)).toEqual({ n: 6, of: 8 });
  });
  it("gives each slider a word and a picture", () => {
    const l = lane({ density: 0.75, velocity: 0.72, accent: 0.3 });
    expect(sliderWord(l, "density", 3)).toBe("6 of every 8");
    expect(sliderWord(l, "velocity", 3)).toBe("Firm");
    expect(sliderWord(l, "accent", 3)).toBe("First of each bar, +30%");
    expect(sliderWord(lane({ rotate: 0.34 }), "rotate", 3)).toBe("Starts on note 2");
    const d = sliderPicture(l, "density", 3);
    expect(d.marks.filter((m) => m.on)).toHaveLength(6);
    expect(sliderPicture(l, "shape", 3).path).toMatch(/^M/);
  });
});
