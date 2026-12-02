/**
 * The Catcher (Peter, 2026-12-01: "Build the catcher now"; spec: VANE — Weave + Catcher). The lanes' lines cross; the
 * Catcher listens to everything they play together and grabs the chords that emerge, so the accidents become music
 * (Reich's "resulting patterns", automated). v1 catches chords; runs, open intervals, clusters come later.
 *
 * Pure: the page feeds it the notes the lanes play (beats) and asks it to scan up to a beat.
 */
export interface Played {
  lane: number;
  beat: number;
  length: number;
  note: number;
}

export type ChordKind = "triads" | "sevenths" | "sus";
export const CHORD_KINDS: { id: ChordKind; label: string }[] = [
  { id: "triads", label: "Triads" },
  { id: "sevenths", label: "7ths and 9ths" },
  { id: "sus", label: "Sus2 / sus4" },
];

interface Template {
  kind: ChordKind;
  symbol: string;
  steps: readonly number[];
}
/** Larger chords first, so a 7th is named as a 7th and not as the triad inside it. */
const TEMPLATES: readonly Template[] = [
  { kind: "sevenths", symbol: "maj9", steps: [0, 2, 4, 7, 11] },
  { kind: "sevenths", symbol: "9", steps: [0, 2, 4, 7, 10] },
  { kind: "sevenths", symbol: "m9", steps: [0, 2, 3, 7, 10] },
  { kind: "sevenths", symbol: "maj7", steps: [0, 4, 7, 11] },
  { kind: "sevenths", symbol: "7", steps: [0, 4, 7, 10] },
  { kind: "sevenths", symbol: "m7", steps: [0, 3, 7, 10] },
  { kind: "sevenths", symbol: "m7♭5", steps: [0, 3, 6, 10] },
  { kind: "sevenths", symbol: "dim7", steps: [0, 3, 6, 9] },
  { kind: "triads", symbol: "", steps: [0, 4, 7] },
  { kind: "triads", symbol: "m", steps: [0, 3, 7] },
  { kind: "triads", symbol: "dim", steps: [0, 3, 6] },
  { kind: "triads", symbol: "aug", steps: [0, 4, 8] },
  { kind: "sus", symbol: "sus4", steps: [0, 5, 7] },
  { kind: "sus", symbol: "sus2", steps: [0, 2, 7] },
];
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export interface CatcherSettings {
  kinds: Record<ChordKind, boolean>;
  /** 0–1: how close in time notes must start to count as together (1/64 note … a quarter note). */
  window: number;
  /** 0–1: loose (the chord among other notes), exact (only the chord's notes), root in the bass. */
  strict: number;
  /** 0–1: how long before the same chord may be caught again (every time … 8 bars). */
  rarity: number;
}
export const DEFAULT_CATCHER: CatcherSettings = {
  kinds: { triads: true, sevenths: true, sus: false },
  window: 0.5,
  strict: 0.5,
  rarity: 0.4,
};

export const windowBeats = (w: number) => 2 ** (-4 + 4 * Math.max(0, Math.min(1, w)));
export function windowText(w: number): string {
  const n = Math.round(4 / windowBeats(w));
  return `1/${n}`;
}
export type Strictness = "loose" | "exact" | "root";
export const strictness = (s: number): Strictness =>
  s < 1 / 3 ? "loose" : s < 2 / 3 ? "exact" : "root";
export const STRICT_TEXT: Record<Strictness, string> = {
  loose: "among other notes",
  exact: "only its notes",
  root: "root in the bass",
};
/** Bars before the same chord may be caught again. */
export const rarityBars = (r: number) => Math.round(Math.max(0, Math.min(1, r)) * 8);
export const rarityText = (r: number) => {
  const b = rarityBars(r);
  return b === 0 ? "every time" : `not in last ${b} bar${b === 1 ? "" : "s"}`;
};

export interface Catch {
  beat: number;
  /** "Em", "Cmaj7". */
  name: string;
  root: number;
  symbol: string;
  /** The notes that made it (MIDI, low to high). */
  notes: number[];
  /** The lanes they came from. */
  lanes: number[];
}

/** The chord in these notes, or null. `notes` are MIDI (any order, repeats allowed). */
export function chordIn(
  notes: readonly number[],
  s: Pick<CatcherSettings, "kinds" | "strict">,
): { root: number; symbol: string; steps: readonly number[] } | null {
  if (notes.length < 3) return null;
  const pcs = new Set(notes.map((n) => ((n % 12) + 12) % 12));
  if (pcs.size < 3) return null;
  const bass = ((Math.min(...notes) % 12) + 12) % 12;
  const mode = strictness(s.strict);
  // The bass note as root first: the most natural name.
  const roots = [bass, ...[...pcs].filter((p) => p !== bass).sort((a, b) => a - b)];
  for (const r of roots) {
    if (mode === "root" && r !== bass) continue;
    for (const t of TEMPLATES) {
      if (!s.kinds[t.kind]) continue;
      if (mode !== "loose" && t.steps.length !== pcs.size) continue;
      if (t.steps.every((st) => pcs.has((r + st) % 12)))
        return { root: r, symbol: t.symbol, steps: t.steps };
    }
  }
  return null;
}

/** Remembers what the lanes played lately and catches the chords in it. */
export class Catcher {
  private played: Played[] = [];
  private scanned = Number.NEGATIVE_INFINITY;
  /** The catches, oldest first (the last 64). */
  readonly catches: Catch[] = [];

  /** What the lanes play (the Harvest's own notes never go in). */
  feed(notes: readonly Played[]): void {
    for (const n of notes) this.played.push(n);
  }

  /** Forget (a new run, or Play from elsewhere). */
  reset(at: number): void {
    this.played = [];
    this.scanned = at - 1e-9;
  }

  /** Catch the chords that start up to `until` (less the window, so late notes of a chord are in). New catches out. */
  scan(until: number, s: CatcherSettings): Catch[] {
    const win = windowBeats(s.window);
    const upto = until - win;
    const starts = [...new Set(this.played.map((p) => p.beat))]
      .filter((b) => b > this.scanned && b <= upto)
      .sort((a, b) => a - b);
    const found: Catch[] = [];
    const rare = rarityBars(s.rarity) * 4;
    for (const t of starts) {
      this.scanned = t;
      const last = this.catches.at(-1);
      // One catch per window: a chord is caught once, as it lands.
      if (last && t - last.beat < Math.max(win, 0.25)) continue;
      const sounding = this.played.filter(
        (p) => p.beat <= t + win + 1e-9 && p.beat + p.length > t + 1e-9,
      );
      const chord = chordIn(
        sounding.map((p) => p.note),
        s,
      );
      if (!chord) continue;
      const name = `${NAMES[chord.root]}${chord.symbol}`;
      if (rare > 0 && this.catches.some((c) => c.name === name && t - c.beat < rare)) continue;
      const inChord = new Set(chord.steps.map((st) => (chord.root + st) % 12));
      const made = sounding.filter((p) => inChord.has(p.note % 12));
      const c: Catch = {
        beat: t,
        name,
        root: chord.root,
        symbol: chord.symbol,
        notes: [...new Set(made.map((p) => p.note))].sort((a, b) => a - b),
        lanes: [...new Set(made.map((p) => p.lane))].sort((a, b) => a - b),
      };
      this.catches.push(c);
      found.push(c);
    }
    if (this.catches.length > 64) this.catches.splice(0, this.catches.length - 64);
    // Keep 16 beats of notes behind what is scanned.
    const keep = this.scanned - 16;
    if (
      this.played.length > 512 ||
      (this.played[0] && this.played[0].beat + this.played[0].length < keep)
    )
      this.played = this.played.filter((p) => p.beat + p.length >= keep);
    return found;
  }

  /** Catches per bar over the last `bars` bars up to `now`. */
  rate(now: number, bars = 32): number {
    const from = now - bars * 4;
    return this.catches.filter((c) => c.beat > from && c.beat <= now).length / bars;
  }
}
