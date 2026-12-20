// Optional sites use exact origins. Page URLs stay out of the activity payload.
const extraRules = new Map();
const temporarySites = new Map();
const extraScans = new Map();
const extraReady = Promise.all([
  chrome.storage.local.get('extraSites'), chrome.storage.session.get('extraTabs')
]).then(([saved, session]) => {
  for (const [origin, rule] of Object.entries(saved.extraSites || {})) extraRules.set(origin, rule);
  for (const [id, grant] of Object.entries(session.extraTabs || {})) temporarySites.set(Number(id), grant);
});

function extraOrigin(value) {
  try {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || u.port || u.username || u.password ||
        !u.hostname.includes('.') || /(^|\.)\d+$|(\.local|\.internal|\.localhost|\.lan|\.home|\.onion)$/.test(u.hostname) ||
        siteForUrl(value) || isBlockedDomain(value)) return '';
    if (/bank|paypal|stripe|wallet|paytm|venmo|health|medical|patient|password|bitwarden|1password|lastpass|protonmail|webmail|\.gov(\.|$)|(^|\.)(mail|accounts?|auth|login|secure|payments?|checkout|vault|admin|chromewebstore)\./i.test(u.hostname)) return '';
    if (/(^|[/?#&=._-])(login|log-in|signin|sign-in|signup|auth|oauth2?|sso|password|reset|checkout|payment|billing|banking|account|wallet|inbox|admin|token|access_token)([/?#&=._-]|$)/i.test(decodeURIComponent(u.href.slice(u.origin.length)))) return '';
    return u.origin;
  } catch { return ''; }
}

function extraRule(tab) {
  if (!tab || tab.incognito || closedTabs.has(tab.id)) return;
  const origin = extraOrigin(tab.url);
  if (!origin) return;
  const rule = extraRules.get(origin);
  if (rule?.mode === 'never') return;
  const once = temporarySites.get(tab.id);
  if (once?.origin === origin) return once.rule;
  if (rule?.mode === 'always') return rule;
}

function permitExtra(item) {
  return Boolean(item?.extraOrigin && extraRule({id:item.tabId, url:item.extraOrigin}));
}

function forgetExtraTab(id) {
  extraScans.delete(id);
  if (temporarySites.delete(id)) chrome.storage.session.set({extraTabs:Object.fromEntries(temporarySites)});
}

// Runs only in the top document, in Chrome's isolated world.
function readExtraPage(expected, observe) {
  if (location.href !== expected || document.querySelector('input[type="password"],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]')) return null;
  if (observe && !globalThis.__discordExtraObserver && globalThis.chrome?.runtime?.id) {
    globalThis.__discordExtraObserver = true;
    let timer;
    const notify = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (chrome.runtime?.id) chrome.runtime.sendMessage({action:'extraPlayback'}).catch(()=>{});
      },150);
    };
    for (const event of ['pause','playing','seeked','ended','loadedmetadata']) document.addEventListener(event,notify,true);
  }
  const meta = selector => document.querySelector(selector)?.content || '';
  const players = [...document.querySelectorAll('video,audio')].filter(p => !p.ended && p.readyState > 0);
  const area = p => p.clientWidth * p.clientHeight;
  const player = players.sort((a,b) => Number(a.paused)-Number(b.paused) || area(b)-area(a))[0];
  const session = player && navigator.mediaSession?.metadata;
  const icon = document.querySelector('link[rel~="icon"]')?.href || location.origin + '/favicon.ico';
  const art = [session?.artwork?.at(-1)?.src, player?.poster, meta('meta[property="og:image"]'),
    meta('meta[name="twitter:image"]'),icon].map(value => {
    if (!value) return '';
    try {
      const url = new URL(value,location.href);
      if (url.search || url.username || url.password || url.protocol !== 'https:') return '';
      url.hash = '';
      return url.href;
    } catch { return ''; }
  });
  return {name:meta('meta[property="og:site_name"]').slice(0,64), title:(session?.title || document.title || '').slice(0,128),
    art, playing:player ? !player.paused : null, audio:player?.tagName === 'AUDIO',
    time:player?.currentTime, duration:player?.duration};
}

function extraActivity(tab, rule, data) {
  const origin = extraOrigin(tab.url);
  const clean = (s,n) => String(s || '').replace(/\s+/g,' ').trim().slice(0,n);
  const platform = clean(rule.name,64) || clean(data.name,64) || new URL(origin).hostname.replace(/^www\./,'').slice(0,64);
  const hidden = settings.privacyMode === 'platform' || rule.format === 'site';
  const action = data.playing == null ? 'Browsing' : !data.playing ? 'Paused' : data.audio ? 'Listening' : 'Watching';
  const title = hidden ? platform : clean(data.title,128) || platform;
  const details = hidden ? platform : clean(rule.pattern,128)
    .replace(/\{(site|title|action)\}/g, (_,k) => ({site:platform,title,action})[k]).slice(0,128) || title;
  const safeArt = url => {
    if (!validArtwork(url)) return false;
    const u = new URL(url);
    return !u.search && !u.hash && !!extraOriginForImage(u);
  };
  const images = hidden || settings.logosOnly ? data.art.slice(-1) : data.art;
  const thumbnailUrl = safeArt(rule.icon) ? rule.icon : images.find(safeArt) || '';
  const item = {extraOrigin:origin,id:'tab:'+tab.id,tabId:tab.id,tabTitle:details,details,platform,
    state:hidden ? 'Browsing' : action,largeImageKey:'browsing',largeImageText:platform,thumbnailUrl,
    lastSeen:Date.now(),isActiveTab:tab.id === activeTabId};
  if (!hidden && data.playing != null) {
    item.isPlaying = data.playing;
    if (Number.isFinite(data.duration) && data.duration > 0 && Number.isFinite(data.time)) {
      item.mediaCurrentTime = data.time;
      item.mediaDuration = data.duration;
    }
  }
  return item;
}

function extraOriginForImage(url) {
  return url.hostname.includes('.') && !url.port && !/(^|\.)\d+$|\.(local|localhost|lan|internal|home|onion)$/.test(url.hostname)
    && !isBlockedDomain(url.href);
}

function removeExtra(id) {
  extraScans.delete(id);
  if (!activityRegistry[id]?.extraOrigin && !(currentActivity?.extraOrigin && currentActivity.tabId === id) && selectedTabId !== id) return;
  delete activityRegistry[id];
  if (selectedTabId === id) selectedTabId = null;
  if (currentActivity?.tabId === id) currentActivity = null;
  invalidateReport();
  persistActivityRegistry();
  if (mode === 'auto' && isEnabled) applyBestActivity();
  else refreshInventory();
}

async function scanExtra(tab, previewRule) {
  const rule = previewRule || extraRule(tab);
  if (!extraSettingsReady || !rule || !isEnabled || settings.privacyMode === 'private' || tab.incognito || !extraOrigin(tab.url)) return;
  const token = {};
  if (!previewRule) extraScans.set(tab.id,token);
  try {
    const [{result}] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:readExtraPage,args:[tab.url,!previewRule]});
    const current = await chrome.tabs.get(tab.id);
    if (current.url !== tab.url || current.incognito || !isEnabled || settings.privacyMode === 'private' ||
        !extraOrigin(current.url) || closedTabs.has(tab.id)) return;
    if (!previewRule && (extraScans.get(tab.id) !== token || rule !== extraRule(current))) return;
    if (!result) throw Error('This page contains sensitive fields or has changed.');
    const item = extraActivity(tab,rule,result);
    if (previewRule) return item;
    activityRegistry[tab.id] = item;
    persistActivityRegistry();
    if (mode === 'auto') applyBestActivity();
    else refreshInventory();
    return item;
  } catch (error) {
    if (previewRule) throw error;
    if (extraScans.get(tab.id) === token) removeExtra(tab.id);
  }
}

async function extraCommand(request) {
  await extraReady;
  const {command, tabId, origin} = request;
  if (command === 'list') return {rules:Object.fromEntries(extraRules)};
  if (command === 'forget' || command === 'never') {
    if (!origin || (command === 'never' ? extraOrigin(origin) !== origin : !extraRules.has(origin) &&
        ![...temporarySites.values()].some(grant => grant.origin === origin))) throw Error('Invalid website');
    if (command === 'forget') extraRules.delete(origin);
    else extraRules.set(origin,{mode:'never'});
    for (const [id, grant] of temporarySites) if (grant.origin === origin) forgetExtraTab(id);
    for (const item of Object.values(activityRegistry)) if (item.extraOrigin === origin) removeExtra(item.tabId);
    await chrome.storage.local.set({extraSites:Object.fromEntries(extraRules)});
    if (origin && !siteForUrl(origin)) await chrome.permissions.remove({origins:[origin+'/*']}).catch(()=>{});
    return {ok:true};
  }
  const tab = await chrome.tabs.get(tabId);
  const actual = extraOrigin(tab.url);
  if (!actual || tab.incognito) {
    if (command === 'info') return {hidden:true};
    throw Error('This page cannot be shared.');
  }
  if (command === 'info') return {origin:actual,rule:extraRule(tab) || extraRules.get(actual) || {mode:'ask'}};
  if (origin !== actual || !tab.active || extraRules.get(origin)?.mode === 'never') throw Error('Reopen the popup on an eligible tab.');
  if (!isEnabled || settings.privacyMode === 'private') throw Error('Enable sharing and leave private mode first.');
  const rule = {...request.rule, mode:command};
  if (rule.icon && (!validArtwork(rule.icon) || !extraOriginForImage(new URL(rule.icon)) || /[?#]/.test(rule.icon))) throw Error('Choose a public HTTPS image without a query or fragment.');
  const preview = await scanExtra(tab,rule);
  if (!preview) throw Error('Page changed. Try again.');
  if (command === 'preview') return {preview};
  if (!['once','always'].includes(command)) throw Error('Unknown sharing choice');
  if (command === 'always') {
    if (!await chrome.permissions.contains({origins:[origin+'/*']})) throw Error('Site permission is required.');
    extraRules.set(origin,rule);
    for (const [id, grant] of temporarySites) if (grant.origin === origin) forgetExtraTab(id);
    await chrome.storage.local.set({extraSites:Object.fromEntries(extraRules)});
  } else {
    temporarySites.set(tab.id,{origin,rule});
    await chrome.storage.session.set({extraTabs:Object.fromEntries(temporarySites)});
  }
  if (!await scanExtra(tab)) throw Error('Could not detect this page. Reopen the popup.');
  if (command === 'always') refreshOpenTabs();
  return {ok:true};
}

chrome.permissions.onRemoved.addListener(async ({origins=[]}) => {
  await extraReady;
  for (const [origin,rule] of extraRules) {
    if (rule.mode === 'always' && origins.length && !await chrome.permissions.contains({origins:[origin+'/*']})) {
      await extraCommand({command:'forget',origin});
    }
  }
});
