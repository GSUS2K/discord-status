import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(path, 'utf8');
for (const ext of ['js', 'css']) {
  assert.equal(read('extension/artwork.' + ext), read('tauri-ui/artwork.' + ext));
}
for (const file of ['studio.js', 'preferences.js']) {
  assert.equal(read('extension/' + file), read('tauri-ui/' + file));
  new vm.Script(read('extension/' + file));
}
const startupConfig = JSON.parse(read('src-tauri/tauri.windows.conf.json'));
assert.equal(startupConfig.mainBinaryName, 'Discord Status Companion');
assert(read('src-tauri/startup.nsh').includes('Discord Status Companion.exe" --register-startup'));
assert(read('src-tauri/startup.wxs').includes('ExeCommand="--register-startup"'));

function control() {
  return {
    value: '', handlers: {},
    addEventListener(name, fn) { this.handlers[name] = fn; },
    removeAttribute(key) { delete this[key]; },
    dispatchEvent() {}, scrollIntoView() {}
  };
}
const fields = Object.fromEntries(['uploadArtwork', 'customTitle', 'customMessage', 'customSubmessage',
  'customImage', 'customIcon'].map(id => [id, control()]));
const dialog = control();
const form = control();
const elements = form.elements = { photo: control(), target: control() };
const parts = Object.fromEntries(['.uploads', 'img', 'output', '[type=submit]', '[type=button]'].map(name => [name, control()]));
dialog.querySelector = () => form;
dialog.close = () => dialog.handlers.close();
form.querySelector = key => parts[key];
form.querySelectorAll = () => Object.values(elements);
const document = {
  getElementById: id => fields[id],
  createElement: tag => tag === 'dialog' ? dialog : {
    prepend() {}, append(...children) { this.children = children; },
    getContext: () => ({ drawImage() {} }),
    toBlob: callback => callback(new Blob(['sanitized'], { type: 'image/png' }))
  },
  body: { append() {} }
};
const uploaded = 'https://basepic.com/images/art.png';
let calls = 0;
let saved;
const context = {
  window: {}, chrome: { storage: { local: { get: async () => ({}) } } }, AbortSignal,
  document, location: { search: '' }, localStorage: { getItem() { return saved; }, setItem(key, data) { saved = data; } },
  URL, Event, FormData, AbortController, setTimeout, clearTimeout,
  createImageBitmap: async () => ({ width: 1500, height: 700, close() {} }),
  fetch: async (url, options) => {
    calls++;
    assert.equal(url, 'http://localhost:17654/api/artwork');
    assert.equal(options.headers['X-Status-Artwork'], '1');
    assert.equal(options.headers['Content-Type'], 'image/png');
    assert.equal(Buffer.from(options.body).toString(), 'sanitized');
    assert.equal(options.credentials, 'omit');
    return { ok: true, json: async () => ({ image_url: uploaded, id: 'anon_test', delete_key: 'sample', expires_at: null }) };
  }
};
vm.runInNewContext(read('extension/artwork.js'), context);
elements.photo.files = [{ type: 'image/svg+xml', size: 80 }];
await elements.photo.handlers.change();
assert(parts['[type=submit]'].disabled);

for (const [index, id] of [['3', 'customImage'], ['4', 'customIcon']]) {
  elements.target.value = index;
  elements.photo.files = [{ type: 'image/png', size: 32000 }];
  const before = calls;
  await elements.photo.handlers.change();
  assert.equal(calls, before, 'Selecting a file must not upload it');
  await form.handlers.submit({ preventDefault() {} });
  assert.equal(fields[id].value, uploaded);
  assert.equal(calls, before + 1);
  assert.equal(JSON.parse(saved)[0].end, null);
  assert.equal(JSON.parse(saved)[0].provider, 'basepic');
}
context.window.__TAURI__ = { core: { async invoke(action, body) {
  assert.equal(action, 'upload_artwork');
  assert.equal(Buffer.from(body).toString(), 'sanitized');
  return { image_url: uploaded, id: 'native', delete_key: 'native-key', expires_at: null };
} } };
await elements.photo.handlers.change();
await form.handlers.submit({ preventDefault() {} });
assert.equal(JSON.parse(saved)[0].token, 'native-key');
assert.equal(calls, 2);
// New and legacy links share one gallery. Deletion must go to the right host.
const gallery = [];
parts['.uploads'].append = row => gallery.push(row.children);
dialog.showModal = () => {};
const legacy = { url: 'https://img.pixelvault.dev/test.png', id: 'old', token: 'old-key' };
saved = JSON.stringify([JSON.parse(saved)[0], { ...legacy, end: Date.now() + 3600000 },
  { ...legacy, id: 'expired', end: Date.now() - 1 }]);
fields.uploadArtwork.handlers.click();
assert.equal(gallery.length, 2);
assert.match(gallery[0][0].textContent, /no expiry/);
let deletions = 0;
context.window.__TAURI__.core.invoke = async (action, { item }) => {
  assert.equal(action, 'remove_artwork');
  assert.equal(item.token, 'native-key');
  deletions++;
};
context.fetch = async (url, options) => {
  assert.equal(url, 'https://api.pixelvault.dev/v1/images/old');
  assert.equal(options.method, 'DELETE');
  assert.equal(options.headers.Authorization, 'Bearer old-key');
  deletions++;
  return { ok: true };
};
for (const [, remove] of gallery.slice(0, 2)) {
  const count = deletions;
  await remove.onclick();
  assert.equal(deletions, count);
  await remove.onclick();
  assert.equal(deletions, count + 1);
}
assert.equal(JSON.parse(saved).length, 0);
console.log('Gallery expiry, confirmation and deletion across both providers passed');
console.log('Upload consent, thumbnail, badge, packaged assets and startup checks passed');
