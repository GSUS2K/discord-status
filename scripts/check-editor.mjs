import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Keep the editor tests independent of Discord, file dialogs and network access.
function element() {
  return {
    value: '', children: [], handlers: {},
    addEventListener(k, handler) { this.handlers[k] = handler; },
    add(child) { this.children.push(child); },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    getAttribute(k) { return this[k]; },
    removeAttribute(k) { delete this[k]; },
    checkValidity() { return true; },
    click() { this.clicked = true; }
  };
}
const dom = new Map();
function node(id) {
  if (!dom.has(id)) dom.set(id, element());
  return dom.get(id);
}
const host = element();
const links = Array.from({length: 4}, element);
const images = [element(), element()];
const captions = [element(), element()];
host.querySelector = node;
host.querySelectorAll = key => key === 'img' ? images : key === '.link-fields input' ? links : captions;
node('[data-scheduled]').querySelector = node;
node('uploadArtwork').before = () => {};
const local = new Map();
const prefs = { enabled: true, privacyMode: 'normal' };
const context = {
  URL, Date, console,
  document: { getElementById: node, createElement: tag => tag === 'div' ? host : element() },
  window: { addEventListener() {} },
  Option: class { constructor(label,value) { this.label = label; this.value = value; } },
  localStorage: { getItem: key => local.get(key), setItem: (key,v) => local.set(key,v) },
  chrome: { storage: {local: {
    get: async () => prefs,
    set: async values => Object.assign(prefs,values),
    remove: async key => { delete prefs[key]; }
  }}, alarms: { create: async () => {}, clear: async () => {} } }
};
vm.runInNewContext(readFileSync('extension/studio.js','utf8'), context);
const editor = context.window.statusEditor;
editor.load({ title: 'Working', message: 'Review', minutes: 15, buttons: [{label:'Docs', url:'https://example.org/docs'}] });
assert.equal(node('strong').textContent, 'Working');
assert.equal(captions[0].textContent, 'Review');
assert.equal(editor.request(1000).expiresAt, 901000);
node('[data-save]').onclick();
assert.equal(JSON.parse(local.get('statusPresets')).length, 1);
editor.load({title: 'Other'});
node('.preset-actions').children[0].onclick();
assert.equal(editor.request().title, 'Working');
assert(node('setActivityBtn').clicked);
links[1].value = 'file:///private';
assert.throws(() => editor.request(), /HTTPS/);
links[1].value = 'https://example.org/docs';
node('[type=datetime-local]').value = new Date(Date.now()+3600000).toISOString();
await node('[data-plan]').onclick();
assert.equal(prefs.scheduledStatus.request.title, 'Working');
assert.equal(prefs.scheduledStatus.request.expiresAt - prefs.scheduledStatus.startAt, 900000);
await node('button').onclick();
assert.equal(prefs.scheduledStatus, undefined);
node('select').value = 'Working';
node('[data-forget]').onclick();
assert.equal(JSON.parse(local.get('statusPresets')).length, 0);
console.log('Preset switching, preview, buttons, duration, scheduling and cancellation passed');
const backupNodes = new Map();
function field(id) {
  if (!backupNodes.has(id)) backupNodes.set(id, element());
  return backupNodes.get(id);
}
field('rulesPanel').querySelector = () => field('ruleOutput');
field('transfer').querySelector = () => field('backupOutput');
const stored = { serverUrl:'http://localhost:17654', privacyMode:'normal', enabledSites:['youtube'], incognitoNever:true,
  blockedDomains:[], requirePlayingSites:[], siteRules:[], logs:['private'], scheduledStatus:{title:'private'} };
const options = {
  ...context,
  DEFAULTS:{serverUrl:'http://localhost:17654',privacyMode:'normal',enabledSites:'youtube',incognitoNever:true,blockedDomains:[],requirePlayingSites:[]},
  SUPPORTED_SITES:[['youtube','YouTube']],
  document: {getElementById:field, createElement:element},
  location:{ reload() {} },
  Blob, setTimeout:fn => fn(),
  validateServerUrl: url => url === 'http://localhost:17654' ? '' : 'bad',
  chrome: {storage:{local:{
    get:async defaults => Object.fromEntries(Object.keys(defaults).map(key => [key,stored[key] ?? defaults[key]])),
    set:async values => Object.assign(stored,values)
  }}}
};
vm.runInNewContext(readFileSync('extension/preferences.js','utf8'), options);
await new Promise(resolve => setImmediate(resolve));
field('ruleName').value = 'youtube';
field('rulePrivacy').value = 'name';
field('ruleIcon').value = 'https://example.org/icon.png';
await field('saveRule').onclick();
assert.equal(stored.siteRules[0].privacy,'name');
await field('exportPrefs').onclick();
const json = field('backupText').value;
assert(!json.includes('private'));
assert.equal(JSON.parse(json).settings.siteRules[0].name, 'youtube');
await field('removeRule').onclick();
assert.equal(stored.siteRules.length,0);
field('backupText').value = json.replace('localhost','example.org');
await field('restorePrefs').onclick();
assert.equal(stored.siteRules.length,0);
field('backupText').value = json;
await field('restorePrefs').onclick();
assert.equal(stored.siteRules[0].privacy,'name');
console.log('Rule editing, backup exclusions and validated settings restoration passed');
