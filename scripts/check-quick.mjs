import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = file => readFileSync(file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
for (const file of ['quick.js','quick.css']) assert.equal(read('extension/'+file), read('tauri-ui/'+file));
const manifest = JSON.parse(read('extension/manifest.json'));
assert.equal(new Set(Object.values(manifest.commands).map(c => c.suggested_key.default)).size, 4);
for (const page of ['extension/popup','extension/options','tauri-ui/index','tauri-ui/selector','tauri-ui/settings']) {
  const native = page.startsWith('tauri');
  const { window: w } = new JSDOM(read(page+'.html'), { url:'https://local.test/', runScripts:'outside-only' });
  const q = s => w.document.querySelector(s);
  const state = { backend:'online', discord:'connected', companionVersion:'1.0.55', extensionVersion:'1.0.55',
    extensionConnected:true, backendStatus:'connected', discordRpcStatus:'connected', activities:[], enabled:true };
  const actions = [];
  w.HTMLDialogElement.prototype.showModal = function(){ this.open = true; };
  w.HTMLDialogElement.prototype.close = function(){ this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.fetch = async () => ({ ok:true, json:async()=>({tag_name:'v1.0.51',body:'<img src=x>'}) });
  w.localStorage.setItem('statusPresets', JSON.stringify([{title:'Test preset',message:'Focus',buttons:[]}]));
  if (native) w.__TAURI__ = { core:{invoke:async action => {
    actions.push(action);
    return action === 'toggle_privacy' ? true : state;
  }}, event:{listen(){}} };
  else w.chrome = {
    commands:{getAll:async()=>[]}, runtime:{getManifest:()=>manifest,getURL:path=>path,sendMessage:async msg=>{
      actions.push(msg.action);
      return {ok:true};
    }},
    storage:{local:{get:async (keys,cb)=>{ if(cb) cb({}); return state; },set:async data=>Object.assign(state,data)},onChanged:{addListener(){}}}
  };
  if (page.endsWith('options')) w.eval(read('extension/options.js'));
  if (native && q('#releaseHub')) {
    assert(q('script[src="updater.js"]'));
    w.eval(read('tauri-ui/updater.js'));
  }
  if (q('#releaseHub')) w.eval(read('extension/release.js'));
  assert(q('script[src="quick.js"]') && q('link[href="quick.css"]'));
  w.eval(read('extension/quick.js'));
  await tick();
  if (q('#releaseHub')) {
    assert.equal(q('#releaseHub span').textContent,'Versions match');
    if (page.endsWith('index') || page.endsWith('popup')) assert(q('.release-panel').open);
    assert(!q('#notes img'));
    q('.release-panel').close();
    w.fetch = async()=>{throw Error()};
    await w.releaseHub.check(true);
    assert.match(q('#latestInfo').textContent,/Could not reach.*1.0.51/);
    w.releaseHub.open('guide');
    assert.equal(q('#guideBody progress').value,3);
    q('.release-panel').close();
  }
  const key = (k,target=w.document.body,opts={}) => {
    for(const type of ['keydown','keyup']) target.dispatchEvent(new w.KeyboardEvent(type,{key:k,bubbles:true,cancelable:true,...opts}));
  };
  const panel=q('dialog.quick-panel');
  if (q('#query')) q('#query').value = 'typing';
  key('Alt',q('input,select'));
  assert(!panel.open);
  key('Alt',w.document.body,{ctrlKey:true});
  assert(!panel.open);
  key('Alt'); assert(panel.open);
  key('t');
  const theme=q('.quick-panel [name=theme]');
  theme.value='forest';
  theme.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(w.document.documentElement.dataset.theme,'forest');
  key('Escape'); assert(!panel.open);
  key('Alt'); key('f'); await tick();
  q('.pick-list button').click(); await tick();
  assert(w.localStorage.getItem('favoritePicks').includes('Test preset'));
  q('.pick-list button:last-child').click(); await tick();
  assert(actions.includes(native?'set_custom_activity':'setManualActivity'));
  assert(w.localStorage.getItem('recentPicks').includes('Test preset'));
  key('Alt'); key('p'); await tick();
  assert(actions.includes(native?'toggle_privacy':'toggleStatus'));
  if (page.endsWith('options')) {
    q('button[data-group=detection]').click();
    q('#siteSearch').value='YouTube';
    q('#siteSearch').dispatchEvent(new w.Event('input'));
    q('#disableShown').click();
    assert.equal(w.document.querySelectorAll('#enabledSitesList input:checked').length,38);
    assert(q('#enabledSitesList input[value=spotify]').checked);
  }
  if (native && q('#releaseHub')) {
    assert(q('#offer').hidden);
    assert(!q('[data-auto-install]').checked);
    w.document.hasFocus = () => true;
    w.fetch = async () => ({ok:true,json:async()=>({tag_name:'v1.0.56',body:'New build'})});
    await w.releaseHub.check(true);
    assert(!q('#offer').hidden);
    assert(!actions.includes('apply_update'));
    w.releaseHub.open('updates');
    q('#later').click();
    assert(!q('.release-panel').open);
    q('[data-auto-install]').click();
    await w.releaseHub.check(true);
    assert(!actions.includes('apply_update'));
    w.localStorage.removeItem('companion.remindAfter');
    await w.releaseHub.check(true);
    await tick();
    assert.equal(actions.includes('apply_update'),page.endsWith('index'));
    w.__TAURI__.core.invoke = async (action,args) => {
      assert.equal(action,'apply_update');
      assert.equal(args.version,'1.0.56');
      throw Error('Signature rejected');
    };
    q('#applyUpdate').click();
    await tick();
    assert.match(q('#updateMessage').textContent,/Signature rejected/);
    assert(!q('#applyUpdate').disabled);
  }
  w.close();
  console.log(page + ' quick actions and setup passed');
}
