// MapLibre v6 starts its web worker from a sibling file next to the main module. Bundlers move the
// main module, so serve the worker (and the shared chunk it imports) as static files instead.
import { cpSync, mkdirSync } from "node:fs";

const src = new URL("../node_modules/maplibre-gl/dist/", import.meta.url);
const dest = new URL("../public/maplibre/", import.meta.url);
mkdirSync(dest, { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) cpSync(new URL(f, src), new URL(f, dest));
