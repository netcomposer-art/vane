# AGENTS.md: VANE

For AI agents (and people) working in this repo. The spec is `specs/vane.md` in Peter's NetComposer project.

## What this is

VANE / ARP: the NetComposer Studio's arp module (Peter, 2026-12-01). Up to four lanes, each an nc-notes `ArpLane`
that never restarts, played into the instrument it picks over the Studio's notes bus. It makes no sound and has no
Mix strip. Served at https://netcomposer.art/vane/ and inside NetComposer Studio. Identity colour Indigo #3A2FB0
(light) / #8F86F0 (dark) (`instrument-vane`), used sparingly: the name, the lanes' bar lines, Level. Vite and
TypeScript, no framework, nc-ui kit.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint          # biome, then nc-ui's ui-guard (0 raw colours / px against ui-guard.json)
pnpm test          # vitest
pnpm build         # tsc + vite build into dist/
pnpm build:site    # dist/ + BUILD.txt for netcomposer.art (tools/pull-app.mjs vane there)
```

## Rules

- **Lanes never restart** (Peter): no setting, chord, rate or time change resets a lane's place. Stop keeps it;
  Play from an earlier bar moves the grid there (`ArpLane.seek`). Keep `tests/driver.test.ts` exact.
- **Timing:** notes are sent ahead as beats (AHEAD_S, a quarter second), never "play now".
- **Vendored libraries, never edited here:** `vendor/nc-ui`, `vendor/nc-notes`, `vendor/nc-clock`, each with a
  `VENDORED_FROM` line. Change the library in its own repo, merge, then re-vendor.
- **Look (Peter):** elegance, Swiss precision; ASTRID's greys; Indigo only where the spec says. Rate and Time are
  dropdowns; the seven sliders shade light to dark (`slider-ramp-1…7`); thin grooves. Rectangles with small rounded
  corners, never pills; only dots are circles. No green.
- **Tokens only.** Colours, sizes and motion come from nc-ui tokens. Any other accent colour: stop and ask Peter.
- **Copy:** short plain sentences. **Old saves always load** (`state.ts` sanitizes forward).

## Where to ask

Open an issue on netcomposer-art/vane. Peter Semmelhack decides product, sound and design questions.
