/** A drum Source's shape (nc-notes HitShape). */
export interface HitShapeValue {
  shape: "hit" | "step";
  decay: number;
  velocity: number;
  step: "random" | "up" | "up-down";
  steps: number;
}
export interface HitShapeOptions {
  /** Ids for the sliders (`<id>-decay`, `<id>-velocity`, `<id>-steps`). */
  id: string;
  shape: HitShapeValue;
  onChange(shape: HitShapeValue): void;
  /** The drum's name, for the plot's caption ("Kick"). */
  voice?: string;
  /** The notes' dots in the plot (a CSS colour, e.g. an instrument token); default the text colour. */
  markColor?: string;
  doc?: Document;
}
export interface HitShapeHandle {
  readonly el: HTMLElement;
  set(shape: HitShapeValue): void;
  plot(
    hits: readonly { beat: number; velocity: number }[],
    barStart: number,
    valueAt: (beat: number) => number,
    key: string | number,
    notes?: readonly { beat: number; value: number }[],
  ): void;
}
/** Hit's Decays: [beats, label]. */
export const HIT_SHAPE_DECAYS: readonly (readonly [number, string])[];
export function createHitShape(options: HitShapeOptions): HitShapeHandle;
