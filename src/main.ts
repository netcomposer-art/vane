/**
 * VANE / ARP: the Studio's arp module (Peter, 2026-12-01). Up to four lanes, each an arp that never restarts, played
 * into the instrument it picks, on the Studio clock. It makes no sound itself.
 *
 * Look (spec, Look): ASTRID's greys, Indigo used sparingly (the name, the lanes' bar lines, Level). Swiss: one grid,
 * hairlines, quiet type, nothing decorative. Rate and Time are dropdowns; the seven sliders shade light to dark.
 */
import { sharedNow } from "@netcomposer/nc-clock";
import {
  ARP_PATTERNS,
  type ArpOrder,
  CHORD_CATEGORIES,
  CHORD_LIBRARY,
  LANE_SHAPE_ORDERS,
} from "@netcomposer/nc-notes";
import { createSlider } from "@netcomposer/nc-ui";
import { type ClockLike, followClock } from "./clock-follow";
import { Driver, type LaneSpec, TICK_MS, type TransportLike } from "./driver";
import {
  LANE_RATES,
  type LaneState,
  MAX_LANES,
  NOTE_NAMES,
  OCTAVE_MAX,
  OCTAVE_MIN,
  SCALES,
  SLIDERS,
  STORAGE_BASE,
  type SliderKey,
  TIMES,
  type VaneState,
  addLane,
  audible,
  defaultState,
  laneSettings,
  patchLane,
  poolName,
  removeLane,
  sanitizeState,
} from "./state";
import { type StudioNotesTarget, studioHost, studioInstance } from "./studio-host";
import "./style.css";

const INSTANCE = studioInstance();
const NN = String(INSTANCE).padStart(2, "0");
const host = studioHost("vane", INSTANCE);
const STORAGE_KEY = host?.storageKey?.(STORAGE_BASE) ?? STORAGE_BASE;
const SOURCE_NAME = `VANE ${INSTANCE}`;

// ------------------------------------------------------------------------------------------------- helpers

type Attrs = Record<string, string | undefined>;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== false) el.append(c);
  return el;
}
function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function select(
  cls: string,
  label: string,
  options: { value: string; label: string; group?: string }[],
  value: string,
  onPick: (v: string) => void,
): HTMLSelectElement {
  const s = h("select", { class: `nc-select ${cls}`, "aria-label": label });
  let group = null as HTMLOptGroupElement | null;
  for (const o of options) {
    const opt = h("option", { value: o.value }, o.label);
    if (o.group && (group as HTMLOptGroupElement | null)?.label !== o.group) {
      group = h("optgroup", { label: o.group });
      s.append(group);
    } else if (!o.group) group = null;
    (group ?? s).append(opt);
  }
  s.value = value;
  s.addEventListener("change", () => onPick(s.value));
  return s;
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
const orderName = (o: ArpOrder) => ARP_PATTERNS.find((p) => p.id === o)?.name ?? o;

// ------------------------------------------------------------------------------------------------- state

function loadState(): VaneState {
  try {
    const text = store()?.getItem(STORAGE_KEY);
    return text ? sanitizeState(JSON.parse(text)) : defaultState();
  } catch {
    return defaultState();
  }
}
let state = loadState();
let saveTimer: number | null = null;
function save(): void {
  if (saveTimer !== null) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    try {
      store()?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* full or blocked */
    }
  }, 200);
}

// ------------------------------------------------------------------------------------------------- engine

const clock: ClockLike | null = host?.clock ?? null;
const source = host?.notesSource?.(SOURCE_NAME) ?? null;
const STOPPED: TransportLike = {
  running: false,
  startTime: null,
  beatAt: () => 0,
  timeAt: () => 0,
};
const transport = (): TransportLike => clock?.transport ?? STOPPED;
const driver = new Driver({
  transport,
  now: sharedNow,
  sink: {
    send: (events, target) => source?.send(events, target),
    off: (reason, atBeat) => source?.off(reason, atBeat),
    restart: () => source?.restart(),
  },
});

/** The Studio's instances a lane can play (not VANE itself, not layer-only ones). */
function targets(): StudioNotesTarget[] {
  try {
    return (host?.notesTargets?.() ?? []).filter(
      (t) => t.takesNotes && !t.layerOnly && t.instance !== host?.instance,
    );
  } catch {
    return [];
  }
}
/** A new lane plays the first Synth, else the first instrument that takes notes. */
function defaultTarget(): string | null {
  const list = targets();
  return (list.find((t) => t.type === "astrid-synth") ?? list[0])?.instance ?? null;
}

let routed = new Set<string>();
/** Tell the bus which instruments VANE plays, and the driver what each lane is. */
function sync(): void {
  const heard = audible(state);
  const specs: LaneSpec[] = state.lanes.map((l) => ({
    id: l.id,
    target: l.target,
    on: heard.has(l.id),
    level: l.level,
    settings: laneSettings(l),
  }));
  driver.setLanes(specs);
  const want = new Set(state.lanes.map((l) => l.target).filter((t): t is string => !!t));
  for (const t of want) if (!routed.has(t)) source?.setTarget(t, { role: "chord", on: true });
  for (const t of routed) if (!want.has(t)) source?.removeTarget(t);
  routed = want;
}

function apply(next: VaneState, rebuild = true): void {
  state = next;
  save();
  sync();
  if (rebuild) paint();
}
const lane = (id: number) => state.lanes.find((l) => l.id === id)!;
const setLane = (id: number, patch: Partial<LaneState>, rebuild = true) =>
  apply(patchLane(state, id, patch), rebuild);

// First run in a Studio: the first lane plays the Synth.
if (host && state.lanes.length === 1 && !state.lanes[0].target) {
  const t = defaultTarget();
  if (t) state = patchLane(state, state.lanes[0].id, { target: t });
}

// ------------------------------------------------------------------------------------------------- page

const app = document.getElementById("app") as HTMLElement;
app.classList.add("nc", "nc-page");

const addButton = h(
  "button",
  { class: "nc-page-action", type: "button", "data-vane": "add" },
  "Add lane",
);
addButton.addEventListener("click", () => {
  const next = addLane(state);
  if (next) apply(next);
});
const header = h(
  "header",
  { class: "nc-page-hd" },
  h(
    "div",
    {},
    h(
      "h1",
      { class: "nc-page-title" },
      h("span", { class: "vane-brand" }, "VANE"),
      " ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ARP ",
      h("span", { class: "nc-page-sep" }, "/"),
      " ",
      h("span", { class: "nc-mono" }, NN),
    ),
    h("p", { class: "nc-page-sub" }, "A TRIKI instrument."),
  ),
  h("div", { class: "nc-page-actions" }, addButton),
);

const statusLine = h("p", { class: "vane-status", role: "status" });
const weave = h("section", { class: "vane-weave", "aria-label": "The weave" });
const table = h("section", { class: "vane-lanes", "aria-label": "Lanes" });
const detail = h("section", { class: "vane-detail", "aria-label": "Selected lane" });
const footer = h(
  "footer",
  { class: "vane-foot" },
  h("span", {}, "Lanes never restart. A change lands on the next step."),
  h("span", {}, `netcomposer.vane.${NN}`),
);
app.append(
  header,
  h("main", { class: "nc-page-body vane-body" }, statusLine, weave, table, detail),
  footer,
);

// ------------------------------------------------------------------------------------------------- lanes

/** The kit slider, shaded by its column (slider-ramp-1…7) with its fill drawn up to its value. */
function laneSlider(l: LaneState, key: SliderKey, index: number): HTMLElement {
  const format: Record<SliderKey, (v: number) => string> = {
    shape: (v) => shapeReadout(l, v),
    density: (v) => (v >= 0.999 ? "every step" : v <= 0.001 ? "silent" : pct(v)),
    range: (v) => `${(1 + v * 3).toFixed(1)} oct`,
    rotate: (v) => (v <= 0.001 ? "start" : pct(v)),
    gate: (v) => `${Math.round(10 + v * 90)}%`,
    velocity: (v) => v.toFixed(2),
    accent: (v) => (v <= 0.001 ? "none" : `+${Math.round(v * 100)}%`),
  };
  const s = createSlider({
    id: `lane-${l.id}-${key}`,
    label: key[0].toUpperCase() + key.slice(1),
    min: 0,
    max: 1,
    step: 0.001,
    value: l[key],
    format: format[key],
    onInput: (v) => {
      paintFill(s.el, v);
      setLane(l.id, { [key]: v } as Partial<LaneState>, false);
    },
  });
  s.el.classList.add("vane-slider");
  s.el.style.setProperty("--vane-ramp", `var(--nc-ui-slider-ramp-${index + 1})`);
  paintFill(s.el, l[key]);
  if (l.id === state.selected)
    s.el.append(h("span", { class: "vane-knob", "aria-hidden": "true" }, `K${index + 1}`));
  return s.el;
}
function paintFill(el: HTMLElement, v: number): void {
  el.style.setProperty("--vane-p", `${(v * 100).toFixed(2)}%`);
}
function shapeReadout(l: LaneState, v: number): string {
  const pos = v * (l.shapes.length - 1);
  const lo = Math.floor(pos + 1e-9);
  const f = pos - lo;
  if (f < 0.02 || lo >= l.shapes.length - 1)
    return orderName(l.shapes[Math.min(lo, l.shapes.length - 1)]);
  if (f > 0.98) return orderName(l.shapes[lo + 1]);
  return `${orderName(l.shapes[lo])} → ${orderName(l.shapes[lo + 1])}`;
}

function laneRow(l: LaneState, list: StudioNotesTarget[]): HTMLElement {
  const selected = l.id === state.selected;
  const name = h(
    "button",
    { class: "vane-name", type: "button", "aria-pressed": selected ? "true" : "false" },
    `Lane ${state.lanes.indexOf(l) + 1}`,
  );
  name.addEventListener("click", () => {
    if (state.selected !== l.id) apply({ ...state, selected: l.id });
  });
  const plays = list.length
    ? select(
        "vane-plays",
        "Plays",
        [
          { value: "", label: "Nothing" },
          ...list.map((t) => ({ value: t.instance, label: t.name })),
        ],
        l.target ?? "",
        (v) => setLane(l.id, { target: v || null }),
      )
    : h("span", { class: "vane-sub" }, host ? "No instrument" : "Studio only");

  const sourcePick = select(
    "vane-source",
    "Notes",
    [
      { value: "chord", label: "Chord" },
      { value: "scale", label: "Scale" },
    ],
    l.source,
    (v) => setLane(l.id, { source: v === "scale" ? "scale" : "chord" }),
  );
  const rootPick = select(
    "vane-root",
    "Root",
    NOTE_NAMES.map((n, i) => ({ value: String(i), label: n })),
    String(l.root),
    (v) => setLane(l.id, { root: Number(v) }),
  );
  const kindPick =
    l.source === "chord"
      ? select(
          "vane-kind",
          "Chord",
          CHORD_CATEGORIES.flatMap((cat) =>
            CHORD_LIBRARY.filter((c) => c.category === cat).map((c) => ({
              value: c.id,
              label: c.name,
              group: cat,
            })),
          ),
          l.chord,
          (v) => setLane(l.id, { chord: v }),
        )
      : select(
          "vane-kind",
          "Scale",
          SCALES.map((s) => ({ value: s.id, label: s.name })),
          l.scale,
          (v) => setLane(l.id, { scale: v }),
        );
  const octavePick = select(
    "vane-octave",
    "Octave",
    Array.from({ length: OCTAVE_MAX - OCTAVE_MIN + 1 }, (_, i) => ({
      value: String(OCTAVE_MIN + i),
      label: String(OCTAVE_MIN + i),
    })),
    String(l.octave),
    (v) => setLane(l.id, { octave: Number(v) }),
  );
  const rate = select(
    "vane-rate",
    "Rate",
    LANE_RATES.map((r) => ({ value: String(r.value), label: r.short })),
    String(l.interval),
    (v) => setLane(l.id, { interval: Number(v) }),
  );
  const time = select(
    "vane-time",
    "Time",
    TIMES.map(([b, u]) => ({ value: `${b}/${u}`, label: `${b}/${u}` })),
    `${l.barBeats}/${l.beatUnit}`,
    (v) => {
      const [b, u] = v.split("/").map(Number);
      setLane(l.id, { barBeats: b, beatUnit: u });
    },
  );
  const level = createSlider({
    id: `lane-${l.id}-level`,
    label: "Level",
    min: 0,
    max: 1,
    step: 0.001,
    value: l.level,
    format: pct,
    onInput: (v) => {
      paintFill(level.el, v);
      setLane(l.id, { level: v }, false);
    },
  });
  level.el.classList.add("vane-slider", "vane-level");
  paintFill(level.el, l.level);
  const toggle = (text: string, on: boolean, flip: () => void, label: string) => {
    const b = h(
      "button",
      {
        class: "vane-ms",
        type: "button",
        "aria-pressed": on ? "true" : "false",
        "aria-label": label,
      },
      text,
    );
    b.addEventListener("click", flip);
    return b;
  };
  const remove = h(
    "button",
    {
      class: "vane-remove",
      type: "button",
      "aria-label": `Remove lane ${state.lanes.indexOf(l) + 1}`,
    },
    "×",
  );
  remove.disabled = state.lanes.length <= 1;
  remove.addEventListener("click", () => apply(removeLane(state, l.id)));

  return h(
    "div",
    {
      class: "vane-row",
      "data-selected": selected ? "true" : undefined,
      "data-muted": l.mute ? "true" : undefined,
    },
    h("div", { class: "vane-cell vane-who" }, name, plays),
    h(
      "div",
      { class: "vane-cell vane-notes" },
      h("div", { class: "vane-pair" }, sourcePick, rootPick, octavePick),
      kindPick,
    ),
    h("div", { class: "vane-cell" }, rate),
    h("div", { class: "vane-cell" }, time),
    h("div", { class: "vane-cell vane-sliders" }, ...SLIDERS.map((k, i) => laneSlider(l, k, i))),
    h(
      "div",
      { class: "vane-cell vane-mix" },
      level.el,
      h(
        "div",
        { class: "vane-pair" },
        toggle(
          "M",
          l.mute,
          () => setLane(l.id, { mute: !l.mute }),
          `Mute lane ${state.lanes.indexOf(l) + 1}`,
        ),
        toggle(
          "S",
          l.solo,
          () => setLane(l.id, { solo: !l.solo }),
          `Solo lane ${state.lanes.indexOf(l) + 1}`,
        ),
        remove,
      ),
    ),
  );
}

function paintTable(): void {
  const list = targets();
  const head = h(
    "div",
    { class: "vane-head", "aria-hidden": "true" },
    h("span", {}, "Lane · Plays"),
    h("span", {}, "Notes"),
    h("span", {}, "Rate"),
    h("span", {}, "Time"),
    h(
      "span",
      { class: "vane-head-sliders" },
      ...SLIDERS.map((k) => h("span", {}, k[0].toUpperCase() + k.slice(1))),
    ),
    h("span", {}, "Level · M · S"),
  );
  table.replaceChildren(head, ...state.lanes.map((l) => laneRow(l, list)));
}

/** The selected lane's Shape: the four orders its slider moves through (Peter, 2026-12-01). */
function paintDetail(): void {
  const l = lane(state.selected);
  const n = state.lanes.indexOf(l) + 1;
  const picks = [0, 1, 2, 3].map((i) =>
    select(
      "vane-stop",
      `Shape stop ${i + 1}`,
      [
        ...(i >= 2 ? [{ value: "", label: "—" }] : []),
        ...LANE_SHAPE_ORDERS.map((o) => ({ value: o, label: orderName(o) })),
      ],
      l.shapes[i] ?? "",
      (v) => {
        const next = [...l.shapes];
        if (v) next[i] = v as ArpOrder;
        else next.splice(i);
        const clean = next.filter(Boolean);
        setLane(l.id, { shapes: clean.length >= 2 ? clean : l.shapes });
      },
    ),
  );
  detail.replaceChildren(
    h("span", { class: "vane-detail-title" }, `Lane ${n} · Shape moves through`),
    ...picks.flatMap((p, i) =>
      i ? [h("span", { class: "vane-arrow", "aria-hidden": "true" }, "→"), p] : [p],
    ),
    h("span", { class: "vane-sub" }, poolName(l)),
  );
}

// ------------------------------------------------------------------------------------------------- the weave

const WINDOW_BEATS = 16;
const strips = new Map<number, HTMLCanvasElement>();
function paintWeave(): void {
  strips.clear();
  const rows = state.lanes.map((l, i) => {
    const c = h("canvas", { class: "vane-strip", "aria-hidden": "true" });
    strips.set(l.id, c);
    return h(
      "div",
      { class: "vane-weave-row" },
      h(
        "span",
        { class: "vane-weave-name" },
        `Lane ${i + 1}`,
        h("span", { class: "vane-meter" }, ` ${l.barBeats}/${l.beatUnit}`),
      ),
      c,
    );
  });
  weave.replaceChildren(...rows);
}
let colors: { vane: string; ink: string; sub: string; div: string } | null = null;
function readColors() {
  const cs = getComputedStyle(app);
  colors = {
    vane: cs.getPropertyValue("--nc-ui-instrument-vane").trim(),
    ink: cs.getPropertyValue("--nc-ui-text").trim(),
    sub: cs.getPropertyValue("--nc-ui-text-sub").trim(),
    div: cs.getPropertyValue("--nc-ui-divider").trim(),
  };
}
function drawWeave(): void {
  if (!colors) readColors();
  const c = colors!;
  const t = transport();
  const now = t.running ? t.beatAt(sharedNow()) : driver.sentTo;
  const from = now - WINDOW_BEATS * 0.75;
  for (const l of state.lanes) {
    const cv = strips.get(l.id);
    if (!cv) continue;
    const w = cv.clientWidth;
    const hgt = cv.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(hgt * dpr)) cv.height = Math.round(hgt * dpr);
    const g = cv.getContext("2d");
    if (!g) continue;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    const x = (b: number) => ((b - from) / WINDOW_BEATS) * w;
    // Studio 4/4 bars, hairline grey
    g.fillStyle = c.div;
    for (let b = Math.ceil(from / 4) * 4; b < from + WINDOW_BEATS; b += 4)
      g.fillRect(Math.round(x(b)), 0, 1, hgt);
    // the lane's own bars, indigo
    const bar = (l.barBeats * 4) / l.beatUnit;
    g.fillStyle = c.vane;
    for (let b = Math.ceil(from / bar) * bar; b < from + WINDOW_BEATS; b += bar)
      g.fillRect(Math.round(x(b)), 0, 1, hgt);
    // its notes: pitch as height, the downbeat a shade darker
    const notes = driver.sent.filter((s) => s.lane === l.id && s.beat + s.length > from);
    if (notes.length) {
      const lo = Math.min(...notes.map((s) => s.note));
      const hi = Math.max(...notes.map((s) => s.note));
      for (const s of notes) {
        const y = hi === lo ? hgt / 2 : (hgt - 6) * (1 - (s.note - lo) / (hi - lo)) + 2;
        g.fillStyle = s.downbeat ? c.ink : c.sub;
        g.globalAlpha = s.beat > now ? 0.35 : l.mute ? 0.3 : 1;
        g.fillRect(x(s.beat), y, Math.max(1.5, (s.length / WINDOW_BEATS) * w - 1), 2);
      }
      g.globalAlpha = 1;
    }
    // now
    if (t.running) {
      g.fillStyle = c.ink;
      g.fillRect(Math.round(x(now)), 0, 1, hgt);
    }
  }
}

// ------------------------------------------------------------------------------------------------- paint and run

function paintStatus(): void {
  const l = lane(state.selected);
  const place = driver.place(l.id);
  const where = !host
    ? "Open VANE in the Studio to play it."
    : !source
      ? "This Studio is too old for VANE."
      : transport().running
        ? "Playing with the Studio."
        : "Plays with the Studio's Play.";
  statusLine.textContent = `${where}  ${place ? `Lane ${state.lanes.indexOf(l) + 1} · step ${place.steps.toLocaleString()}` : ""}`;
}
function paint(): void {
  paintWeave();
  paintTable();
  paintDetail();
  paintStatus();
  addButton.disabled = state.lanes.length >= MAX_LANES;
}

sync();
paint();
if (clock) followClock(clock, driver, sharedNow);
host?.onNotesTargets?.(() => {
  // A lane whose instrument left keeps its other settings; it plays nothing until one is picked.
  const ids = new Set(targets().map((t) => t.instance));
  let next = state;
  for (const l of state.lanes)
    if (l.target && !ids.has(l.target)) next = patchLane(next, l.id, { target: null });
  apply(next);
});
window.setInterval(() => driver.pump(), TICK_MS);
let lastStatus = 0;
const frame = (ts: number) => {
  drawWeave();
  if (ts - lastStatus > 250) {
    lastStatus = ts;
    paintStatus();
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  colors = null;
});
new MutationObserver(() => {
  colors = null;
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["data-nc-theme", "data-nc-skin"],
});
