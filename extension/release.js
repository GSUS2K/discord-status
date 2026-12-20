(() => {
  const valid = v => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
  function compare(a, b) {
    if (!valid(a) || !valid(b)) return null;
    const right = b.split('.');
    return a.split('.').reduce((d, n, i) => d || Number(n) - Number(right[i]), 0);
  }

  function advice({ app, ext, expected }, latest) {
    const delta = compare(ext, expected || app);
    if (delta > 0) return 'Update companion';
    if (delta < 0) return 'Update extension';
    if (compare(latest, app) > 0 && compare(latest, ext) > 0) return 'Updates available';
    if (compare(latest, app) > 0) return 'Companion update';
    if (compare(latest, ext) > 0) return 'Extension update';
    if (delta === 0) return 'Versions match';
    return app ? 'Check extension' : 'Check companion';
  }

  const hub = document.getElementById('releaseHub');
  if (!hub) return;
  const native = window.__TAURI__?.core;
  const installed = native ? null : chrome.runtime.getManifest().version;
  const cacheKey = 'statusReleaseV1';
  let release = {}, status = {}, checking = false, failed = false;
  try { release = JSON.parse(localStorage.getItem(cacheKey)) || {}; } catch {}
  const dialog = document.createElement('dialog');
  dialog.className = 'release-panel';
  dialog.setAttribute('aria-label', 'Setup and updates');
  hub.innerHTML = '<button data-page="updates"><i></i><span></span></button><button data-page="guide">Guide</button><button data-page="news">What’s new</button>';
  dialog.innerHTML = '<header><strong>Discord Status</strong><button aria-label="Close" data-close>×</button></header>' +
    '<nav aria-label="Help topics"><button data-page="guide">Setup guide</button><button data-page="updates">Updates</button><button data-page="news">What’s new</button></nav>' +
    '<article id="guideBody"><h2>Get connected</h2><progress max="4" value="0" aria-label="Setup progress"></progress><p id="diagnosis" role="status"></p><button data-retry>Check again</button> <button data-next>Choose activity</button>' +
    '<section><b>01</b><div><strong>Open the desktop apps</strong><p>Start Discord on this computer and sign in. Launch Discord Status Companion and keep it running in the tray.</p><small id="linkState"></small></div></section>' +
    '<section><b>02</b><div><strong>Connect Chrome</strong><p>Install and enable Discord Status. Pin it, refresh an open tab and play media. Desktop activity works without Chrome.</p><small id="browserState"></small></div></section>' +
    '<section><b>03</b><div><strong>Choose what to share</strong><p>Use automatic detection, pin an activity or create a custom status. Review the preview. Hide sensitive titles with Name only or block a source in Settings.</p></div></section>' +
    '<details><summary>Nothing showing on Discord?</summary><p>Allow activity sharing in Discord’s Activity Privacy settings. Check that the companion is running and both ports match. Refresh the tab after installing or updating the extension. Reconnect Discord from the companion if needed.</p></details>' +
    '<details><summary>How do I replace a photo?</summary><p>Choose Upload image, select a file and preview it locally. Confirm the public upload, then save your status or rule. Reuse or delete pictures under Manage uploaded images on the original device and app.</p></details></article>' +
    '<article id="newsBody"><small>VERSION 1.0.56</small><h2>Choose what stays on Discord</h2><section><b>01</b><div><strong>Pin a source</strong><p>Pin a tab or desktop app to keep it selected. Choose Return to Auto to let the companion pick again. Editing a custom draft leaves your current activity alone until you set it.</p></div></section>' +
    '<section><b>▧</b><div><strong>More consistent artwork</strong><p>When a cover is unavailable, supported sites can show their service icon. You can also set your own image.</p></div></section>' +
    '<section><b>◷</b><div><strong>Reconnect faster</strong><p>Find Reconnect at the top of the popup. Tap Alt for keyboard hints.</p></div></section>' +
    '<section><b>✦</b><div><strong>Control every source</strong><p>Choose icons and privacy rules per source. Back up your settings and presets as JSON.</p></div></section>' +
    '<section><b>↗</b><div><strong>Windows startup</strong><p>Find Discord Status Companion under Startup apps. Launch at login starts disabled on new installations.</p></div></section></article>' +
    '<article id="updatesBody"><h2></h2><div class="versions"><div>Companion<strong></strong></div><div>Extension<strong></strong></div></div>' +
    '<p id="pairHint"></p><p id="latestInfo" role="status"></p><button data-check>Check now</button>' +
    '<p>The companion checks GitHub every six hours while running. Chrome Web Store updates can arrive later.</p>' +
    '<details id="notes"><summary>Latest release notes</summary><p></p></details></article>' +
    '<footer><button data-open="app">Companion releases ↗</button><button data-open="ext">Chrome Store ↗</button></footer>';
  document.body.append(dialog);
  const get = s => dialog.querySelector(s);
  const updateUI = native && window.createCompanionUpdater({dialog, get, native, compare, open, check});
  function render() {
    const { app, ext, expected, online, discord, browser } = status;
    const own = native ? app : installed;
    const message = advice(status, release.version);
    const mismatch = compare(ext, expected || app);
    hub.querySelector('span').textContent = message;
    hub.dataset.warn = String(message !== 'Versions match');
    hub.querySelector('[data-page=news]').classList.toggle('fresh', !!own && localStorage.getItem('newsSeen') !== own);
    get('#updatesBody h2').textContent = message;
    get('.versions div:first-child strong').textContent = app || (online ? 'Unknown' : 'Offline');
    get('.versions div:last-child strong').textContent = ext || (browser ? 'Unknown' : 'Waiting');
    get('#pairHint').textContent = mismatch ? 'The companion expects extension ' + (expected || app) + '. Update the older component, then refresh your tabs.' :
      mismatch === null ? 'Open both apps to compare versions. Older builds may not report a version.' : 'The extension matches the version expected by the companion.';
    const steps = [online, discord, browser, status.active && !status.hidden];
    get('progress').value = steps.filter(Boolean).length;
    get('#diagnosis').textContent = status.hidden ? 'Sharing is paused. Check the companion shield and the browser sharing toggle.' :
      !online ? 'Start the companion and verify the address in Settings. The default port is 17654.' :
      !discord ? 'Open Discord desktop, sign in, then reconnect.' :
      !browser ? 'Enable the Chrome extension and open its popup. Desktop sources can be used now.' :
      mismatch ? 'Update the older component under Updates.' :
      !status.active ? 'Connected. Play media on an enabled site or choose a status. Check privacy rules if no source appears.' :
      'All steps complete. A status has been sent to the companion.';
    get('[data-retry]').textContent = native && (!online || !discord) ? 'Repair connection' : 'Check again';
    get('#linkState').textContent = (online ? 'Companion online' : 'Waiting for companion') + ' · Discord ' + (discord ? 'connected' : 'disconnected');
    get('#browserState').textContent = browser ? 'Extension connected' : 'Waiting for browser connection';
    get('[data-check]').disabled = checking;
    get('#latestInfo').textContent = (checking ? 'Checking GitHub… ' : failed ? 'Could not reach GitHub. Try again later. ' : '') +
      (release.version ? 'Latest published version ' + release.version + ' · Checked ' + new Date(release.time).toLocaleString() : '');
    get('#notes').hidden = !release.notes;
    get('#notes p').textContent = release.notes || '';
    if (updateUI) updateUI(app, release, !failed && !checking && Date.now() - release.time < 21600000);
    const line = document.getElementById('updateStatus');
    if (line) line.textContent = message + ' · ' + get('#latestInfo').textContent;
  }

  let lastAttempt = 0;
  window.addEventListener('storage', event => {
    if (event.key === cacheKey && event.newValue) {
      try { release = JSON.parse(event.newValue); failed = false; } catch { return; }
    }
    if (event.key === cacheKey || event.key === 'newsSeen') render();
  });
  async function check(force = false) {
    if (checking || (!force && (Date.now() - release.time < 21600000 || Date.now() - lastAttempt < 900000))) return;
    lastAttempt = Date.now();
    checking = true;
    render();
    try {
      const response = await fetch('https://api.github.com/repos/GSUS2K/discord-status/releases/latest',
        { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw Error();
      const result = await response.json();
      const version = result.tag_name.replace(/^v/, '');
      if (!valid(version) || result.draft || result.prerelease) throw Error();
      release = { version, time: Date.now(), notes: String(result.body || '').slice(0, 3500) };
      localStorage.setItem(cacheKey, JSON.stringify(release));
      failed = false;
    } catch { failed = true; }
    finally { checking = false; render(); }
  }

  function open(page) {
    for (const el of dialog.querySelectorAll('article')) el.hidden = el.id !== page + 'Body';
    for (const el of dialog.querySelectorAll('[data-page]')) el.setAttribute('aria-pressed', String(el.dataset.page === page));
    if (page === 'news') localStorage.setItem('newsSeen', native ? status.app : installed);
    render();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  for (const el of [...hub.children, ...dialog.querySelectorAll('[data-page]')]) el.onclick = () => open(el.dataset.page);
  get('[data-retry]').onclick = async () => {
    const b = get('[data-retry]');
    b.disabled = true;
    try {
      if (native) sync(await native.invoke(status.online && status.discord ? 'get_status' : 'fix_connection'));
      else {
        await chrome.runtime.sendMessage({ action: 'refreshBackendHealth' });
        await new Promise(resolve => setTimeout(resolve, 900));
        sync(await chrome.storage.local.get(['backendStatus','companionVersion','companionExpectedExtensionVersion','discordRpcStatus','currentActivity','enabled','privacyShield']));
      }
    } catch (error) { get('#diagnosis').textContent = String(error); }
    finally { b.disabled = false; }
  };
  get('[data-next]').onclick = async () => {
    dialog.close();
    if (native) await native.invoke('show_selector');
    else if (document.getElementById('activitySearchInput')) document.getElementById('activitySearchInput').focus();
    else await chrome.tabs.create({url: chrome.runtime.getURL('popup.html')});
  };
  get('[data-close]').onclick = () => dialog.close();
  get('[data-check]').onclick = () => check(true);
  for (const el of dialog.querySelectorAll('[data-open]')) el.onclick = async () => {
    const app = el.dataset.open === 'app';
    try {
      if (native) await native.invoke(app ? 'install_update' : 'open_extension_store');
      else await chrome.tabs.create({ url: app ? 'https://github.com/GSUS2K/discord-status/releases/latest' :
        'https://chromewebstore.google.com/detail/discord-status/ekobpekegflobmheipgceigkldggkakd' });
    } catch { el.textContent = 'Could not open link'; }
  };
  function sync(s) {
    const online = native ? s.backend === 'online' : s.backendStatus === 'connected';
    const browser = native ? s.extensionConnected : online;
    status = { online, browser, hidden: native ? s.privacyShield : (online && s.privacyShield) || s.enabled === false,
      active: native ? !!s.currentActivityId : !!s.currentActivity, app: native || online ? s.companionVersion : null,
      ext: native ? (browser ? s.extensionVersion : null) : installed,
      expected: native ? s.expectedExtensionVersion : online ? s.companionExpectedExtensionVersion : null,
      discord: (native ? s.discord : s.discordRpcStatus) === 'connected' };
    render();
  }
  window.releaseHub = { sync, open, check };
  if (native) native.invoke('get_status').then(sync).catch(() => sync({}));
  else {
    const keys = ['enabled', 'currentActivity', 'privacyShield', 'backendStatus', 'discordRpcStatus', 'companionVersion', 'companionExpectedExtensionVersion'];
    const refresh = () => chrome.storage.local.get(keys).then(sync);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && keys.some(k => k in changes)) refresh();
    });
    refresh();
    chrome.runtime.sendMessage({ action: 'refreshBackendHealth' }).catch(() => {});
  }
  if (native && document.getElementById('onboarding') && localStorage.getItem('onboardingComplete') !== 'true') {
    open('guide');
    dialog.addEventListener('close', () => localStorage.setItem('onboardingComplete', 'true'), { once: true });
  } else if (!native && document.getElementById('quickStart') && !location.search) {
    chrome.storage.local.get('quickStartSeen').then(result => {
      if (result.quickStartSeen) return;
      open('guide');
      dialog.addEventListener('close', () => chrome.storage.local.set({ quickStartSeen: true }), { once: true });
    });
  }
  window.addEventListener('focus', () => { check(); render(); });
  check();
})();
