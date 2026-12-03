// A drum Source's shape under a Modulation row (Peter, 2026-12-03: "make PETRA a modulation source"; mockup
// "PETRA — the drums as a modulation source", approved). Shared by every instrument whose Modulation picks one of
// PETRA's drums (nc-notes 0.21.0 `hits:<voice>`), so they all read alike:
//
//   Shape  HIT  STEP              quiet uppercase words; the chosen one underlined (no pills)
//   Hit:   Decay (1/64 … 1 bar) and Velocity (how much a soft hit lifts less), two sliders side by side
//   Step:  Each hit  RANDOM  UP  UP-DOWN   and Steps (2–16)
//   One bar: the drum's hits as ticks in PETRA's colour, what the row sends as a grey line (plot()).
//
// Framework free and self-contained (no other primitive imported): the sliders are the kit's own markup
// (.nc-field[data-nc-slider] > .nc-label, .nc-range, .nc-readout), so each host's slider look applies. The plot is an
// inline SVG; its colours are tokens. Nothing here knows nc-notes: the host passes the hits and a value function.

const SVG = "http://www.w3.org/2000/svg";
const STYLE_ID = "nc-ui-hit-shape-style";
const CSS = `
.nc-ui-hit-shape{display:flex;flex-direction:column;gap:var(--nc-ui-space-8,8px);min-width:0}
.nc-ui-hit-shape [data-nc-hit-line]{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:var(--nc-ui-space-14,14px);row-gap:var(--nc-ui-space-4,4px)}
.nc-ui-hit-shape [data-nc-hit-name]{font-size:var(--nc-ui-font-size-3xs,9px);letter-spacing:var(--nc-ui-label-tracking,0.16em);text-transform:uppercase;color:var(--nc-ui-text-sub,#595959)}
.nc-ui-hit-shape button[data-nc-hit-choice]{appearance:none;background:none;border:0;border-bottom:var(--nc-ui-border-hairline,1px) solid transparent;border-radius:0;margin:0;padding:var(--nc-ui-space-4,4px) 0 var(--nc-ui-space-2,2px);min-height:var(--nc-ui-space-24,24px);font:inherit;font-size:var(--nc-ui-font-size-2xs,11px);letter-spacing:var(--nc-ui-label-tracking,0.14em);text-transform:uppercase;color:var(--nc-ui-text-sub,#595959);cursor:pointer}
.nc-ui-hit-shape button[data-nc-hit-choice][aria-pressed="true"]{color:var(--nc-ui-text,#242424);border-bottom-color:var(--nc-ui-text,#242424)}
.nc-ui-hit-shape button[data-nc-hit-choice]:focus-visible{outline:var(--nc-ui-focus-width,1px) solid var(--nc-ui-text,#242424);outline-offset:var(--nc-ui-space-2,2px)}
.nc-ui-hit-shape [data-nc-hit-pair]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr));gap:var(--nc-ui-space-8,8px) var(--nc-ui-space-16,16px)}
.nc-ui-hit-shape [data-nc-hit-pair][hidden],.nc-ui-hit-shape [data-nc-hit-line][hidden]{display:none}
.nc-ui-hit-shape svg[data-nc-hit-plot]{display:block;width:100%;height:var(--nc-ui-space-48,48px);overflow:visible}
.nc-ui-hit-shape [data-nc-hit-grid]{stroke:var(--nc-ui-divider,#D2D2D2);stroke-width:1;vector-effect:non-scaling-stroke}
.nc-ui-hit-shape [data-nc-hit-curve]{fill:none;stroke:var(--nc-ui-text-sub,#5E5E5E);stroke-width:1.5;vector-effect:non-scaling-stroke}
.nc-ui-hit-shape [data-nc-hit-ticks]{fill:var(--nc-ui-instrument-petra,#0A94D6)}
.nc-ui-hit-shape [data-nc-hit-marks]{fill:var(--nc-ui-hit-mark,var(--nc-ui-text,#242424))}
.nc-ui-hit-shape [data-nc-hit-caption]{font-size:var(--nc-ui-font-size-2xs,11px);color:var(--nc-ui-text-sub,#595959)}
`;

/** Hit's Decays, as nc-notes HIT_DECAYS (beats, label). */
export const HIT_SHAPE_DECAYS = [
  [1 / 16, "1/64"], [1 / 8, "1/32"], [1 / 4, "1/16"], [1 / 2, "1/8"], [1, "1/4"], [2, "1/2"], [4, "1 bar"],
];
const STEP_MODES = [["random", "Random"], ["up", "Up"], ["up-down", "Up-down"]];

function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  (doc.head ?? doc.documentElement).append(style);
}

/**
 * @param {{
 *   id: string,
 *   shape: { shape: "hit" | "step", decay: number, velocity: number, step: "random" | "up" | "up-down", steps: number },
 *   onChange: (shape: { shape: "hit" | "step", decay: number, velocity: number, step: "random" | "up" | "up-down", steps: number }) => void,
 *   voice?: string,
 *   markColor?: string,
 *   doc?: Document,
 * }} options
 */
export function createHitShape(options) {
  const doc = options.doc ?? globalThis.document;
  ensureStyle(doc);
  let shape = { ...options.shape };
  const el = doc.createElement("div");
  el.className = "nc-ui-hit-shape";
  el.dataset.ncHitShape = options.id;
  if (options.markColor) el.style.setProperty("--nc-ui-hit-mark", options.markColor);

  const word = (text) => {
    const s = doc.createElement("span");
    s.dataset.ncHitName = "";
    s.textContent = text;
    return s;
  };
  const choices = (name, list, get, put) => {
    const line = doc.createElement("div");
    line.dataset.ncHitLine = name;
    line.setAttribute("role", "group");
    line.setAttribute("aria-label", name);
    line.append(word(name));
    const buttons = list.map(([value, text]) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.dataset.ncHitChoice = value;
      b.textContent = text;
      b.addEventListener("click", () => {
        if (get() === value) return;
        put(value);
        sync();
        options.onChange({ ...shape });
      });
      line.append(b);
      return b;
    });
    return { line, buttons, paint: () => { for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.ncHitChoice === get())); } };
  };
  const range = (key, label, min, max, step, format, get, put) => {
    const field = doc.createElement("div");
    field.className = "nc-field";
    field.dataset.ncRow = "";
    field.dataset.ncSlider = "";
    const id = `${options.id}-${key}`;
    field.dataset.ncId = id;
    const l = doc.createElement("label");
    l.className = "nc-label";
    l.setAttribute("for", id);
    l.textContent = label;
    const input = doc.createElement("input");
    input.type = "range";
    input.className = "nc-range";
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    const out = doc.createElement("span");
    out.className = "nc-readout";
    out.dataset.ncReadout = "";
    field.append(l, input, out);
    const show = () => {
      const v = get();
      if (doc.activeElement !== input) input.value = String(v);
      out.textContent = format(v);
      input.setAttribute("aria-valuetext", format(v));
    };
    input.addEventListener("input", () => {
      put(Number(input.value));
      show();
      options.onChange({ ...shape });
    });
    return { field, show };
  };

  const kind = choices("Shape", [["hit", "Hit"], ["step", "Step"]], () => shape.shape, (v) => { shape.shape = v; });
  const decayIndex = () => {
    let best = 0;
    HIT_SHAPE_DECAYS.forEach(([b], i) => { if (Math.abs(Math.log(b / shape.decay)) < Math.abs(Math.log(HIT_SHAPE_DECAYS[best][0] / shape.decay))) best = i; });
    return best;
  };
  const decay = range("decay", "Decay", 0, HIT_SHAPE_DECAYS.length - 1, 1, (i) => HIT_SHAPE_DECAYS[i]?.[1] ?? "", decayIndex, (i) => { shape.decay = HIT_SHAPE_DECAYS[i]?.[0] ?? shape.decay; });
  const velocity = range("velocity", "Velocity", 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`, () => shape.velocity, (v) => { shape.velocity = v; });
  const hitPair = doc.createElement("div");
  hitPair.dataset.ncHitPair = "hit";
  hitPair.append(decay.field, velocity.field);
  const mode = choices("Each hit", STEP_MODES, () => shape.step, (v) => { shape.step = v; });
  const steps = range("steps", "Steps", 2, 16, 1, (v) => String(v), () => shape.steps, (v) => { shape.steps = v; });
  const stepPair = doc.createElement("div");
  stepPair.dataset.ncHitPair = "step";
  stepPair.append(steps.field);

  const svg = doc.createElementNS(SVG, "svg");
  svg.dataset.ncHitPlot = "";
  svg.setAttribute("viewBox", "0 0 400 64");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  const grid = doc.createElementNS(SVG, "path");
  grid.dataset.ncHitGrid = "";
  grid.setAttribute("d", "M0 48.5H400M100 4V48M200 4V48M300 4V48");
  const curve = doc.createElementNS(SVG, "path");
  curve.dataset.ncHitCurve = "";
  const ticks = doc.createElementNS(SVG, "g");
  ticks.dataset.ncHitTicks = "";
  const marks = doc.createElementNS(SVG, "g");
  marks.dataset.ncHitMarks = "";
  svg.append(grid, curve, ticks, marks);
  const caption = doc.createElement("span");
  caption.dataset.ncHitCaption = "";

  el.append(kind.line, hitPair, mode.line, stepPair, svg, caption);

  function sync() {
    kind.paint();
    mode.paint();
    const hit = shape.shape === "hit";
    hitPair.hidden = !hit;
    mode.line.hidden = hit;
    stepPair.hidden = hit;
    decay.show();
    velocity.show();
    steps.show();
  }
  sync();

  let plotted = "";
  return {
    el,
    /** The shape changed elsewhere (an undo, a load): show it. */
    set(next) {
      shape = { ...next };
      plotted = "";
      sync();
    },
    /**
     * One bar from `barStart` (4 beats): the drum's hits as ticks, and `valueAt(beat)` (Hit 0…1, Step −1…1) as a line.
     * `key` changes when the hits or the shape do; the same key draws nothing. `notes` (optional): the notes the row
     * moves, as dots at their beats, higher the more the row gives them (`value` 0…1).
     */
    plot(hits, barStart, valueAt, key, notes) {
      const k = `${key}|${barStart}|${shape.shape}|${shape.decay}|${shape.velocity}|${shape.step}|${shape.steps}|${notes ? notes.length : -1}`;
      if (k === plotted) return;
      plotted = k;
      const step = shape.shape === "step";
      const y = (v) => (step ? 26 - v * 22 : 48 - v * 44);
      let d = "";
      for (let x = 0; x <= 400; x += 2) {
        const v = valueAt(barStart + (x / 400) * 4);
        d += `${x ? "L" : "M"}${x} ${y(Number.isFinite(v) ? v : 0).toFixed(1)}`;
      }
      curve.setAttribute("d", d);
      ticks.replaceChildren(
        ...hits.map((h) => {
          const r = doc.createElementNS(SVG, "rect");
          const x = Math.max(0, Math.min(398, ((h.beat - barStart) / 4) * 400));
          const tall = 6 + 8 * Math.max(0, Math.min(1, h.velocity));
          r.setAttribute("x", x.toFixed(1));
          r.setAttribute("y", String(64 - tall));
          r.setAttribute("width", "2.5");
          r.setAttribute("height", String(tall));
          return r;
        }),
      );
      marks.replaceChildren(
        ...(notes ?? []).map((n) => {
          const c = doc.createElementNS(SVG, "circle");
          c.setAttribute("cx", (((n.beat - barStart) / 4) * 400).toFixed(1));
          c.setAttribute("cy", (44 - Math.max(0, Math.min(1, n.value)) * 36).toFixed(1));
          c.setAttribute("r", "2.6");
          return c;
        }),
      );
      const name = options.voice ?? "drum";
      const text = hits.length
        ? `The last bar: ${hits.length} ${hits.length === 1 ? "hit" : "hits"} of the ${name.toLowerCase()}, and what the row sends.`
        : `No ${name.toLowerCase()} in the last bar.`;
      caption.textContent = text;
      svg.setAttribute("aria-label", text);
    },
  };
}
