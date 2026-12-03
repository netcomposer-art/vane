/**
 * A lane in words and pictures (Peter, 2026-12-03: "the UI is cryptic and not very inspiring … show what's happening in
 * each so the user feels engaged"; mockup "VANE — A · Living lanes", approved "Y"). Pure: the sentence that says what
 * a lane does, each of the seven sliders as a word ("6 of every 8", not "75%") and as a small picture of itself, and
 * where a step sits in the lane's bar. main.ts draws them.
 */
import { type ArpOrder, arpeggioSequence, euclidHit, getChord } from "@netcomposer/nc-notes";
import type { SliderKey } from "./sliders";
import { type LaneState, NOTE_NAMES, SCALES } from "./state";

/** Steps of one lane bar at its rate (as the ArpLane counts them: 1–64). */
export function stepsPerBar(l: Pick<LaneState, "interval" | "barBeats" | "beatUnit">): number {
  const barLen = (l.barBeats * 4) / l.beatUnit;
  return Math.max(1, Math.min(64, Math.round(barLen / (4 / l.interval))));
}
/** Notes played in one bar (Density's Euclidean count). */
export const hitsPerBar = (l: LaneState) => Math.round(l.density * stepsPerBar(l));

/** "eighths", "sixteenths", "quarter triplets" … for a rate (steps per whole note); "steps" otherwise. */
export function stepName(interval: number, plural = true): string {
  const names: Record<number, [string, string]> = {
    1: ["whole note", "whole notes"],
    2: ["half note", "half notes"],
    4: ["quarter", "quarters"],
    8: ["eighth", "eighths"],
    16: ["sixteenth", "sixteenths"],
    32: ["thirty-second", "thirty-seconds"],
    64: ["sixty-fourth", "sixty-fourths"],
    3: ["half-note triplet", "half-note triplets"],
    6: ["quarter triplet", "quarter triplets"],
    12: ["eighth triplet", "eighth triplets"],
    24: ["sixteenth triplet", "sixteenth triplets"],
  };
  const n = names[Math.round(interval * 1000) / 1000];
  return n ? n[plural ? 1 : 0] : plural ? "steps" : "step";
}

const NUMBER = ["no", "one", "two", "three", "four"];
/** "one octave", "two octaves", "one and a half octaves", "2.3 octaves". */
export function octavesText(range: number): string {
  const r = Math.round(range * 10) / 10;
  if (Number.isInteger(r)) return `${NUMBER[r] ?? r} octave${r === 1 ? "" : "s"}`;
  if (Math.abs(r - Math.floor(r) - 0.5) < 1e-9)
    return `${NUMBER[Math.floor(r)]} and a half octaves`;
  return `${r} octaves`;
}

/** How an order walks the notes, as the start of the sentence. */
const WALK: Partial<Record<ArpOrder, string>> = {
  up: "Climbs",
  down: "Falls through",
  "up-down": "Climbs up, then back down",
  "down-up": "Falls, then climbs back up",
  "up-down-repeat": "Climbs and falls, touching top and bottom twice,",
  random: "Wanders at random through",
  "as-played": "Plays in the order given",
  "outside-in": "Works from the outside in through",
  "inside-out": "Works from the middle out through",
  pendulum: "Swings like a pendulum through",
  "blossom-up": "Blossoms upward through",
  "blossom-down": "Blossoms downward through",
  "low-and-up": "Climbs, returning to the lowest note between steps, through",
  "low-and-down": "Falls, returning to the lowest note between steps, through",
  "hi-and-up": "Climbs, returning to the top note between steps, through",
  "hi-and-down": "Falls, returning to the top note between steps, through",
  walk: "Walks a step either way through",
};
/** The order's walk, lower case for the middle of a sentence. */
const walkOf = (o: ArpOrder) => WALK[o] ?? "Plays";

/** Shape's place between its stops: the order(s) it is on and how far (0: the first only). */
export function shapeAt(l: Pick<LaneState, "shape" | "shapes">): {
  a: ArpOrder;
  b: ArpOrder | null;
  f: number;
} {
  const n = l.shapes.length;
  const pos = l.shape * (n - 1);
  const lo = Math.min(n - 1, Math.floor(pos + 1e-9));
  const f = pos - lo;
  if (f < 0.02 || lo >= n - 1) return { a: l.shapes[lo], b: null, f: 0 };
  if (f > 0.98) return { a: l.shapes[lo + 1], b: null, f: 0 };
  return { a: l.shapes[lo], b: l.shapes[lo + 1], f };
}

/** What the lane plays from: "the C major chord", "the D dorian scale", "the keys you hold". */
export function poolPhrase(l: LaneState): string {
  if (l.source === "keys") return "the keys you hold";
  const root = NOTE_NAMES[l.root];
  if (l.source === "scale")
    return `the ${root} ${(SCALES.find((s) => s.id === l.scale) ?? SCALES[0]).name.toLowerCase()} scale`;
  return `the ${root} ${getChord(l.chord).name.toLowerCase()} chord`;
}

/** Gate (0–1 slider) as words. */
export function gateWord(g: number): string {
  const p = 10 + g * 90;
  if (p < 30) return "very short";
  if (p < 55) return "short";
  if (p < 85) return "a little short";
  if (p < 97) return "nearly full length";
  return "held full length";
}
/** Velocity as a word. */
export function velocityWord(v: number): string {
  if (v < 0.3) return "Soft";
  if (v < 0.55) return "Medium";
  if (v < 0.85) return "Firm";
  return "Hard";
}

/** A part of the sentence; `key` marks the words a slider sets (drawn in the lane's colour). */
export interface Phrase {
  text: string;
  key?: SliderKey | "pool";
}

/** The sentence: what the lane does, in parts. */
export function laneSentence(l: LaneState, notes: number): Phrase[] {
  const out: Phrase[] = [];
  const sh = shapeAt(l);
  if (sh.b)
    out.push(
      { text: "Mostly " },
      {
        text: walkOf(sh.f < 0.5 ? sh.a : sh.b)
          .toLowerCase()
          .replace(/ through$/, ""),
        key: "shape",
      },
      { text: ", sometimes " },
      {
        text: walkOf(sh.f < 0.5 ? sh.b : sh.a)
          .toLowerCase()
          .replace(/ through$/, ""),
        key: "shape",
      },
      { text: ", through " },
    );
  else out.push({ text: walkOf(sh.a), key: "shape" }, { text: " " });
  out.push({ text: poolPhrase(l), key: "pool" });
  if (notes) out.push({ text: ` (${notes} note${notes === 1 ? "" : "s"})` });
  const range = 1 + l.range * 3;
  out.push(
    { text: range < 1.05 ? " within " : " over " },
    { text: octavesText(range), key: "range" },
  );
  const per = stepsPerBar(l);
  const hits = hitsPerBar(l);
  const unit = stepName(l.interval);
  out.push({ text: ", playing " });
  if (hits >= per) out.push({ text: `every ${stepName(l.interval, false)}`, key: "density" });
  else if (hits <= 0) out.push({ text: "nothing (Density at 0)", key: "density" });
  else out.push({ text: `${hits} of every ${per}`, key: "density" }, { text: ` ${unit}` });
  out.push({ text: ", notes " }, { text: gateWord(l.gate), key: "gate" });
  if (l.accent > 0.001)
    out.push(
      { text: ", the " },
      { text: `first of each bar ${l.accent > 0.6 ? "much " : ""}louder`, key: "accent" },
    );
  out.push({ text: "." });
  return out;
}

/** Each slider as a short word (under its picture). */
export function sliderWord(l: LaneState, key: SliderKey, poolSize: number): string {
  switch (key) {
    case "shape": {
      const sh = shapeAt(l);
      const name = (o: ArpOrder) =>
        walkOf(o)
          .replace(/ through$/, "")
          .replace(/,$/, "");
      return sh.b ? `${name(sh.a)} → ${name(sh.b)}` : name(sh.a);
    }
    case "density": {
      const per = stepsPerBar(l);
      const hits = hitsPerBar(l);
      return hits >= per ? "Every step" : hits <= 0 ? "Silent" : `${hits} of every ${per}`;
    }
    case "range": {
      const t = octavesText(1 + l.range * 3);
      return t[0].toUpperCase() + t.slice(1);
    }
    case "rotate": {
      const n = Math.max(1, poolSize);
      const k = Math.round(l.rotate * n) % n;
      return k === 0 ? "Starts on the first" : `Starts on note ${k + 1}`;
    }
    case "gate": {
      const w = gateWord(l.gate);
      return `${w[0].toUpperCase()}${w.slice(1)} · ${Math.round(10 + l.gate * 90)}%`;
    }
    case "velocity":
      return velocityWord(l.velocity);
    case "accent":
      return l.accent <= 0.001 ? "None" : `First of each bar, +${Math.round(l.accent * 100)}%`;
  }
}

/** A picture: a line (SVG path in a 120 × 40 box) and marks (rects; `on` in the lane's colour, else grey). */
export interface Picture {
  path: string;
  marks: { x: number; y: number; w: number; h: number; on: boolean }[];
  label: string;
}

/** The order's walk over eight steps of four notes, as heights 0–1. */
function walkHeights(o: ArpOrder): number[] {
  if (o === "random") return [0.2, 0.9, 0.4, 0.1, 0.7, 0.5, 1, 0.3];
  const seq = arpeggioSequence([0, 1, 2, 3], o);
  if (!seq.length) return [0, 0, 0, 0, 0, 0, 0, 0];
  return Array.from({ length: 8 }, (_, i) => seq[i % seq.length] / 3);
}

/** Each slider as a picture of itself. */
export function sliderPicture(l: LaneState, key: SliderKey, poolSize: number): Picture {
  const marks: Picture["marks"] = [];
  switch (key) {
    case "shape": {
      const sh = shapeAt(l);
      const hs = walkHeights(sh.f < 0.5 || !sh.b ? sh.a : sh.b);
      const path = hs
        .map((v, i) => `${i ? "L" : "M"}${(6 + i * 15.4).toFixed(1)} ${(34 - v * 28).toFixed(1)}`)
        .join(" ");
      return {
        path,
        marks,
        label: `The notes' path over eight steps: ${sliderWord(l, key, poolSize)}`,
      };
    }
    case "density": {
      const per = Math.min(16, stepsPerBar(l));
      const hits = Math.round(l.density * per);
      const w = 112 / per;
      for (let i = 0; i < per; i++)
        marks.push({
          x: 4 + i * w,
          y: 14,
          w: Math.max(2, w - 3),
          h: 12,
          on: hits > 0 && euclidHit({ hits, steps: per, rotate: 0 }, i),
        });
      return { path: "", marks, label: `${per} steps, ${hits} played` };
    }
    case "range": {
      const oct = Math.max(1, Math.round(1 + l.range * 3));
      for (let i = 0; i < 4; i++)
        marks.push({ x: 26 + i * 20, y: 30 - i * 8, w: 12, h: 6, on: i < oct });
      return {
        path: "M8 36 V4 M8 4 H16 M8 36 H16 M112 36 V4 M112 4 H104 M112 36 H104",
        marks,
        label: sliderWord(l, key, poolSize),
      };
    }
    case "rotate": {
      const n = Math.max(2, Math.min(12, poolSize));
      const k = Math.round(l.rotate * n) % n;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        marks.push({
          x: 60 + Math.cos(a) * 15 - 4,
          y: 20 + Math.sin(a) * 15 - 4,
          w: 8,
          h: 8,
          on: i === k,
        });
      }
      return { path: "", marks, label: sliderWord(l, key, poolSize) };
    }
    case "gate": {
      const g = (10 + l.gate * 90) / 100;
      for (let i = 0; i < 3; i++)
        marks.push({ x: 6 + i * 38, y: 16, w: Math.max(2, 34 * g), h: 8, on: true });
      return {
        path: "M4 34 V8 M42 34 V8 M80 34 V8 M118 34 V8",
        marks,
        label: sliderWord(l, key, poolSize),
      };
    }
    case "velocity": {
      for (let i = 0; i < 6; i++) {
        const h = 4 + l.velocity * 30;
        marks.push({ x: 6 + i * 19, y: 38 - h, w: 10, h, on: true });
      }
      return { path: "", marks, label: sliderWord(l, key, poolSize) };
    }
    case "accent": {
      const per = Math.min(8, stepsPerBar(l));
      const base = 4 + l.velocity * 22;
      for (let i = 0; i < 6; i++) {
        const first = i % per === 0;
        const h = first ? Math.min(36, base + l.accent * 14) : base;
        marks.push({ x: 6 + i * 19, y: 38 - h, w: 10, h, on: first && l.accent > 0.001 });
      }
      return { path: "", marks, label: sliderWord(l, key, poolSize) };
    }
  }
}

/** Where a step sits in its lane bar: "step 6 of 8". */
export function stepInBar(
  l: Pick<LaneState, "interval" | "barBeats" | "beatUnit">,
  beat: number,
): { n: number; of: number } {
  const barLen = (l.barBeats * 4) / l.beatUnit;
  const g = 4 / l.interval;
  const bar = Math.floor(beat / barLen + 1e-9);
  const of = stepsPerBar(l);
  return { n: (Math.round((beat - bar * barLen) / g) % of) + 1, of };
}
