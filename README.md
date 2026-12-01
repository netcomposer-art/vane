# VANE / ARP

The NetComposer (TRIKI) Studio's arp module. Up to four lanes, each an arpeggiator that never restarts: every
setting is a slider or a dropdown that lands on the next step, the pattern keeps its place. Each lane has its own
notes (a chord or a scale), its own instrument, rate and time signature, so lanes in 5/4, 4/4 and 7/8 drift and meet
again. VANE makes no sound itself: it plays the Studio's instruments over the notes bus.

- `src/driver.ts`: one nc-notes `ArpLane` per lane on the Studio clock; notes sent a quarter second ahead.
- `src/state.ts`: lanes, their sources and settings; old saves load.
- `src/main.ts`, `src/style.css`: the page (nc-ui kit, tokens only).

MIT. Created by Peter Semmelhack.
