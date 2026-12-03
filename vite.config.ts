import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { ncUiLive } from "./vendor/nc-ui/vite.js";

const vendor = (path: string) => fileURLToPath(new URL(`./vendor/${path}`, import.meta.url));

// Served at netcomposer.art/vane/, next to /studio/ and the instruments (one origin: the Studio loads VANE in a
// same-origin iframe). The look comes from the one live nc-ui at /nc-ui/ (ncUiLive links it last in <head>).
export default defineConfig({
  base: "/vane/",
  plugins: [ncUiLive()],
  resolve: {
    alias: [
      { find: "@netcomposer/nc-clock", replacement: vendor("nc-clock/src/index.ts") },
      { find: "@netcomposer/nc-notes", replacement: vendor("nc-notes/src/index.ts") },
      { find: "@netcomposer/nc-situation", replacement: vendor("nc-situation/src/index.ts") },
      { find: "@netcomposer/meridian", replacement: vendor("meridian/meridian.ts") },
      {
        find: /^@netcomposer\/nc-ui\/taper$/,
        replacement: vendor("nc-ui/src/primitives/taper.js"),
      },
      {
        find: /^@netcomposer\/nc-ui\/hit-shape$/,
        replacement: vendor("nc-ui/src/primitives/hit-shape.js"),
      },
      { find: /^@netcomposer\/nc-ui$/, replacement: vendor("nc-ui/dist/nc-ui.min.js") },
    ],
  },
  build: {
    target: "es2022",
  },
});
