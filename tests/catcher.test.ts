import { describe, expect, it } from "vitest";
import {
  Catcher,
  DEFAULT_CATCHER,
  chordIn,
  rarityText,
  windowBeats,
  windowText,
} from "../src/catcher";

const S = DEFAULT_CATCHER;
const n = (lane: number, beat: number, note: number, length = 0.5) => ({
  lane,
  beat,
  length,
  note,
});

describe("the Catcher (Peter, 2026-12-01)", () => {
  it("names chords: the bass as root first, 7ths before the triad inside them", () => {
    expect(chordIn([52, 55, 60], S)).toMatchObject({ root: 0, symbol: "" }); // E G C: C (1st inversion)
    expect(chordIn([48, 52, 55, 59], S)?.symbol).toBe("maj7");
    expect(chordIn([52, 55, 59, 62], S)).toMatchObject({ root: 4, symbol: "m7" });
    expect(chordIn([48, 50, 55], S)).toBeNull(); // sus2 is off by default
    expect(chordIn([48, 50, 55], { ...S, kinds: { ...S.kinds, sus: true } })?.symbol).toBe("sus2");
    expect(chordIn([48, 52], S)).toBeNull();
  });

  it("strictness: loose finds the chord among other notes; exact wants only its notes; root wants it in the bass", () => {
    const withExtra = [48, 52, 55, 62, 65]; // C E G D F
    expect(chordIn(withExtra, { ...S, strict: 0 })).not.toBeNull();
    expect(chordIn(withExtra, { ...S, strict: 0.5 })).toBeNull();
    expect(chordIn([52, 55, 60], { ...S, strict: 0.5 })?.root).toBe(0);
    expect(chordIn([52, 55, 60], { ...S, strict: 0.9 })).toBeNull();
    expect(chordIn([48, 55, 64], { ...S, strict: 0.9 })?.root).toBe(0);
  });

  it("catches what three lanes play together, once, with the notes and lanes that made it", () => {
    const c = new Catcher();
    c.feed([n(1, 0, 60), n(2, 0, 64, 1), n(3, 0.0625, 67), n(1, 0.5, 62)]);
    const found = c.scan(4, S);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ beat: 0, name: "C", notes: [60, 64, 67], lanes: [1, 2, 3] });
    expect(c.scan(4, S)).toHaveLength(0);
  });

  it("waits a window for late notes; Rarity keeps the same chord from being caught again too soon", () => {
    const c = new Catcher();
    c.feed([n(1, 0, 60), n(2, 0, 64), n(3, 0, 67)]);
    expect(c.scan(0.1, S)).toHaveLength(0); // the window (1/16) is not over
    expect(c.scan(1, S)).toHaveLength(1);
    c.feed([n(1, 4, 60), n(2, 4, 64), n(3, 4, 67)]);
    expect(c.scan(6, { ...S, rarity: 0.4 })).toHaveLength(0); // 3 bars of rarity
    c.feed([n(1, 16, 60), n(2, 16, 64), n(3, 16, 67)]);
    expect(c.scan(18, { ...S, rarity: 0.4 })).toHaveLength(1);
    expect(c.rate(18, 32)).toBeCloseTo(2 / 32);
  });

  it("readouts", () => {
    expect(windowBeats(0)).toBe(1 / 16);
    expect(windowText(0)).toBe("1/64");
    expect(windowText(1)).toBe("1/4");
    expect(rarityText(0)).toBe("every time");
    expect(rarityText(1)).toBe("not in last 8 bars");
  });
});
