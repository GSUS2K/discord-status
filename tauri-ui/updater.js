window.createCompanionUpdater = ({dialog, get, native, compare, open, check}) => {
  const main = !document.getElementById('updates-view');
  const autoKey = 'companion.autoInstall';
  const delayKey = 'companion.remindAfter';
  const enabled = () => localStorage.getItem(autoKey) === 'yes';
  let busy = false, target = '', attempted = '', notified = '';
  get('#pairHint').insertAdjacentHTML('afterend', `
    <div id="installCard">
      <div id="offer" hidden>
        <strong id="newVersion"></strong>
        <p>Installing restarts the companion and briefly interrupts sharing.</p>
        <button id="applyUpdate">Update now</button>
        <button id="later">Remind me later</button>
      </div>
      <progress id="downloadBar" aria-label="Update download" max="100" hidden></progress>
      <p id="updateMessage" role="status"></p>
      <label><input type="checkbox" data-auto-install> Automatically install updates and restart</label>
    </div>`);
  const bar = get('#downloadBar'), message = get('#updateMessage');
  const toggles = document.querySelectorAll('[data-auto-install]');
  function preferences() {
    for (const box of toggles) box.checked = enabled();
  }
  preferences();
  for (const box of toggles) box.onchange = () => {
    localStorage.setItem(autoKey, box.checked ? 'yes' : 'no');
    preferences();
  };
  window.addEventListener('storage', preferences);
  window.__TAURI__.event.listen('update-progress', ({payload: [done, total]}) => {
    bar.hidden = false;
    if (total) bar.value = Math.min(100, Math.round(100 * done / total));
    else bar.removeAttribute('value');
    message.textContent = 'Downloading ' + (total ? bar.value + '%' : (done / 1048576).toFixed(1) + ' MB');
  });
  window.__TAURI__.event.listen('update-stage', ({payload}) => {
    bar.hidden = true;
    message.textContent = payload;
  });

  async function install() {
    if (busy || !target) return;
    busy = true;
    attempted = target;
    get('#applyUpdate').disabled = get('#later').disabled = true;
    message.textContent = 'Checking the signed package…';
    bar.hidden = false;
    bar.removeAttribute('value');
    try {
      await native.invoke('apply_update', {version: target});
    } catch (error) {
      bar.hidden = true;
      message.textContent = String(error) + ' Retry or use Companion releases below.';
      if (!dialog.open && document.hasFocus()) open('updates');
    } finally {
      busy = false;
      get('#applyUpdate').disabled = get('#later').disabled = false;
    }
  }
  get('#applyUpdate').onclick = install;
  get('#later').onclick = () => {
    localStorage.setItem(delayKey, JSON.stringify({version:target, until:Date.now()+86400000}));
    notified = '';
    dialog.close();
  };
  function render(app, release, fresh) {
    if (busy) return;
    const next = compare(release.version, app) > 0 ? release.version : '';
    if (next !== target) {
      target = next;
      message.textContent = '';
      get('#notes').open = !!target;
    }
    get('#offer').hidden = !target;
    if (!target) return;
    get('#newVersion').textContent = 'Companion ' + target + ' available';
    if (!main || !fresh || attempted === target) return;
    let delay;
    try { delay = JSON.parse(localStorage.getItem(delayKey)); } catch {}
    if (delay?.version === target && Date.now() < delay.until) return;
    if (enabled()) return void install();
    if (notified !== target && document.hasFocus() && !document.querySelector('dialog[open]')) {
      notified = target;
      open('updates');
    }
  }
  if (main) setInterval(() => check(), 15 * 60 * 1000);
  return render;
};
