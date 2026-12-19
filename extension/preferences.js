(() => {
  const desktop = Boolean(window.__TAURI__);
  const byId = id => document.getElementById(id);
  const name = byId('ruleName');
  const privacy = byId('rulePrivacy');
  const icon = byId('ruleIcon');
  const profile = byId('ruleProfile');
  const ruleOutput = byId('rulesPanel').querySelector('output');
  const backupOutput = byId('transfer').querySelector('output');
  const key = desktop ? 'appRules' : 'siteRules';
  const type = desktop ? 'companion' : 'extension';
  const defaults = desktop ? {} : { ...DEFAULTS, logosOnly: false, siteRules: [], autoPickMode: 'smart' };
  delete defaults.playingOnlyCapableSites;
  if (!desktop) defaults.enabledSites = DEFAULTS.enabledSites.split(',');
  const read = async () => desktop ? activityStatus.getSettings() : chrome.storage.local.get(defaults);
  let rules = [];
  function validRule(r) {
    if (!r || typeof r.name !== 'string' || !r.name.trim() || r.name.length > 128 ||
        !['normal','name','block'].includes(r.privacy) || typeof r.icon !== 'string') return false;
    if (!desktop && !SUPPORTED_SITES.some(([id]) => id === r.name)) return false;
    if (r.profile != null && (typeof r.profile !== 'string' || r.profile.length > 100)) return false;
    if (!r.icon) return true;
    try {
      const url = new URL(r.icon);
      return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 300 && !/\.svg$/i.test(url.pathname);
    } catch { return false; }
  }
  const same = r => r.name.toLowerCase() === name.value.trim().toLowerCase();
  function showRule() {
    const rule = rules.find(same);
    privacy.value = rule?.privacy || 'normal';
    icon.value = rule?.icon || '';
    profile.value = rule?.profile || '';
    byId('removeRule').disabled = !rule;
    byId('uploadArtwork').textContent = 'Upload icon';
  }
  function render() {
    const list = byId('ruleList');
    list.replaceChildren();
    for (const r of rules) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = r.name + ' · ' + ({ normal:'Details', name:'Name only', block:'Blocked' })[r.privacy];
      if (r.profile && r.privacy === 'normal') chip.textContent += ' · ' + r.profile;
      chip.onclick = () => { name.value = r.name; showRule(); };
      list.append(chip);
    }
    showRule();
  }
  async function populateApps() {
    if (!desktop) return;
    const status = await activityStatus.getStatus();
    const apps = new Set([...rules.map(r => r.name), ...(status.systemApps || []).map(a => a.appName), ...(currentSettings?.systemActivityAllowedApps || [])]);
    byId('appNames').replaceChildren(...[...apps].map(label => new Option(label, label)));
  }
  if (!desktop) for (const [id,label] of SUPPORTED_SITES) name.add(new Option(label,id));
  name.addEventListener('input', showRule);
  name.addEventListener('focus', populateApps);
  async function update(remove) {
    try {
      const rule = { name: name.value.trim(), privacy: privacy.value, icon: icon.value.trim(), profile: profile.value.trim() };
      if (!rule.name || (!remove && !validRule(rule))) throw Error('Choose a source and check the HTTPS icon link.');
      const settings = await read();
      const next = (settings[key] || []).filter(r => !same(r));
      if (!remove) next.push(rule);
      if (desktop) currentSettings = await activityStatus.setSettings({ ...settings, appRules: next }, false);
      else await chrome.storage.local.set({ siteRules: next });
      rules = next;
      render();
      ruleOutput.textContent = remove ? 'Rule removed.' : 'Rule saved.';
    } catch (e) { ruleOutput.textContent = String(e); }
  }
  byId('saveRule').onclick = () => update(false);
  byId('removeRule').onclick = () => update(true);
  read().then(settings => { rules = settings[key] || []; render(); }).catch(e => { ruleOutput.textContent = String(e); });

  const file = byId('backupFile');
  const area = byId('backupText');
  const restore = byId('restorePrefs');
  byId('exportPrefs').onclick = async () => {
    try {
      const settings = await read();
      delete settings.launchAtLogin;
      const presets = JSON.parse(localStorage.getItem('statusPresets') || '[]');
      const json = JSON.stringify({ type, version: 1, settings, presets }, null, 2);
      area.value = json;
      area.hidden = false;
      restore.hidden = true;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      link.download = 'discord-status-' + type + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      backupOutput.textContent = 'Backup ready. If downloads are unavailable, copy the JSON above.';
    } catch (e) { backupOutput.textContent = String(e); }
  };
  byId('importPrefs').onclick = () => {
    area.hidden = restore.hidden = false;
    area.value = '';
    area.placeholder = 'Select a file or paste a settings backup here';
    file.click();
  };
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = '';
    if (selected.size > 1000000) { backupOutput.textContent = 'Backup exceeds 1 MB.'; return; }
    area.value = await selected.text();
    backupOutput.textContent = 'Review the backup, including privacy rules, before replacing your settings.';
  };
  restore.onclick = async () => {
    try {
      const data = JSON.parse(area.value);
      const s = data.settings;
      if (data.type !== type || data.version !== 1 || !s || !Array.isArray(s[key]) || !s[key].every(validRule) ||
          !Array.isArray(data.presets) || !data.presets.every(p => p && typeof p.title === 'string' && Array.isArray(p.buttons))) {
        throw Error('Choose a valid ' + type + ' backup.');
      }
      if (desktop) {
        if (!Array.isArray(s.systemActivityAllowedApps) || ![0,1,5,10,15,30,60].includes(s.idleMinutes)) throw Error('Invalid desktop settings.');
        await activityStatus.setSettings({ ...s, launchAtLogin: (await read()).launchAtLogin }, false);
      } else {
        const clean = Object.fromEntries(Object.keys(defaults).map(k => [k, s[k] ?? defaults[k]]));
        if (validateServerUrl(clean.serverUrl) || !['normal','platform','private'].includes(clean.privacyMode) ||
            !Array.isArray(clean.blockedDomains) || !Array.isArray(clean.requirePlayingSites) ||
            ![clean.blockedDomains, clean.requirePlayingSites, clean.enabledSites].every(list => Array.isArray(list) && list.every(x => typeof x === 'string')) ||
            typeof clean.incognitoNever !== 'boolean') throw Error('Invalid site or privacy settings.');
        await chrome.storage.local.set(clean);
      }
      localStorage.setItem('statusPresets', JSON.stringify(data.presets));
      if (!desktop) await chrome.storage.local.set({ presetQueue: data.presets });
      location.reload();
    } catch (e) { backupOutput.textContent = 'Could not restore. ' + String(e); }
  };
})();
