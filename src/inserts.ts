/**
 * The Drone's Inserts (Peter, 2026-12-02: "If Hacks are added to the Drone target instrument, make all the Hack params
 * available in the Drone control portal"; the Mix strip's Inserts). Pure helpers: where a dial sits on its slider,
 * and when the chain changed shape (an effect added, removed, moved, bypassed) rather than a dial moving.
 */
import type { StudioInsert, StudioInsertDial } from "./studio-host";

/** A dial's value as 0–1 along its slider: log for frequencies (when its range allows), else linear. */
export function dialToSlider(d: Pick<StudioInsertDial, "min" | "max" | "log">, v: number): number {
  const x = Math.max(d.min, Math.min(d.max, v));
  if (d.log && d.min > 0) return Math.log(x / d.min) / Math.log(d.max / d.min);
  return d.max === d.min ? 0 : (x - d.min) / (d.max - d.min);
}
/** A slider place (0–1) as the dial's value, rounded to its step. */
export function sliderToDial(
  d: Pick<StudioInsertDial, "min" | "max" | "log" | "step">,
  p: number,
): number {
  const u = Math.max(0, Math.min(1, p));
  const raw = d.log && d.min > 0 ? d.min * (d.max / d.min) ** u : d.min + u * (d.max - d.min);
  if (!d.step) return raw;
  const n = Math.round((raw - d.min) / d.step) * d.step + d.min;
  return Math.max(d.min, Math.min(d.max, Number(n.toFixed(6))));
}
/** The chain's shape: which effects, in which order, bypassed or not (dial values left out). */
export const chainShape = (list: readonly StudioInsert[] | null) =>
  list ? list.map((i) => `${i.ref}:${i.type}:${i.bypass ? 1 : 0}`).join("|") : "none";
