(async () => {
  const api = async (command, options={}) => {
    const reply = await chrome.runtime.sendMessage({action:'extraSites',command,...options});
    if (!reply || reply.error) throw Error(reply?.error || 'Reload Discord Status and try again.');
    return reply;
  };
  const manager = document.getElementById('extraManager');
  if (manager) {
    async function render() {
      const {rules} = await api('list');
      manager.innerHTML = '<h3>Other websites</h3><p>Open the extension on a website to preview it and choose when to share. Reset removes the saved choice and optional access.</p>';
      for (const [origin,rule] of Object.entries(rules)) {
        const row = document.createElement('div');
        const label = document.createElement('span');
        label.textContent = origin + (rule.mode === 'never' ? ' · Never share' : ' · Always detect');
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.textContent = 'Reset';
        reset.onclick = async () => { await api('forget',{origin}); await render(); };
        row.append(label, reset);
        manager.append(row);
      }
    }
    chrome.storage.onChanged.addListener(changes => { if (changes.extraSites) render(); });
    await render();
    return;
  }
  const root = document.getElementById('extraSite');
  if (!root || location.search === '?artwork') return;
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id || tab.incognito) return;
  const tabId = tab.id;
  const {origin, rule} = await api('info',{tabId});
  if (!origin) return;
  root.hidden = false;
  root.innerHTML = `
    <details>
      <summary><span>Other website</span><b></b><small></small></summary>
      <p>Preview locally before sharing. Auto can pick an approved site. Use Pin tab to override another selection.</p>
      <div class="extra-form">
        <label>Display name<input maxlength="64" placeholder="Use website name"></label>
        <label>Show<select><option value="full">Title and playback</option><option value="site">Site name only</option></select></label>
        <label>Title format<input maxlength="128" placeholder="{title}"></label>
        <small>Use {site}, {title} and {action} or your own text.</small>
        <label>Custom icon<input type="url" placeholder="https://… or use detected artwork" maxlength="300"></label>
      </div>
      <p>Titles and public artwork links can appear on Discord. The generic detector omits the page address. Only approve sites you trust.</p>
      <div class="extra-preview" aria-live="polite"></div>
      <div class="extra-actions">
        <button type="button" data-act="preview">Preview</button>
        <button type="button" data-act="once">Share this tab</button>
        <button type="button" data-act="always">Always share</button>
        <button type="button" data-act="never">Never share</button>
        <button type="button" data-act="forget">Ask before sharing</button>
      </div>
      <small>Tab access ends when you leave this site or close the tab. Always share covers future visits to this exact site.</small>
    </details>`;
  const find = s => root.querySelector(s);
  const [name,pattern,icon] = root.querySelectorAll('input');
  const format = find('select'), output = find('.extra-preview');
  find('b').textContent = new URL(origin).hostname;
  name.value = rule.name || '';
  pattern.value = rule.pattern || '';
  icon.value = rule.icon || '';
  format.value = rule.format || 'full';
  function show(mode) {
    find('summary small').textContent = ({always:'Always share',once:'This tab',never:'Never share'})[mode] || 'Ask before sharing';
    for (const button of root.querySelectorAll('[data-act]')) {
      button.hidden = mode === 'never' ? button.dataset.act !== 'forget' :
        button.dataset.act === 'forget' ? mode === 'ask' : button.dataset.act === 'once' && mode === 'always';
    }
    find('.extra-form').hidden = mode === 'never';
    pattern.disabled = format.value === 'site';
  }
  show(rule.mode);
  root.oninput = () => { output.textContent = ''; pattern.disabled = format.value === 'site'; };
  for (const button of root.querySelectorAll('[data-act]')) button.onclick = async () => {
    const command = button.dataset.act;
    try {
      if (command === 'always' && !await chrome.permissions.request({origins:[origin+'/*']})) {
        throw Error('Permission declined. You can still share just this tab.');
      }
      const result = await api(command,{tabId,origin,rule:{name:name.value.trim(),pattern:pattern.value.trim(),icon:icon.value.trim(),format:format.value}});
      if (result.preview) {
        const item = result.preview;
        const time = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0');
        output.textContent = [item.platform, item.details, item.state,
          item.mediaDuration && time(item.mediaCurrentTime) + ' / ' + time(item.mediaDuration),
          item.thumbnailUrl ? 'Artwork available' : 'Browser icon'].filter(Boolean).join(' · ');
      } else {
        show(command === 'forget' ? 'ask' : command);
        output.textContent = ({never:'Sharing blocked.',forget:'Access removed.',once:'Tab added to detected activities.',always:'Site added to automatic detection.'})[command];
      }
    } catch (error) { output.textContent = error.message; }
  };
})().catch(error => console.warn('Website controls unavailable',error.message));
