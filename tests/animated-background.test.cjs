const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Marketplace entry points to the one standalone resource with both MIT notices', () => {
  const {filename} = JSON.parse(read('hacs.json'));
  assert.equal(filename, 'animated-background.js');
  const bundle = read(`dist/${filename}`);
  for (const license of ['LICENSE', 'vendor/cielo/LICENSE']) {
    assert.ok(bundle.includes(read(license).trim()), license);
  }
  assert.match(read('README.md'), /dashboard-preview\.png/);
  assert.ok(fs.existsSync(path.join(root, 'docs/images/dashboard-preview.png')));
});
