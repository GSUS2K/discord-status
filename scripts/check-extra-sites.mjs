import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read = path => readFileSync('extension/'+path,'utf8');
const manifest = JSON.parse(read('manifest.json'));
assert(manifest.permissions.includes('activeTab'));
assert(!manifest.host_permissions.includes('https://*/*'));
const listen = {addListener(){}};
const tab = {id:31, url:'https://player.example/watch/42?private=value',active:true};
const origin = new URL(tab.url).origin;
let worker, navigate, removed, revoked, allowed=false, calls=0;
const local={}, session={}, posts=[];
const storage = obj => ({get:async()=>obj,set:async data=>Object.assign(obj,data)});
const {window} = new JSDOM('<title>Film</title><meta property="og:site_name" content="Stream"><meta property="og:image" content="/cover.jpg"><link rel="icon" href="/icon.png"><video></video>',{url:tab.url});
const player=window.document.querySelector('video');
Object.defineProperties(player,{paused:{value:false,writable:true},readyState:{value:4},duration:{value:600},currentTime:{value:25}});
const api = {
  runtime:{getManifest:()=>manifest,getURL:p=>'chrome-extension://test/'+p,onMessage:listen},
  storage:{local:storage(local),session:storage(session),onChanged:listen},
  alarms:{onAlarm:listen},
  permissions:{contains:async()=>allowed,remove:async()=>{allowed=false},onRemoved:{addListener(fn){revoked=fn}}},
  tabs:{get:async()=>({...tab}),query:(_,cb)=>cb([tab]),sendMessage(){},onActivated:listen,
    onRemoved:{addListener(fn){removed=fn}},onUpdated:{addListener(fn){navigate=fn}}},
  scripting:{executeScript:async({func,args})=>{calls++;return [{result:func(...args)}]}}
};
const run = code => vm.runInContext(code,worker);
worker=vm.createContext({chrome:api,URL,AbortSignal,document:window.document,navigator:window.navigator,
  location:window.location,importScripts:file=>run(read('scripts/'+file)),setTimeout,
  fetch:async(url,options)=>{
    if(options.method==='POST')posts.push([url,JSON.parse(options.body || '{}')]);
    return {ok:true,status:200,json:async()=>({discord_rpc:'connected'})};
  }});
run(read('scripts/background.js'));
await run('extraReady');
run('extraSettingsReady=true');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const cmd=(command,rule={})=>worker.extraCommand({command,origin,tabId:31,rule});
worker.refreshOpenTabs();
assert.equal(calls,0);
assert.equal(worker.extraOrigin('https://www.youtube.com/watch?v=x'),'');
for (const url of ['https://bank.example/','https://login.example/','https://foo.example/checkout','https://player.example/sign-in','http://127.0.0.1','file:///private','chrome://settings','https://host.local']) assert.equal(worker.extraOrigin(url),'',url);
const preview=(await cmd('preview',{pattern:'{action} · {title} on {site}'})).preview;
assert.equal(preview.details,'Watching · Film on Stream');
assert.equal(preview.thumbnailUrl,origin+'/cover.jpg');
assert.equal(preview.mediaCurrentTime,25);
assert.equal(preview.mediaDuration,600);
assert.equal(posts.length,0);
await assert.rejects(cmd('always'),/permission/);
await cmd('once');
await tick();
assert.equal(posts.at(-1)[1].activities[0].details,'Film');
assert(!JSON.stringify(posts).includes('private=value'));
assert(!JSON.stringify(posts).includes('/watch/'));
assert(!JSON.stringify(posts).includes('extraOrigin'));
player.paused=true;
await worker.scanExtra(tab);
assert.equal(posts.at(-1)[1].activities[0].state,'Paused');
assert(!worker.extraRule({...tab,id:32}));
assert(!worker.extraRule({...tab,incognito:true}));
navigate(31,{url:'https://elsewhere.example/'},{...tab,url:'https://elsewhere.example/'});
await tick();
assert(!worker.extraRule(tab));
assert(!run('activityRegistry[31]'));
allowed=true;
await cmd('always',{name:'Cinema',format:'site'});
await tick();
assert(worker.extraRule({...tab,id:32}));
assert(!worker.extraRule({...tab,url:'https://sub.player.example/'}));
assert.equal(run('activityRegistry[31].details'),'Cinema');
assert.equal(run('activityRegistry[31].thumbnailUrl'),origin+'/icon.png');
assert(!JSON.stringify(posts.at(-1)).includes('Film'));
run("settings.blockedDomains = ['player.example']");
assert(!worker.extraRule(tab));
run('settings.blockedDomains = []');
allowed=false;
await revoked({origins:[origin+'/*']});
assert(!worker.extraRule(tab));
assert(!run('activityRegistry[31]'));
await cmd('never');
await assert.rejects(cmd('preview'));
await cmd('forget');
window.document.body.innerHTML='<input type="password">';
await assert.rejects(cmd('preview'),/sensitive/);
window.close();
console.log('Extra sites: preview, permissions, playback, artwork, redaction, navigation, revocation and sensitive pages passed');

const popup = new JSDOM(read('popup.html'),{url:'https://local.test',runScripts:'outside-only'});
const ui = popup.window;
const events=[];
ui.chrome={
  tabs:{query:async()=>[tab]},
  runtime:{sendMessage:async msg=>{
    events.push(msg);
    if(msg.command==='info')return {origin,rule:{mode:'ask'}};
    if(msg.command==='preview')return {preview};
    return {ok:true};
  }},
  permissions:{request:async spec=>{assert.equal(spec.origins[0],origin+'/*');return true;}}
};
await ui.eval(read('extra-sites-ui.js'));
const find=s=>ui.document.querySelector('#extraSite '+s);
assert.equal(find('summary b').textContent,'player.example');
assert.equal(events.length,1);
await find('[data-act=preview]').onclick();
assert.match(find('.extra-preview').textContent,/Film/);
find('input').value='Cinema';
await find('[data-act=always]').onclick();
assert.equal(events.at(-1).rule.name,'Cinema');
assert.equal(events.at(-1).command,'always');
assert.equal(find('summary small').textContent,'Always share');
await find('[data-act=never]').onclick();
assert(find('[data-act=once]').hidden);
await find('[data-act=forget]').onclick();
assert.equal(find('summary small').textContent,'Ask before sharing');
ui.close();
console.log('Extra website popup controls passed');
