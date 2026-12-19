(() => {
  const extension = !!document.getElementById('manualTitleInput');
  const ids = extension ? ['manualTitleInput','manualMessageInput','manualSubmessageInput','manualImage','manualIcon']
    : ['customTitle','customMessage','customSubmessage','customImage','customIcon'];
  const fields = ids.map(id => document.getElementById(id));
  const host = document.createElement('div');
  host.className = 'studio';
  host.innerHTML = `
    <div class="studio-line">
      <select aria-label="Saved presets"></select>
      <button type="button" data-save>Save preset</button>
      <button type="button" data-forget>Remove</button>
    </div>
    <div class="preset-actions" aria-label="Publish a preset"></div>
    <div class="presence-preview">
      <div class="cover"><img alt=""><img alt="" hidden></div>
      <div><strong></strong><span></span><span></span><div class="link-preview"></div></div>
    </div>
    <details><summary>Buttons and timing</summary>
      <div class="link-fields">
        <input maxlength="32" placeholder="Button 1 label" aria-label="First button label"><input type="url" maxlength="512" placeholder="https://…" aria-label="First button URL">
        <input maxlength="32" placeholder="Button 2 label" aria-label="Second button label"><input type="url" maxlength="512" placeholder="https://…" aria-label="Second button URL">
      </div>
      <div class="studio-line">
        <label>Start (local time)<input type="datetime-local"></label>
        <label>Duration in minutes<input type="number" min="1" max="43200" placeholder="Until changed"></label>
      </div>
      <button type="button" data-plan>Schedule status</button>
    </details>
    <div class="studio-line" data-scheduled hidden><span></span><button type="button">Cancel schedule</button></div>
    <output role="status"></output>`;
  document.getElementById('uploadArtwork').before(host);
  const find = query => host.querySelector(query);
  const select = find('select');
  const links = [...host.querySelectorAll('.link-fields input')];
  const start = find('[type=datetime-local]');
  const duration = find('[type=number]');
  const output = find('output');
  const scheduled = find('[data-scheduled]');
  const presetsKey = 'statusPresets';
  const text = message => { output.textContent = String(message); };
  function presets() {
    try { return JSON.parse(localStorage.getItem(presetsKey) || '[]'); } catch { return []; }
  }
  function refreshPresets(selected = '') {
    if (extension && typeof chrome !== 'undefined') chrome.storage.local.set({ presetQueue: presets() });
    select.replaceChildren(new Option('Choose a preset', ''));
    for (const item of presets()) select.add(new Option(item.title, item.title));
    select.value = selected;
    const quick = find('.preset-actions');
    quick.replaceChildren();
    for (const item of presets()) {
      const publish = document.createElement('button');
      publish.type = 'button';
      publish.textContent = 'Use ' + item.title;
      publish.onclick = () => {
        load(item);
        document.getElementById(extension ? 'setActivityBtn' : 'customSet').click();
      };
      quick.append(publish);
    }
  }
  function draft() {
    const [title, message, submessage, thumbnailUrl, iconUrl] = fields.map(el => el.value.trim());
    const buttons = [0, 2].map(i => ({ label: links[i].value.trim(), url: links[i+1].value.trim() }))
      .filter(b => b.label || b.url);
    return { title, message, submessage, thumbnailUrl, iconUrl, buttons, minutes: Number(duration.value), start: start.value };
  }
  function request(at = Date.now()) {
    const { minutes, start: ignored, ...data } = draft();
    if (!data.title) throw new Error('Enter a title.');
    if (!duration.checkValidity()) throw new Error('Choose 1 to 43,200 minutes.');
    if (data.buttons.some(b => !b.label || !validUrl(b.url))) throw new Error('Each button needs a label and an HTTPS link.');
    if ([data.thumbnailUrl, data.iconUrl].some(url => url && (!validUrl(url) || url.length > 300 || /\.svg(?:[?#]|$)/i.test(url)))) throw new Error('Use a direct HTTPS image link up to 300 characters.');
    return { ...data, expiresAt: minutes ? at + minutes * 60000 : null };
  }
  function validUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 512;
    } catch { return false; }
  }
  function load(data) {
    ['title','message','submessage','thumbnailUrl','iconUrl'].forEach((key,i) => { fields[i].value = data[key] || ''; });
    links.forEach((input, i) => { input.value = data.buttons?.[Math.floor(i/2)]?.[i%2 ? 'url' : 'label'] || ''; });
    duration.value = data.minutes || '';
    start.value = data.start || '';
    preview();
  }
  function preview() {
    const d = draft();
    const [cover,badge] = host.querySelectorAll('img');
    const fallback = extension ? 'icons/icon128.png' : 'icon128.png';
    for (const [image, url] of [[cover,d.thumbnailUrl],[badge,d.iconUrl]]) {
      const src = validUrl(url) ? url : image === cover ? fallback : '';
      if (image.getAttribute('src') === src) continue;
      image.hidden = !src;
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => { image.hidden = true; };
      if (src) image.src = src;
      else image.removeAttribute('src');
    }
    find('strong').textContent = d.title || 'Your status';
    const [message, sub] = host.querySelectorAll('.presence-preview span');
    message.textContent = d.message || 'Custom status';
    sub.textContent = d.submessage;
    find('.link-preview').replaceChildren(...d.buttons.map(b => {
      const label = document.createElement('b');
      label.textContent = b.label || 'Button';
      return label;
    }));
  }
  select.onchange = () => {
    const item = presets().find(p => p.title === select.value);
    if (item) { load(item); text('Preset loaded. Set status to share.'); }
  };
  find('[data-save]').onclick = () => {
    try {
      request();
      const item = { ...draft(), start: '' };
      const list = presets().filter(p => p.title !== item.title);
      localStorage.setItem(presetsKey, JSON.stringify([item, ...list]));
      refreshPresets(item.title);
      text('Saved on this device. Saving the same title updates it.');
    } catch (e) { text(e.message); }
  };
  find('[data-forget]').onclick = () => {
    if (!select.value) return;
    localStorage.setItem(presetsKey, JSON.stringify(presets().filter(p => p.title !== select.value)));
    refreshPresets();
    text('Preset removed.');
  };
  async function showSchedule() {
    const job = extension ? (await chrome.storage.local.get('scheduledStatus')).scheduledStatus
      : await window.__TAURI__.core.invoke('scheduled_status');
    scheduled.hidden = !job;
    if (job) scheduled.querySelector('span').textContent = job.request.title + ' · ' + new Date(job.startAt).toLocaleString();
  }
  async function schedule(job) {
    if (extension) {
      if (job) {
        const prefs = await chrome.storage.local.get(['enabled', 'privacyMode']);
        if (prefs.enabled === false || (prefs.privacyMode && prefs.privacyMode !== 'normal')) throw new Error('Enable sharing and normal privacy first.');
        await chrome.storage.local.set({ scheduledStatus: job });
        await chrome.alarms.create('scheduledDiscordStatus', { when: job.startAt });
      } else {
        await chrome.storage.local.remove('scheduledStatus');
        await chrome.alarms.clear('scheduledDiscordStatus');
      }
    } else await window.__TAURI__.core.invoke('schedule_status', { schedule: job });
    await showSchedule();
    text(job ? 'Scheduled. A new schedule replaces this one.' : 'Schedule canceled.');
  }
  find('[data-plan]').onclick = async () => {
    try {
      const startAt = new Date(start.value).getTime();
      if (!(startAt > Date.now())) throw new Error('Choose a future start time.');
      await schedule({ startAt, request: request(startAt) });
    } catch (e) { text(e); }
  };
  scheduled.querySelector('button').onclick = () => schedule(null).catch(text);
  for (const input of [...fields, ...links]) input.addEventListener('input', preview);
  window.statusEditor = { draft, request, load, preview };
  refreshPresets();
  preview();
  showSchedule().catch(text);
  window.addEventListener('focus', () => { refreshPresets(select.value); showSchedule().catch(text); });
})();
