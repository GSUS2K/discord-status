import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(path, 'utf8');
const script = read('extension/release.js');
assert.equal(script, read('tauri-ui/release.js'));
assert.equal(read('extension/release.css'), read('tauri-ui/release.css'));
for (const page of ['extension/popup', 'extension/options', 'tauri-ui/index', 'tauri-ui/settings']) {
  const html = read(page + '.html');
  for (const marker of ['id="releaseHub"', 'src="release.js"', 'href="release.css"']) assert(html.includes(marker), page);
}
const context = { document: { getElementById() {} } };
vm.runInNewContext(script.replace('if (!hub) return;', 'if (!hub) { globalThis.advice = advice; return; }'), context);
const { advice } = context;
const pair = { app: '1.0.53', ext: '1.0.53' };
assert.equal(advice(pair, '1.0.51'), 'Versions match');
assert.equal(advice(pair, '1.0.53'), 'Versions match');
assert.equal(advice(pair, '1.0.100'), 'Updates available');
assert.equal(advice({ ...pair, ext: '1.0.9' }), 'Update extension');
assert.equal(advice({ ...pair, app: '1.0.9' }), 'Update companion');
assert.equal(advice({ ...pair, expected: '1.1.0' }), 'Update extension');
assert.equal(advice({ app: pair.app }), 'Check extension');
assert.equal(advice({ ext: pair.ext }), 'Check companion');
assert.equal(advice(pair, '2.0.0-beta'), 'Versions match');
console.log('Version notices, expected versions, offline states and shared release UI passed');
