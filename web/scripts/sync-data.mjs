// Copies the images and downloads from ../data into public/, before every build.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = join(web, "../data");
const files = join(web, "public/files");

rmSync(files, { recursive: true, force: true });
mkdirSync(join(files, "views"), { recursive: true });
mkdirSync(join(files, "observations"));
for (const name of readdirSync(join(data, "views"))) {
  if (name.endsWith(".webp")) cpSync(join(data, "views", name), join(files, "views", name));
}
cpSync(join(data, "land"), join(files, "land"), { recursive: true });
for (const name of readdirSync(join(data, "observations"))) {
  if (name.endsWith(".csv")) {
    cpSync(join(data, "observations", name), join(files, "observations", name));
  }
}
// MapLibre loads its worker from a separate file.
for (const name of readdirSync(join(web, "node_modules/maplibre-gl/dist"))) {
  if (/^maplibre-gl-(worker|shared)\.mjs$/.test(name)) {
    cpSync(join(web, "node_modules/maplibre-gl/dist", name), join(files, name));
  }
}
cpSync(join(data, "summary.json"), join(files, "summary.json"));
cpSync(join(data, "lakes.geojson"), join(files, "lakes.geojson"));
