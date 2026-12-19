(() => {
  const native = window.__TAURI__?.core;
  const id = key => document.getElementById(key);
  const read = (key, fallback = []) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const panel = document.createElement('dialog');
  panel.className = 'quick-panel';
  panel.setAttribute('aria-label', 'Quick actions');
  panel.innerHTML = '<div class="quick-head"><strong>Quick actions</strong><button data-close aria-label="Close">Esc</button></div>' +
    '<div class="quick-tabs"><button data-page="keys">Keys</button><button data-page="picks">Favorites</button><button data-page="look">Appearance</button></div>' +
    '<section data-content="keys"><p>Tap Alt, then a highlighted key. Shortcuts stay off while typing.</p><div class="keys-list"></div><p class="shortcut-help"></p></section>' +
    '<section data-content="picks" hidden><p>Star a source to keep it first when available. Select a row to share it.</p><div class="pick-list"></div></section>' +
    '<section data-content="look" hidden><label>Theme<select name="theme"><option value="navy">Midnight</option><option value="slate">Graphite</option><option value="forest">Forest</option><option value="contrast">High contrast</option></select></label>' +
    '<label>Accent<select name="accent"><option value="blue">Blue</option><option value="mint">Mint</option><option value="violet">Violet</option><option value="amber">Amber</option></select></label>' +
    '<label>Text size<select name="size"><option value="100">Standard</option><option value="110">Large</option><option value="120">Extra large</option></select></label>' +
    '<label>Spacing<select name="density"><option value="normal">Comfortable</option><option value="compact">Compact</option></select></label>' +
    '<p>Saved on this device for this app.</p><button data-reset>Restore appearance</button></section><output role="status"></output>';
  document.body.append(panel);
  const find = s => panel.querySelector(s);
  const note = find('output');
  const root = document.documentElement;
  function theme() {
    const prefs = read('look', {});
    for (const el of panel.querySelectorAll('select')) {
      el.value = prefs[el.name] || el.options[0].value;
      if (!el.value) el.selectedIndex = 0;
      root.dataset[el.name] = el.value;
    }
  }
  panel.onchange = () => {
    save('look', Object.fromEntries([...panel.querySelectorAll('select')].map(el => [el.name, el.value])));
    theme();
  };
  find('[data-reset]').onclick = () => { save('look', {}); theme(); };
  window.addEventListener('storage', e => { if (e.key === 'look') theme(); });
  theme();
  const bar = document.createElement('div');
  bar.className = 'quick-tools';
  bar.innerHTML = '<button data-alt title="Tap Alt for shortcuts">Alt · Quick actions</button><button data-star>☆ Favorites</button><button data-privacy></button>';
  if (id('releaseHub')) id('releaseHub').after(bar);
  else document.querySelector('.search').append(bar);
  const privacy = bar.querySelector('[data-privacy]');
  let shield = false;
  function reflect(active) {
    shield = !!active;
    privacy.textContent = shield ? 'Shield on' : (native ? 'Shield off' : 'Pause browser');
    privacy.classList.toggle('shield-on', shield);
    privacy.title = native ? 'Hide all Discord Status activity until turned off' : 'Browser sharing only. Use the companion for all sources.';
  }
  function refresh() {
    if (native) return native.invoke('get_status').then(s => reflect(s.privacyShield));
    return chrome.storage.local.get(['enabled','privacyShield','backendStatus']).then(s => {
      reflect(s.backendStatus === 'connected' && s.privacyShield);
      if (!shield) privacy.textContent = s.enabled === false ? 'Resume browser' : 'Pause browser';
    });
  }
  if (native) window.__TAURI__.event.listen('status:update', e => reflect(e.payload.privacyShield));
  else chrome.storage.onChanged.addListener(changes => {
    if (changes.enabled || changes.privacyShield || changes.backendStatus) refresh();
  });
  refresh();
  function button(label, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = async () => {
      b.disabled = true;
      note.textContent = '';
      try { await fn(); } catch (e) { note.textContent = String(e.message || e); }
      finally { b.disabled = false; }
    };
    return b;
  }
  async function toggle() {
    if (native) reflect(await native.invoke('toggle_privacy'));
    else if (shield) throw Error('Turn off the privacy shield in the companion first.');
    else {
      const { enabled } = await chrome.storage.local.get('enabled');
      await chrome.runtime.sendMessage({ action: 'toggleStatus', enabled: enabled === false });
      await refresh();
    }
  }
  privacy.onclick = () => toggle().catch(e => { open('keys'); note.textContent = String(e.message || e); });
  const keys = new Map();
  function add(key, label, action) {
    if (!action) return;
    const b = button(label, action);
    const tag = document.createElement('kbd');
    tag.textContent = key;
    b.prepend(tag);
    keys.set(key.toLowerCase(), b);
    find('.keys-list').append(b);
  }
  function click(selector) {
    const target = document.querySelector(selector);
    return target ? () => { panel.close(); target.click(); } : null;
  }
  add('P', native ? 'Toggle privacy shield' : 'Pause / resume browser', async () => {
    await toggle(); panel.close();
  });
  add('C', 'Clear status once', async () => {
    if (native) await native.invoke('clear_now');
    else await chrome.runtime.sendMessage({ action: 'clearActivity' });
    note.textContent = 'Clear requested. Automatic detection can publish again.';
  });
  add('F', 'Favorites & presets', () => open('picks'));
  add('T', 'Appearance', () => open('look'));
  add('S', 'Settings', click('#settings, #settingsBtn') || (id('query') ? () => { panel.close(); return native.invoke('show_settings'); } : null));
  add('A', 'Automatic detection', click('#autoMode, [data-mode=auto]'));
  add('M', 'Custom status', click('[data-mode=manual], [data-filter=custom]'));
  add('D', 'Select activity', click('#selector'));
  add('R', 'Reconnect Discord', click('#reconnect, #reconnectBtn, #testBtn'));
  add('V', 'Save settings', click('#saveSettings, #saveBtn'));
  if (id('releaseHub')) for (const [key, title, page] of [['G','Setup guide','guide'],['U','Updates','updates'],['N','What’s new','news']]) {
    add(key, title, () => { panel.close(); window.releaseHub.open(page); });
  }
  const help = find('.shortcut-help');
  if (native) {
    native.invoke('get_settings').then(s => {
      help.textContent = ('Selector · ' + s.selectorShortcut + '\nSettings · ' + s.settingsShortcut +
        '\nPrivacy shield · CommandOrControl+Alt+Shift+P').replaceAll('CommandOrControl', /Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl');
    });
  } else {
    chrome.commands.getAll().then(commands => {
      help.textContent = commands.map(c => (c.description || 'Open extension') + ' · ' + (c.shortcut || 'Unassigned')).join('\n');
      help.append(button('Change Chrome shortcuts ↗', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })));
    });
  }
  function remember(key) {
    save('recentPicks', [key, ...read('recentPicks').filter(k => k !== key)].slice(0, 8));
  }
  async function picks() {
    const list = find('.pick-list');
    list.textContent = 'Checking available sources…';
    const sources = native ? (await native.invoke('get_status')).activities :
      (await chrome.storage.local.get('detectedActivities')).detectedActivities;
    const recent = read('recentPicks');
    const stars = read('favoritePicks');
    const rows = [];
    for (const item of read('statusPresets')) {
      rows.push({ key: 'preset:' + item.title, title: item.title, kind: 'Preset', use: async () => {
        const request = { ...item, expiresAt: item.minutes ? Date.now() + Number(item.minutes) * 60000 : null };
        if (native) await native.invoke('set_custom_activity', { request });
        else {
          const result = await chrome.runtime.sendMessage({ action: 'setManualActivity', ...request });
          if (!result?.ok) throw Error(result?.reason || 'Check sharing and the Discord connection.');
        }
      } });
    }
    for (const item of sources || []) {
      if (!item.platform || (!native && item.tabId == null)) continue;
      rows.push({ key: 'source:' + item.platform, title: item.platform,
        kind: item.details || (native ? 'Live source' : 'Tab ' + item.tabId), use: async () => {
          if (native) await native.invoke('select_activity_id', { activityId: item.id });
          else if (!(await chrome.runtime.sendMessage({ action: 'selectActivityTab', tabId: item.tabId }))?.ok)
            throw Error('This tab is unavailable. Check sharing and privacy rules.');
        } });
    }
    const rank = r => (stars.includes(r.key) ? -100 : 0) + (recent.includes(r.key) ? recent.indexOf(r.key) : 10);
    list.textContent = rows.length ? '' : 'Open a supported source or save a custom preset to see it here.';
    for (const row of rows.sort((a,b) => rank(a) - rank(b))) {
      const line = document.createElement('div');
      const star = button(stars.includes(row.key) ? '★' : '☆', () => {
        save('favoritePicks', stars.includes(row.key) ? stars.filter(k => k !== row.key) : [...stars, row.key]);
        return picks();
      });
      star.setAttribute('aria-label', 'Favorite ' + row.title);
      star.setAttribute('aria-pressed', String(stars.includes(row.key)));
      line.append(star, button(row.title + ' · ' + (recent.includes(row.key) ? 'Recent · ' : '') + row.kind, async () => {
        if (shield) throw Error('Turn off the privacy shield first.');
        await row.use(); remember(row.key); panel.close();
      }));
      list.append(line);
    }
  }
  function open(page) {
    note.textContent = '';
    for (const section of panel.querySelectorAll('[data-content]')) section.hidden = section.dataset.content !== page;
    for (const b of panel.querySelectorAll('[data-page]')) b.setAttribute('aria-pressed', String(b.dataset.page === page));
    if (!panel.open) panel.showModal();
    if (page === 'picks') picks().catch(e => { note.textContent = String(e); });
    panel.scrollTop = 0;
  }
  for (const b of panel.querySelectorAll('[data-page]')) b.onclick = () => open(b.dataset.page);
  find('[data-close]').onclick = () => panel.close();
  bar.querySelector('[data-star]').onclick = () => open('picks');
  bar.querySelector('[data-alt]').onclick = () => open('keys');
  let alt = false;
  window.addEventListener('blur', () => { alt = false; });
  window.addEventListener('keydown', e => {
    const typing = e.target.closest?.('input,textarea,select,[contenteditable=true]');
    if (e.key === 'Alt' && !document.querySelector('.shortcut-record.capturing') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && (!typing || (e.target.id === "query" && !e.target.value)) &&
        !document.querySelector('dialog[open]:not(.quick-panel)')) {
      alt = true; e.preventDefault(); return;
    }
    alt = false;
    if (!panel.open) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); panel.close(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || e.repeat || find('[data-content=keys]').hidden) return;
    const target = keys.get(e.key.toLowerCase());
    if (target) { e.preventDefault(); target.click(); }
  }, true);
  window.addEventListener('keyup', e => {
    if (e.key !== 'Alt' || !alt) return;
    alt = false;
    e.preventDefault();
    if (panel.open) panel.close(); else open('keys');
  }, true);
})();
