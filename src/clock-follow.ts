/**
 * The driver follows the Studio clock as an instrument's generator does (nc-studio notes-dev.ts): a start at beat b
 * starts a run at b; a clock already running when CALLIOPE (re)loads is joined on the next grid line; a Stop stops.
 */
import type { Driver, TransportLike } from "./driver";

/** The parts of nc-clock's NcClock CALLIOPE uses. */
export interface ClockLike {
  readonly transport: TransportLike;
  onChange(listener: (change: { kind: string; beat?: number }) => void): () => void;
}

export function followClock(
  clock: ClockLike,
  driver: Driver,
  now: () => number,
  hooks: {
    started?(): void;
    stopped?(): void;
    /**
     * Whether CALLIOPE plays this run of the clock (Peter, 2026-11-28): in the Studio, the Studio's Play, its own, or
     * Record to LUPA; not another instrument's own Play, nor LUPA's jam alone. Absent: always.
     */
    include?(): boolean;
  } = {},
): () => void {
  const include = () => hooks.include?.() ?? true;
  const join = () => {
    const t = clock.transport;
    driver.start(t.beatAt(Math.max(t.startTime ?? now(), now())), true);
    hooks.started?.();
  };
  const off = clock.onChange((change) => {
    const t = clock.transport;
    if (change.kind === "start" && typeof change.beat === "number") {
      if (!include()) return;
      driver.start(change.beat, false);
      hooks.started?.();
    } else if (change.kind === "stop") {
      driver.stop();
      hooks.stopped?.();
    } else if (change.kind === "snapshot") {
      if (!t.running && driver.playing) {
        driver.stop();
        hooks.stopped?.();
      } else if (t.running && !driver.playing && include()) join();
    }
  });
  if (clock.transport.running && include()) join();
  return off;
}
