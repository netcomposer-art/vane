/** The seven sliders of a lane, left to right (their K1–K7 knobs later). */
export const SLIDERS = [
  "shape",
  "density",
  "range",
  "rotate",
  "gate",
  "velocity",
  "accent",
] as const;
export type SliderKey = (typeof SLIDERS)[number];
