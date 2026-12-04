/**
 * A Drone you can see (Peter, 2026-12-03: "they offer no visuals, no feedback, nothing beautiful and elegant to help
 * the artist understand what they are doing and why they should care"; mockup "VANE — a Drone you can see", approved
 * as drawn). Each Drone section gets a picture of the sound and one sentence of what you'll hear. Pure: the words, and
 * drawing onto a canvas 2d context with colours handed in (main.ts resolves the tokens).
 */
import type { DroneFilter } from "./drone";

export interface SeeColors {
  /** The lane's Indigo (full tone), Brass, ink, sub, divider, a faint wash, the panel's background. */
  tone: string;
  brass: string;
  ink: string;
  sub: string;
  div: string;
  wash: string;
  paper: string;
}

// ---- words

const COUNT = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
const countWord = (n: number) => COUNT[n] ?? String(n);
const TIMES: Record<number, string> = {
  1: "once a bar",
  2: "twice a bar",
  3: "three times a bar",
  4: "four times a bar",
  6: "six times a bar",
  8: "eight times a bar",
  12: "twelve times a bar",
  16: "sixteen times a bar",
  24: "twenty-four times a bar",
  32: "thirty-two times a bar",
};
/** "sixteen times a bar", "every 2 beats", "a stutter (64 a bar)". */
export function pulseWords(perBar: number): string {
  const n = Math.round(perBar * 100) / 100;
  if (TIMES[n]) return TIMES[n];
  if (n > 32) return `in a stutter, ${Math.round(n)} times a bar`;
  if (n < 1) return `once every ${+(1 / n).toFixed(1)} bars`;
  return `${+n.toFixed(1)} times a bar`;
}
/** Gate (10–100 %) in words. */
export function gateWords(pct: number): string {
  if (pct < 25) return "a short blip";
  if (pct < 45) return "under half its step";
  if (pct < 55) return "about half its step";
  if (pct < 75) return "just over half its step";
  if (pct < 95) return "most of its step";
  return "joined to the next";
}
export function pitchSentence(
  note: string,
  degree: string,
  scale: string | null,
  perBar: number,
  gatePct: number,
): string {
  return `${note}, ${degree}${scale ? ` of ${scale}` : ""}, ${pulseWords(perBar)}, each note ${gateWords(gatePct)}.`;
}

/** The note's harmonics (Hz) up to 20 kHz. */
export function harmonics(f0: number, max = 40): number[] {
  const out: number[] = [];
  for (let n = 1; n <= max && n * f0 <= 20000; n++) out.push(n * f0);
  return out;
}
/** Filter Q from the Drone's Resonance (0–1). */
export const filterQ = (reso: number) => Math.SQRT1_2 + Math.max(0, Math.min(1, reso)) * 8;
/** The filter's gain (linear) at `f` Hz: a two-pole low-, band- or high-pass at `fc`; Off: 1. */
export function filterGain(filter: DroneFilter, f: number, fc: number, q: number): number {
  if (filter === "off") return 1;
  const r = f / fc;
  const den = Math.sqrt((1 - r * r) ** 2 + (r / q) ** 2);
  if (filter === "lp") return 1 / den;
  if (filter === "hp") return (r * r) / den;
  return r / q / den;
}
/**
 * How many of the note's harmonics the filter lets through: below the cutoff (LP), above it (HP), within an octave
 * either side where it rings (BP); Off: all.
 */
export function harmonicsThrough(
  filter: DroneFilter,
  f0: number,
  fc: number,
  reso: number,
): number {
  const hs = harmonics(f0);
  if (filter === "lp") return hs.filter((f) => f <= fc).length;
  if (filter === "hp") return hs.filter((f) => f >= fc).length;
  if (filter === "bp") {
    const q = filterQ(reso);
    return hs.filter((f) => filterGain(filter, f, fc, q) >= 0.5).length;
  }
  return hs.length;
}
const khz = (hz: number) =>
  hz >= 1000 ? `${+(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
export function filterSentence(
  filter: DroneFilter,
  note: string,
  f0: number,
  fc: number,
  reso: number,
  mod?: { by: string; to: number; from?: number; drum?: boolean } | null,
): string {
  if (filter === "off")
    return `Open: every one of ${note}'s harmonics comes through, bright and full.`;
  const n = harmonicsThrough(filter, f0, fc, reso);
  const all = harmonics(f0).length;
  const ring = reso > 0.35 ? `, with a ring at ${khz(fc)}` : "";
  let core: string;
  if (filter === "lp")
    core =
      n <= 1
        ? `Only ${note}'s fundamental gets through: dark and round${ring}.`
        : `Lets ${countWord(n)} of ${note}'s harmonics through${ring}: ${n <= 4 ? "warm and dark" : n <= 10 ? "warm, with some edge" : "bright"}.`;
  else if (filter === "hp")
    core = `Takes away ${note}'s lowest ${countWord(all - n)} harmonic${all - n === 1 ? "" : "s"}${ring}: ${all - n >= 3 ? "thin and airy" : "lighter"}.`;
  else
    core = `Keeps ${countWord(n)} of ${note}'s harmonics around ${khz(fc)}${ring}: nasal, vocal.`;
  if (mod)
    core += mod.drum
      ? ` Each ${mod.by} hit opens it to ${khz(mod.to)}.`
      : ` ${mod.by} swings it between ${khz(Math.min(mod.from ?? fc, mod.to))} and ${khz(Math.max(mod.from ?? fc, mod.to))}.`;
  return core;
}

/** "Dry, no reverb, a clear echo a dotted eighth behind." Hidden: how many of the first three echoes you'd hear. */
export function sendsSentence(
  reverbDb: number,
  delayDb: number,
  delayName: string | null,
  heard: number | null,
): string {
  const place =
    reverbDb <= -54
      ? "Dry, no reverb"
      : reverbDb < -24
        ? "Mostly dry, a touch of reverb"
        : reverbDb < -14
          ? "Some reverb around it"
          : "In a big wash of reverb";
  if (delayDb <= -54) return `${place}, no echo.`;
  const echo = delayDb < -20 ? "a faint echo" : delayDb < -10 ? "an echo" : "a clear echo";
  const when = delayName ? ` ${delayName} behind` : "";
  let s = `${place}, ${echo}${when}.`;
  if (heard === 0) s += " At this rate every echo lands on a note: you won't hear them.";
  else if (heard !== null && heard < 3)
    s += ` You'll hear ${countWord(heard)} of the first three echoes.`;
  return s;
}
/** "a dotted eighth", "three sixteenths". */
export function delayWords(label: string): string {
  const map: Record<string, string> = {
    "1/8 dotted": "a dotted eighth",
    "3/16": "three sixteenths",
    "1/8 triplet": "an eighth-note triplet",
    "1/4 triplet": "a quarter-note triplet",
    "1/4": "a quarter note",
    "1/8": "an eighth",
    "1/16": "a sixteenth",
    "1/2": "half a bar",
    "1/4 dotted": "a dotted quarter",
  };
  return map[label] ?? label;
}

/** An Insert's dials by key (its values, as the strip has them). */
export type DialValues = Record<string, number>;
/** One line of what an Insert does. */
export function insertWords(type: string, v: DialValues): string {
  const pct = (k: string) => Math.round(v[k] ?? 0);
  const wet = (k = "mix") =>
    pct(k) >= 90
      ? "fully wet"
      : pct(k) >= 50
        ? "mostly wet"
        : pct(k) >= 25
          ? `mixed in at ${pct(k)}%`
          : "mixed in lightly";
  switch (type) {
    case "phaser":
      return `A ${pct("rate") < 35 ? "slow" : pct("rate") < 70 ? "steady" : "fast"} sweep, ${pct("depth") > 60 ? "deep" : "gentle"}, ${wet()}.`;
    case "flanger":
      return `A ${pct("rate") < 35 ? "slow" : "quick"} jet sweep, ${Math.abs(pct("feedback")) > 50 ? "metallic" : "soft"}, ${wet()}.`;
    case "chorus":
    case "ensemble":
      return `Thickens it into ${type === "ensemble" ? `${Math.round(v.voices ?? 3)} voices` : "a few voices"}, ${pct("depth") > 60 ? "wide" : "subtle"}, ${wet()}.`;
    case "plate":
    case "hall":
      return `A ${pct("size") > 70 ? "big" : pct("size") > 35 ? "medium" : "small"} ${type === "hall" ? "hall" : "room"}, ${(v.predelay ?? 0) < 10 ? "no gap before it" : `${Math.round(v.predelay ?? 0)} ms before it`}, ${wet()}.`;
    case "eq": {
      const parts: string[] = [];
      const lo = v.low_db ?? 0;
      const mid = v.mid_db ?? 0;
      const hi = v.high_db ?? 0;
      if (Math.abs(lo) >= 2)
        parts.push(lo < 0 ? `less low end (${lo} dB)` : `more low end (+${lo} dB)`);
      if (Math.abs(mid) >= 2) parts.push(mid > 0 ? "a lift in the middle" : "a dip in the middle");
      if (Math.abs(hi) >= 2) parts.push(hi > 0 ? "a little air on top" : "softer highs");
      return parts.length
        ? `${parts.join(", ").replace(/^./, (c) => c.toUpperCase())}.`
        : "Flat: it changes nothing yet.";
    }
    case "drive":
      return (v.drive_db ?? 0) < 3
        ? "Clean: hardly any drive."
        : (v.drive_db ?? 0) < 12
          ? "Warm drive: a little grit."
          : "Hard drive: thick and fuzzy.";
    case "delay":
      return `Echoes ${(v.feedback ?? 0) > 50 ? "that keep going" : "that fade quickly"}, ${wet()}.`;
    case "compressor":
      return "Evens out the loud and the quiet.";
    case "crunch":
      return `Lo-fi grit: ${Math.round(v.bits ?? 12)} bits.`;
    case "gate":
      return `Chops it on a ${Math.round(v.rate ?? 4)}-step pattern.`;
    case "width":
      return "Spreads it wider in stereo.";
    case "lowpass":
    case "highpass":
    case "bandpass":
      return type === "lowpass"
        ? "Takes off the top."
        : type === "highpass"
          ? "Takes off the bottom."
          : "Keeps a band in the middle.";
    default:
      return "";
  }
}

// ---- drawing

/** Size a canvas to its box (device pixels) and hand back a context in CSS pixels; null when it has no size. */
export function prepare(
  cv: HTMLCanvasElement,
): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (!w || !h) return null;
  const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
  if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
  if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
  const g = cv.getContext("2d");
  if (!g) return null;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

/** Pitch & pulse: the scale as a ladder (the playing rung lit, the rungs a Note Mod reaches shaded) and the pulse. */
export function drawPitch(
  cv: HTMLCanvasElement,
  c: SeeColors,
  p: {
    rungs: string[];
    lit: number;
    reach: [number, number] | null;
    notes: { beat: number; length: number; accent: boolean }[];
    now: number;
    span: number;
    step: number;
    running: boolean;
    mini?: boolean;
  },
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w, h } = s;
  const ladderW = p.mini ? 0 : Math.min(120, w * 0.16);
  if (!p.mini) {
    const n = p.rungs.length;
    const rh = Math.min(22, (h - 4) / n);
    g.font = "10px ui-monospace, monospace";
    g.textBaseline = "middle";
    g.textAlign = "right";
    for (let i = 0; i < n; i++) {
      const y = h - 2 - (i + 1) * rh;
      const inReach = p.reach && i >= p.reach[0] && i <= p.reach[1];
      g.fillStyle = i === p.lit ? c.tone : inReach ? c.wash : "transparent";
      g.fillRect(0, y + 2, ladderW - 34, rh - 4);
      g.strokeStyle = i === p.lit ? c.tone : c.div;
      g.lineWidth = 1;
      g.strokeRect(0.5, y + 2.5, ladderW - 35, rh - 5);
      g.fillStyle = i === p.lit ? c.ink : c.sub;
      g.fillText(p.rungs[i], ladderW - 4, y + rh / 2);
    }
  }
  const x0 = p.mini ? 0 : ladderW + 24;
  const pw = w - x0;
  const from = p.now - p.span / 2;
  const x = (b: number) => x0 + ((b - from) / p.span) * pw;
  const top = p.mini ? 2 : 10;
  const bottom = h - (p.mini ? 2 : 18);
  for (const n of p.notes) {
    if (n.beat + n.length < from || n.beat > from + p.span) continue;
    const sx = x(n.beat);
    const stepW = Math.max(1, (p.step / p.span) * pw - 2);
    const hh = (bottom - top) * (n.accent ? 1 : 0.76);
    if (!p.mini) {
      g.strokeStyle = c.div;
      g.strokeRect(sx + 0.5, bottom - hh + 0.5, stepW, hh);
    }
    g.globalAlpha = n.beat > p.now ? 0.3 : 1;
    g.fillStyle = c.tone;
    g.fillRect(sx, bottom - hh, Math.max(1, (n.length / p.span) * pw - 1), hh);
    g.globalAlpha = 1;
  }
  if (p.running) {
    g.fillStyle = c.ink;
    g.fillRect(Math.round(x(p.now)), top - 4, p.mini ? 1 : 2, bottom - top + 8);
  }
  if (!p.mini) {
    g.font = "10px system-ui, sans-serif";
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.fillStyle = c.sub;
    g.fillText(
      p.running ? "now" : "stopped: the faint notes are what comes next",
      Math.min(w - 220, x(p.now) + 6),
      h - 4,
    );
  }
}

/** Filter: the curve over the note's harmonics (dimmed where cut); the Mod's reach as a Brass band and dashed curve. */
export function drawFilter(
  cv: HTMLCanvasElement,
  c: SeeColors,
  p: {
    filter: DroneFilter;
    fc: number;
    reso: number;
    f0: number;
    band: [number, number] | null;
    now: number | null;
    mini?: boolean;
  },
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w } = s;
  const h = s.h - (p.mini ? 0 : 16);
  const fx = (f: number) => (Math.log(f / 20) / Math.log(1000)) * w;
  const q = filterQ(p.reso);
  if (!p.mini) {
    g.font = "10px ui-monospace, monospace";
    g.fillStyle = c.sub;
    for (const [f, t] of [
      [100, "100 Hz"],
      [1000, "1 kHz"],
      [10000, "10 kHz"],
    ] as const) {
      g.fillStyle = c.div;
      g.fillRect(Math.round(fx(f)), 0, 1, h);
      g.fillStyle = c.sub;
      g.fillText(t, fx(f) + 4, h + 12);
    }
  }
  if (p.band) {
    const a = fx(Math.max(20, p.band[0]));
    const b = fx(Math.min(20000, p.band[1]));
    g.globalAlpha = 0.16;
    g.fillStyle = c.brass;
    g.fillRect(Math.min(a, b), 0, Math.abs(b - a), h);
    g.globalAlpha = 1;
  }
  // the harmonics, dimmed where the filter cuts them
  const hs = harmonics(p.f0);
  hs.forEach((f, i) => {
    const gain = Math.min(1, filterGain(p.filter, f, p.fc, q));
    const hh = (h * 0.5) / (i + 1) + h * 0.08;
    g.globalAlpha = gain >= 0.5 ? 0.9 : Math.max(0.12, gain * 0.6);
    g.fillStyle = c.ink;
    g.fillRect(fx(f), h - hh, p.mini ? 1 : 2, hh);
  });
  g.globalAlpha = 1;
  const curve = (fc: number) => {
    g.beginPath();
    for (let k = 0; k <= 160; k++) {
      const f = 20 * 1000 ** (k / 160);
      const db = 20 * Math.log10(Math.max(1e-4, filterGain(p.filter, f, fc, q)));
      const y = Math.max(2, Math.min(h - 1, h * 0.42 - db * (h / 70)));
      if (k) g.lineTo(fx(f), y);
      else g.moveTo(fx(f), y);
    }
    g.stroke();
  };
  if (p.now !== null && p.filter !== "off" && Math.abs(p.now - p.fc) / p.fc > 0.02) {
    g.strokeStyle = c.brass;
    g.lineWidth = 1.5;
    g.setLineDash([4, 4]);
    curve(p.now);
    g.setLineDash([]);
  }
  g.strokeStyle = c.tone;
  g.lineWidth = p.mini ? 1.5 : 2.5;
  curve(p.fc);
  if (!p.mini && p.filter !== "off") {
    g.fillStyle = c.tone;
    g.fillRect(Math.round(fx(p.fc)), 0, 2, h);
    g.font = "11px system-ui, sans-serif";
    g.fillText(khz(p.fc), fx(p.fc) + 6, 12);
  }
}

/** Sends: the room. The dry note a square sized by Level, the reverb a haze, the delay a trail of echoes. */
export function drawRoom(
  cv: HTMLCanvasElement,
  c: SeeColors,
  p: { levelDb: number; reverbDb: number; delayDb: number; feedback: number; mini?: boolean },
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w, h } = s;
  const lin = (db: number) => (db <= -54 ? 0 : 10 ** (db / 20));
  const cy = h / 2;
  const dry = Math.max(4, Math.min(h * 0.5, h * 0.5 * Math.sqrt(lin(p.levelDb) * 2)));
  const cx = w * 0.22;
  const verb = lin(p.reverbDb);
  if (verb > 0) {
    const r = dry * (1.3 + verb * 2.6);
    const grad = g.createRadialGradient(cx, cy, dry / 2, cx, cy, r);
    grad.addColorStop(0, c.tone);
    grad.addColorStop(1, "transparent");
    g.globalAlpha = Math.min(0.5, 0.12 + verb * 0.6);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
  g.fillStyle = c.tone;
  g.fillRect(cx - dry / 2, cy - dry / 2, dry, dry);
  const del = lin(p.delayDb);
  if (del > 0) {
    let size = dry * Math.min(1, del * 1.6);
    let x = cx + dry / 2 + 10;
    let a = 0.8;
    for (let i = 0; i < 4 && size > 2; i++) {
      g.globalAlpha = a;
      g.fillRect(x, cy - size / 2, size, size);
      x += size + (p.mini ? 6 : 14);
      size *= Math.max(0.35, p.feedback / 100 + 0.25);
      a *= 0.7;
    }
    g.globalAlpha = 1;
  }
}

/** Delay B: one note and its echoes in time, against the Drone's pulse; an echo on a note outlined in Brass. */
export function drawEchoes(
  cv: HTMLCanvasElement,
  c: SeeColors,
  p: { step: number; echoes: { beat: number; level: number; onNote: boolean }[]; mini?: boolean },
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w, h } = s;
  const span = Math.max(3, (p.echoes.at(-1)?.beat ?? 2) + p.step);
  const x = (b: number) => (b / span) * (w - 8) + 2;
  const tickH = p.mini ? h * 0.35 : 24;
  g.fillStyle = c.sub;
  for (let b = 0; b <= span + 1e-6; b += p.step)
    g.fillRect(Math.round(x(b)), 2, p.mini ? 1 : 2, tickH);
  const base = h - (p.mini ? 1 : 16);
  const full = h - tickH - (p.mini ? 6 : 28);
  const bw = p.mini ? 4 : Math.max(8, Math.min(22, (p.step / span) * w * 0.7));
  g.fillStyle = c.tone;
  g.fillRect(x(0), base - full, bw, full);
  for (const e of p.echoes) {
    const hh = Math.max(3, full * e.level);
    g.globalAlpha = 0.55;
    g.fillStyle = c.tone;
    g.fillRect(x(e.beat), base - hh, bw, hh);
    g.globalAlpha = 1;
    if (e.onNote) {
      g.strokeStyle = c.brass;
      g.lineWidth = 1.5;
      g.strokeRect(x(e.beat) + 0.75, base - hh + 0.75, bw - 1.5, hh - 1.5);
      if (!p.mini) {
        g.fillStyle = c.brass;
        g.font = "10px system-ui, sans-serif";
        g.fillText("hidden", x(e.beat) - 6, h - 3);
      }
    }
  }
}

/** An Insert as a picture of what it does to the sound (Phaser notches, a Reverb tail, the EQ curve …). */
export function drawInsert(
  cv: HTMLCanvasElement,
  c: SeeColors,
  type: string,
  v: DialValues,
  phase = 0,
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w, h } = s;
  const pts: [number, number][] = [];
  const pct = (k: string, d = 50) => (v[k] ?? d) / 100;
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    let y = 0.5;
    switch (type) {
      case "phaser":
      case "flanger": {
        const stages = type === "phaser" ? (v.stages ?? 6) : 10;
        const depth = pct("depth", 70);
        y =
          0.2 + 0.7 * (1 - depth * Math.abs(Math.sin(((t * stages) / 2) * Math.PI + phase)) ** 0.4);
        break;
      }
      case "chorus":
      case "ensemble":
        y =
          0.5 +
          0.25 * pct("depth") * Math.sin(t * 6 * Math.PI + phase) * Math.sin(t * 2.3 * Math.PI);
        break;
      case "plate":
      case "hall": {
        const pre = Math.min(0.3, ((v.predelay ?? 0) / 250) * 0.6);
        const decay = 0.08 + pct("decay") * 0.6 + pct("size") * 0.2;
        y = t < pre ? 0.95 : 0.15 + 0.8 * (1 - Math.exp(-(t - pre) / decay));
        break;
      }
      case "eq": {
        const f = 20 * 1000 ** t;
        const lo = (v.low_db ?? 0) / (1 + (f / (v.low_hz ?? 150)) ** 2);
        const midHz = 200 * 40 ** pct("mid_hz");
        const midQ = 0.3 + pct("mid_q", 40) * 4;
        const mid = (v.mid_db ?? 0) * Math.exp(-((Math.log2(f / midHz) * midQ) ** 2));
        const hi = (v.high_db ?? 0) / (1 + ((v.high_hz ?? 6000) / f) ** 2);
        y = 0.5 - (lo + mid + hi) / 40;
        break;
      }
      case "drive": {
        const d = 1 + (v.drive_db ?? 0) / 4;
        const xin = t * 2 - 1;
        y = 0.5 - Math.tanh(xin * d) / Math.tanh(d) / 2.2;
        break;
      }
      case "delay":
      case "gate":
      case "crunch": {
        const steps = type === "crunch" ? 2 ** Math.max(2, Math.min(8, (v.bits ?? 12) - 6)) : 8;
        y =
          type === "crunch"
            ? 0.5 - Math.round(Math.sin(t * 2 * Math.PI) * steps) / steps / 2.4
            : 0.5;
        break;
      }
      case "lowpass":
        y = t < pct("cutoff", 70) ? 0.3 : 0.3 + (t - pct("cutoff", 70)) * 3;
        break;
      case "highpass":
        y = t > pct("cutoff", 30) ? 0.3 : 0.3 + (pct("cutoff", 30) - t) * 3;
        break;
      default:
        y = 0.5;
    }
    pts.push([t * w, Math.max(0.04, Math.min(0.96, y)) * h]);
  }
  g.fillStyle = c.tone;
  if (type === "delay" || type === "gate") {
    const fb = (v.feedback ?? 35) / 100;
    for (let i = 0; i < 8; i++) {
      const hh = type === "delay" ? h * 0.8 * fb ** i : i % 2 ? h * 0.2 : h * 0.7;
      g.globalAlpha = type === "delay" ? 0.8 : 0.6;
      g.fillRect(8 + i * (w / 8), h - hh - 4, w / 8 - 10, hh);
    }
    g.globalAlpha = 1;
    return;
  }
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.strokeStyle = c.tone;
  g.lineWidth = 2;
  g.stroke();
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.globalAlpha = 0.16;
  g.fill();
  g.globalAlpha = 1;
}

/** A Mod line's source over a bar: a drum's hits (ticks) or an LFO's wave, under the slider's travel. */
export function drawModSource(
  cv: HTMLCanvasElement,
  c: SeeColors,
  p: { hits?: number[]; wave?: number[]; now?: number | null },
): void {
  const s = prepare(cv);
  if (!s) return;
  const { g, w, h } = s;
  g.fillStyle = c.brass;
  g.strokeStyle = c.brass;
  if (p.hits) for (const t of p.hits) g.fillRect(Math.round(t * (w - 3)), 2, 3, h - 4);
  if (p.wave && p.wave.length > 1) {
    g.lineWidth = 1.5;
    g.beginPath();
    p.wave.forEach((v, i) => {
      const px = (i / (p.wave!.length - 1)) * w;
      const py = h / 2 - v * (h / 2 - 2);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.stroke();
  }
  if (p.now !== null && p.now !== undefined) {
    g.fillStyle = c.ink;
    g.fillRect(Math.round(p.now * (w - 2)), 0, 2, h);
  }
}
