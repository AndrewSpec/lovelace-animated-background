const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cieloDir = path.join(root, 'vendor', 'cielo', 'src');
const shaderDir = path.join(cieloDir, 'shaders');

// Mirrors tools/build.mjs: every file in src/shaders is injected right before
// 50-shader.js, which only stitches the fragments together.
function cieloModules() {
  return fs.readdirSync(cieloDir)
    .filter(name => name.endsWith('.js'))
    .sort()
    .flatMap(name => {
      const files = name === '50-shader.js'
        ? fs.readdirSync(shaderDir)
          .filter(shader => shader.endsWith('.js'))
          .sort()
          .map(shader => ({ name: `shaders/${shader}`, file: path.join(shaderDir, shader) }))
        : [];
      files.push({ name, file: path.join(cieloDir, name) });
      return files;
    });
}

function readShaderSource() {
  return cieloModules()
    .filter(({ name }) => name === '50-shader.js' || name.startsWith('shaders/'))
    .map(({ file }) => fs.readFileSync(file, 'utf8'))
    .join('\n');
}

module.exports = { cieloDir, cieloModules, readShaderSource };
