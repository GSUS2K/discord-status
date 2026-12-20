import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(file, 'utf8');
const manifest = JSON.parse(read('extension/manifest.json'));
const listener = { addListener() {} };
let receive, onNavigation, onClose;
let report;
const context = vm.createContext({
  URL, AbortSignal, setTimeout,
  chrome: {
    runtime: { getManifest: () => manifest, onMessage: { addListener(fn) { receive = fn; } } },
    alarms: { onAlarm: listener },
    tabs: { onUpdated: { addListener(fn) { onNavigation = fn; } }, onRemoved: { addListener(fn) { onClose = fn; } }, onActivated: listener },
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
assert.deepEqual([...context.contentScriptsForUrl('https://github.com/user/netflix.com')], ['scripts/cover.js', 'scripts/generic.js']);
for (const {js} of manifest.content_scripts) {
  if (!js.includes('scripts/googlemeet.js')) assert.equal(js[0], 'scripts/cover.js');
}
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

for (const platform of configured) {
  const url = 'https://raw.githubusercontent.com/GSUS2K/discord-status/main/extension/site-icons/' + platform + '.png';
  const item = context.activityFromCompanionSnapshot({platform, largeImageKey: url});
  assert.equal(item.largeImageKey, platform);
}
// Let the earlier pause command finish clearing its activity.
await new Promise(resolve => setImmediate(resolve));
const calls = [];
context.fetch = async (url, options) => {
  calls.push([url, options.method]);
  return {ok:true, json: async () => ({discord_rpc:'connected'})};
};
run('isEnabled = false');
const result = await new Promise(resolve => receive({action:'reconnectDiscord'}, {}, resolve));
assert.equal(result.ok, true);
assert(calls.some(([url, method]) => url.endsWith('/api/reconnect-rpc') && method === 'POST'));
assert.equal(calls.filter(([,method]) => method === 'POST').length, 1);
console.log('Legacy icon snapshots and reconnect while paused passed');

const posts = [];
context.fetch = async (_, options) => {
  posts.push(JSON.parse(options.body));
  return {ok:true, status:200};
};
run("isEnabled = true; mode = 'auto'; selectedTabId = null; activityRegistry = {}; invalidateReport()");
const sample = {tabId: 8, id:'tab:8', platform:'Netflix', details:'First movie', isPlaying:true,
  mediaDuration:1000, mediaCurrentTime:25, lastSeen:100000, largeImageKey:'netflix'};
const publish = changes => context.reportActivitiesToBackend('http://localhost:17654', {...sample, ...changes});
await Promise.all([publish({}), publish({})]);
for (let n = 1; n <= 9; n++) await publish({mediaCurrentTime:25+n*2, lastSeen:100000+n*2000});
assert.equal(posts.length,1);
await publish({mediaCurrentTime:170, lastSeen:120000});
await publish({mediaCurrentTime:170, isPlaying:false});
await publish({mediaCurrentTime:170, isPlaying:false, lastSeen:125000});
await publish({mediaCurrentTime:170, isPlaying:true});
await publish({details:'Second movie'});
await publish({details:'Second movie', thumbnailUrl:'https://example.org/poster.jpg'});
assert.equal(posts.length,6);
assert.equal(posts[2].activities[0].isPlaying,false);
assert.equal(posts[4].activities[0].details,'Second movie');
assert.notEqual(context.pageIdentity('https://www.netflix.com/watch/1'),context.pageIdentity('https://www.netflix.com/watch/2'));
assert.notEqual(context.pageIdentity('https://www.youtube.com/watch?v=a'),context.pageIdentity('https://www.youtube.com/watch?v=b'));
context.invalidateReport();
await publish({details:'Second movie', thumbnailUrl:'https://example.org/poster.jpg'});
assert.equal(posts.length,7);
console.log('Duplicate suppression, seek, pause, resume, title, artwork and reconnect passed');

context.chrome.tabs.sendMessage = () => {};
run("activeTabId = selectedTabId = 8; settings.enabledSites = ['netflix']; settings.siteRules = []; settings.logosOnly = false; settings.requirePlayingSites = []");
const first = { ...sample, url:'https://www.netflix.com/watch/11', sourceUrl:'https://www.netflix.com/watch/11' };
context.first = first;
run('activityRegistry[8] = currentActivity = first');
const nextUrl = 'https://www.netflix.com/watch/22?trackId=test';
onNavigation(8,{url:nextUrl},{id:8,url:nextUrl});
assert.equal(run('activityRegistry[8]'), undefined);
assert.equal(run('currentActivity'), null);
assert.equal(run('selectedTabId'), 8);
const sendFromTab = activity => new Promise(resolve => receive({action:'activityDetected',activity},{tab:{id:8,url:nextUrl}},resolve));
assert.equal((await sendFromTab(first)).reason,'previous-page');
await sendFromTab({...sample,details:'Second movie',url:'https://www.netflix.com/watch/22',isPlaying:false});
assert.equal(posts.at(-1).activities[0].details,'Second movie');
assert.equal(posts.at(-1).activities[0].isPlaying,false);
assert.equal(posts.at(-1).activities[0].sourceUrl,'https://www.netflix.com/watch/22');
console.log('Pinned tab navigation, late detector replies and clean Netflix links passed');

const tick = () => new Promise(resolve => setImmediate(resolve));
const pick = tabId => new Promise(resolve => receive({action:'selectActivityTab',tabId},{},resolve));
run("activityRegistry[9] = {...activityRegistry[8],id:'tab:9',tabId:9,details:'Other movie',isPlaying:true}");
assert((await pick(8)).ok);
run("activeTabId = 9; applyBestActivity()");
await tick();
assert.equal(run('currentActivity.tabId'),8);
assert.equal(posts.at(-1).selectedActivityId,'tab:8');
onClose(8);
await tick();
assert.equal(run('selectedTabId'),null);
assert.equal(run('currentActivity.tabId'),9);
assert.equal((await sendFromTab(first)).ok,false);
assert(!run('activityRegistry[8]'));
assert(!posts.at(-1).activities.some(a=>a.tabId===8));
run("activeTabId=null; activityRegistry[10]={...activityRegistry[9],id:'tab:10',tabId:10,lastSeen:Date.now()+2000}");
assert.equal(context.pickAutoActivity().tabId,9);
assert((await send({title:'Twest',message:'hi',submessage:'o'})).ok);
assert.equal(posts.at(-1).selectionIntent,'choose');
onClose(10);
await tick();
assert.equal(posts.at(-1).selectionIntent,'inventory');
assert.equal(run('currentActivity.activityName'),'Twest');
await pick(null);
await tick();
assert.equal(posts.at(-1).selectionIntent,'choose');
assert.equal(posts.at(-1).selectedActivityId,null);
assert.equal(run('currentActivity.tabId'),9);
const closing = [];
context.fetch = async (url,options) => {
  if (options.method === 'POST') closing.push(url);
  return {ok:true,json:async()=>({discord_rpc:'connected'})};
};
onClose(9);
await tick();
assert.equal(run('currentActivity'),null);
assert(closing.at(-1).endsWith('/api/clear-activity'));
console.log('Pin, background updates, custom status, Auto, late messages and final tab closure passed');

// A delayed health reply for a previous pin must not override a later custom click.
let releaseHealth;
context.fetch = async (url,options) => {
  if (options.method === 'POST') return {ok:true,status:200};
  return new Promise(resolve => { releaseHealth = () => resolve({ok:true,json:async()=>({
    discord_rpc:'connected',selected_activity_id:'tab:22',last_activity:{id:'tab:22'}
  })}); });
};
const staleHealth = context.refreshBackendHealth();
await send({title:'Twest',message:'hi',submessage:'o'});
releaseHealth();
await staleHealth;
assert.equal(run('currentActivity.activityName'),'Twest');
assert.equal(run('selectedTabId'),null);
const ordered = [];
let finishFirst;
context.fetch = async (_,options) => {
  ordered.push(JSON.parse(options.body).activities[0].activityName);
  if (ordered.length===1) await new Promise(resolve=>{finishFirst=resolve;});
  return {ok:true,status:200};
};
const older = send({title:'First'});
const newer = send({title:'Second'});
await tick();
assert.deepEqual(ordered,['First']);
finishFirst();
await Promise.all([older,newer]);
assert.deepEqual(ordered,['First','Second']);
assert.equal(run('currentActivity.activityName'),'Second');
run("activityRegistry={1:{tabId:1,lastSeen:Date.now(),isPlaying:false},2:{tabId:2,lastSeen:Date.now(),isPlaying:true}}; activeTabId=1; autoPickMode='smart'");
assert.equal(context.pickAutoActivity().tabId,2);
run("autoPickMode='active'");
assert.equal(context.pickAutoActivity().tabId,1);
console.log('Delayed health, rapid custom clicks, Smart Auto and Active Tab Only passed');
