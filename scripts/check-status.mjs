import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(file, 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const listener = { addListener() {} };
let receive;
let report;
const context = vm.createContext({
  URL,
  chrome: {
    runtime: { getManifest: () => manifest, onMessage: { addListener(fn) { receive = fn; } } },
    alarms: { onAlarm: listener },
    tabs: { onUpdated: listener, onRemoved: listener, onActivated: listener },
    storage: { local: { get() {}, set() {} }, onChanged: listener }
  },
  fetch: async (_url, options) => {
    report = JSON.parse(options.body);
    return { ok: true, status: 200 };
  }
});
vm.runInContext(read('extension/scripts/background.js'), context);
const run = code => vm.runInContext(code, context);
const configured = [...run('DEFAULT_ENABLED_SITES')];
const routed = new Set();
for (const { matches } of manifest.content_scripts) {
  for (const pattern of matches) {
    const url = pattern.replace('*.', 'example.').replace('*', 'example');
    const key = context.siteForUrl(url);
    assert(configured.includes(key), pattern);
    routed.add(key);
  }
}
for (const key of configured) {
  assert(routed.has(key), key);
  for (const root of ['extension', 'tauri-ui']) {
    assert(existsSync(root + '/site-icons/' + key + '.png'), root + ' missing ' + key);
  }
}
const rust = read('src-tauri/src/main.rs').split('fn system_icon_key(')[1].split('fn is_vlc_app')[0];
for (const [,key] of rust.matchAll(/=> "([a-z0-9]+)"/g)) {
  assert(existsSync('tauri-ui/site-icons/' + key + '.png'), 'Missing desktop icon ' + key);
}
run("settings.enabledSites = ['youtube', 'google']");
assert(!context.isUrlSupported('https://music.youtube.com/'));
assert(!context.isUrlSupported('https://docs.google.com/'));
assert(!context.isUrlSupported('https://example.org/?next=youtube.com'));
assert(context.isUrlSupported('https://www.youtube.com/'));
assert.equal(context.contentScriptsForUrl('https://github.com/user/netflix.com')[0], 'scripts/generic.js');
const send = data => new Promise(resolve => receive({ action: 'setManualActivity', title: 'Design', ...data }, {}, resolve));
assert.equal((await send({ iconUrl: 'file:///private.png' })).ok, false);
assert.equal(report, undefined);
const iconUrl = 'https://example.org/icon.png';
const thumbnailUrl = 'https://example.org/cover.jpg';
assert.equal((await send({ iconUrl, thumbnailUrl })).ok, true);
assert.equal(report.selectedActivityId, 'manual:extension');
assert.equal(report.activities[0].smallImageKey, iconUrl);
assert.equal(report.activities[0].thumbnailUrl, thumbnailUrl);
run('settings.logosOnly = true');
assert.equal(context.privacyTransformActivity({ tabId: 1, thumbnailUrl }).thumbnailUrl, '');
assert.equal(context.privacyTransformActivity({ platform: 'Manual', thumbnailUrl }).thumbnailUrl, thumbnailUrl);
run("settings.privacyMode = 'platform'");
const hidden = context.privacyTransformActivity({
  platform: 'YouTube', url: 'https://youtube.com/secret', thumbnailUrl, smallImageKey: iconUrl,
  activityName: 'secret', episodeTitle: 'secret', details: 'secret', tabTitle: 'secret'
});
assert(!/secret|https:/.test(JSON.stringify(hidden)));
assert.equal(hidden.largeImageKey, 'youtube');
run("settings.privacyMode = 'private'");
assert.equal(context.privacyTransformActivity(hidden), null);
assert.equal((await send({ iconUrl })).ok, false);
console.log('Site routing, bundled artwork, privacy and manual status checks passed');
run("settings.privacyMode = 'normal'; settings.siteRules = [{name:'youtube', privacy:'name', icon:'https://example.org/brand.png'}]");
const privateTab = { tabId: 7, id: 'tab:7', platform: 'YouTube', sourceUrl: 'https://youtube.com/secret', tabTitle: 'secret', details: 'secret' };
const redacted = context.privacyTransformActivity(privateTab);
assert.equal(redacted.thumbnailUrl, 'https://example.org/brand.png');
assert(!JSON.stringify(redacted).includes('secret'));
run("settings.siteRules[0].privacy='block'");
assert.equal(context.privacyTransformActivity(privateTab), null);
context.privateTab = privateTab;
run('activityRegistry[7] = privateTab');
const selection = await new Promise(resolve => receive({ action: 'selectActivityTab', tabId: 7 }, {}, resolve));
assert.equal(selection.ok, false);
run('removeDisabledActivities()');
assert.equal(run('activityRegistry[7]'), undefined);
const storage = {};
const alarms = [];
context.chrome.storage.local.get = async () => ({ ...storage });
context.chrome.storage.local.remove = async key => { delete storage[key]; };
context.chrome.alarms.create = async (key, options) => { alarms.push({key, options}); };
const startAt = Date.now() + 120000;
storage.scheduledStatus = { startAt, request: { title: 'Focus', buttons: [{label: 'Site', url: 'https://example.org'}], expiresAt: startAt + 60000 } };
await context.checkSchedule();
assert.equal(alarms.at(-1).options.when, startAt);
storage.scheduledStatus.startAt = Date.now() - 1000;
await context.checkSchedule();
assert.equal(storage.scheduledStatus, undefined);
assert.equal(report.activities[0].activityName, 'Focus');
assert.equal(report.activities[0].buttons[0].label, 'Site');
assert.equal(report.activities[0].expiresAt, startAt + 60000);
storage.privacyMode = 'private';
storage.scheduledStatus = { startAt: Date.now() - 10, request: { title: 'Hidden' } };
await context.checkSchedule();
assert.equal(report.activities[0].activityName, 'Focus');
assert.equal(storage.scheduledStatus, undefined);
console.log('Website overrides, blocked tab selection and scheduled delivery passed');

run("settings.privacyMode = 'normal'; settings.siteRules = [{name:'youtube',privacy:'normal',profile:'Studying'}]");
const profiled = context.privacyTransformActivity({tabId:7, platform:'YouTube', largeImageKey:'youtube', details:'secret', url:'https://youtube.com/private'});
assert.equal(profiled.details, 'Studying');
assert(!JSON.stringify(profiled).includes('secret'));
storage.privacyMode = 'normal';
storage.presetQueue = [{title:'A',message:'Alpha'}, {title:'B',message:'Beta'}];
context.chrome.storage.local.set = async data => Object.assign(storage, data);
await context.runCommand('next-preset');
assert.equal(storage.lastPreset, 'A');
await context.runCommand('next-preset');
assert.equal(storage.lastPreset, 'B');
await context.runCommand('toggle-sharing');
assert.equal(storage.enabled,false);
console.log('Automatic profiles, preset cycling and pause passed');
