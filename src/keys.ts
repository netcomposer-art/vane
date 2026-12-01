/**
 * Keys in (Peter, 2026-12-01: "accept notes that I play on ASTRID as the input for a lane"): what is held on each
 * instrument, from the Studio's played reports (nc-notes `played`: keys played by hand, MIDI in, before the
 * instrument's own arp; never its pattern or the notes a source sends it, so a lane playing ASTRID never hears itself).
 *
 * Hold: the keys of the last chord stay after they are let go. A key pressed with nothing held starts a new chord;
 * a key pressed while others are held joins it.
 *
 * Pure: the page feeds the reports in and reads the notes out.
 */
export interface PlayedLike {
  type: string;
  id?: string;
  on?: boolean;
  note?: number;
  pattern?: true;
}

export class Keys {
  /** Held now, by instance: key id → note. */
  private held = new Map<string, Map<string, number>>();
  /** The last chord, by instance (Hold). */
  private last = new Map<string, number[]>();

  /** Take one report from `source`. True when what a lane would play from it changed. */
  take(source: string, events: readonly PlayedLike[]): boolean {
    let changed = false;
    for (const e of events) {
      if (e.type !== "note" || e.pattern === true || typeof e.id !== "string") continue;
      const held = this.held.get(source) ?? new Map<string, number>();
      this.held.set(source, held);
      if (
        e.on &&
        typeof e.note === "number" &&
        Number.isInteger(e.note) &&
        e.note >= 0 &&
        e.note <= 127
      ) {
        const fresh = held.size === 0;
        held.set(e.id, e.note);
        this.last.set(
          source,
          fresh ? [e.note] : [...new Set([...(this.last.get(source) ?? []), e.note])],
        );
        changed = true;
      } else if (!e.on && held.delete(e.id)) changed = true;
    }
    return changed;
  }

  /** The notes a lane plays from `source`: held now, or with Hold the last chord. */
  notes(source: string | null, hold: boolean): number[] {
    if (!source) return [];
    const held = [...(this.held.get(source)?.values() ?? [])];
    return hold && !held.length ? [...(this.last.get(source) ?? [])] : held;
  }

  /** Forget an instrument (it left the Studio). */
  drop(source: string): void {
    this.held.delete(source);
    this.last.delete(source);
  }
}
