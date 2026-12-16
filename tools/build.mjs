// Builds the single Lovelace resource from the plugin source and the vendored
// Cielo Weather Card sky modules. No dependencies and no minification.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");

const pkg = JSON.parse(read("package.json"));
const cielo = JSON.parse(read("vendor/cielo/upstream.json"));
const plugin = read("src", "animated-background.js");
const expectedVersion = `const Animated_Background_Version = "${pkg.version}";`;
if (!plugin.includes(expectedVersion)) {
  throw new Error(`src/animated-background.js must declare ${expectedVersion}`);
}

const cieloDir = join(root, "vendor", "cielo", "src");
const cieloFiles = readdirSync(cieloDir).filter((name) => name.endsWith(".js")).sort();
const cieloSource = cieloFiles
  .map((name) => `// ---- Cielo ${name} ----\n${read("vendor", "cielo", "src", name).trim()}\n`)
  .join("\n")
  .replaceAll("__VERSION__", `${cielo.version}-bg`);

const background = read("vendor", "cielo", "background.js").trim();
const cradle = `// ---- Cielo Weather Card ${cielo.version} (background-only adaptation, MIT) ----
(function () {
  if (typeof window === "undefined" || typeof HTMLElement === "undefined" || !window.customElements) return;
${cieloSource}
${background}
})();
`;

const out = `/*!
 * Animated Background ${pkg.version} - fork of rbogdanov/lovelace-animated-background (5c7f48f).
 * Local /local videos, first-frame posters, canvas renderer (no native PLAY overlay),
 * and the Cielo Weather Card ${cielo.version} animated sky (MIT, https://github.com/fabioscarparo/cielo-weather-card).
 */
${cradle}
${plugin}`;

const dist = join(root, "dist", "animated-background.js");
const kb = (Buffer.byteLength(out) / 1024).toFixed(1);
if (process.argv.includes("--check")) {
  if (!existsSync(dist) || readFileSync(dist, "utf8") !== out) {
    throw new Error("dist/animated-background.js is out of date; run node tools/build.mjs");
  }
  console.log(`dist/animated-background.js ${pkg.version} is up to date (${kb} KiB)`);
} else {
  writeFileSync(dist, out);
  console.log(`dist/animated-background.js ${pkg.version} (Cielo ${cielo.version}, ${cieloFiles.length} modules, ${kb} KiB)`);
}
