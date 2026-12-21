// Builds the single Lovelace resource from the plugin source and the vendored
// Cielo Weather Card sky modules. No dependencies and no minification.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");

const pkg = JSON.parse(read("package.json"));
const cielo = JSON.parse(read("vendor/cielo/upstream.json"));
// Each standalone module exposes a single factory or pure function. Keep its
// private helpers isolated from the other modules and from the HA window.
function moduleFactory(file, name) {
  const source = read('src', file);
  const declaration = `export function ${name}(`;
  if (!source.includes(declaration)) throw new Error(`Missing ${name} in ${file}`);
  return `// ${file}\nconst ${name} = (() => {\n${source.replace(declaration, `function ${name}(`)}\nreturn ${name};\n})();`;
}
const plugin = [
  moduleFactory('scene.mjs', 'resolveScene'),
  moduleFactory('dashboard.mjs', 'watchDashboard'),
  moduleFactory('session.mjs', 'createSession'),
  moduleFactory('store.mjs', 'createStore'),
  moduleFactory('preview.mjs', 'createPreview'),
  moduleFactory('playback.mjs', 'playMedia'),
  moduleFactory('local-media.mjs', 'createLocalVideos'),
  read('src', 'animated-background.js')
].join('\n\n');
const notices = [read('LICENSE'), read('vendor/cielo/LICENSE'), read('vendor/cielo/NOTICE.md')]
  .map(text => text.trim().replace(/[ \t]+$/gm, '').replaceAll('*/', '* /')).join('\n\n');

const cieloDir = join(root, "vendor", "cielo", "src");
const shaderDir = join(cieloDir, "shaders");
const cieloFiles = readdirSync(cieloDir).filter((name) => name.endsWith(".js")).sort();
const shaderFiles = readdirSync(shaderDir).filter((name) => name.endsWith(".js")).sort();
const cieloEntries = cieloFiles.flatMap((name) => {
  const entries = name === "50-shader.js"
    ? shaderFiles.map((shader) => ({ label: `shaders/${shader}`, path: join("vendor", "cielo", "src", "shaders", shader) }))
    : [];
  entries.push({ label: name, path: join("vendor", "cielo", "src", name) });
  return entries;
});
const cieloSource = cieloEntries
  .map(({ label, path }) => `// ---- Cielo ${label} ----\n${read(path).trim()}\n`)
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
 * Animated Background ${pkg.version} for Home Assistant.
 * Local /local videos, first-frame posters, canvas renderer (no native PLAY overlay),
 * and the Cielo Weather Card ${cielo.version} animated sky (MIT, https://github.com/fabioscarparo/cielo-weather-card).

${notices}
 */
${cradle}
(() => {
'use strict';
${plugin}
})();
`;

const dist = join(root, "dist", "animated-background.js");
const kb = (Buffer.byteLength(out) / 1024).toFixed(1);
if (process.argv.includes("--check")) {
  if (!existsSync(dist) || readFileSync(dist, "utf8") !== out) {
    throw new Error("dist/animated-background.js is out of date; run node tools/build.mjs");
  }
  console.log(`dist/animated-background.js ${pkg.version} is up to date (${kb} KiB)`);
} else {
  writeFileSync(dist, out);
  console.log(`dist/animated-background.js ${pkg.version} (Cielo ${cielo.version}, ${cieloEntries.length} modules, ${kb} KiB)`);
}
