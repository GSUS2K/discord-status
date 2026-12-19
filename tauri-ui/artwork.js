// Shared by the extension and Tauri selector. Keep both packaged copies identical.
(() => {
  const button = document.getElementById('uploadArtwork');
  const ruleIcon = document.getElementById('ruleIcon');
  const extension = Boolean(document.getElementById('manualImage'));
  const fields = extension
    ? ['manualTitleInput', 'manualMessageInput', 'manualSubmessageInput', 'manualImage', 'manualIcon']
    : ['customTitle', 'customMessage', 'customSubmessage', 'customImage', 'customIcon'];
  const inputs = ruleIcon ? [ruleIcon] : fields.map(id => document.getElementById(id));
  const editor = location.search === '?artwork';
  // A toolbar popup can close when the native file picker takes focus.
  if (extension && !editor) {
    button.addEventListener('click', async () => {
      await chrome.storage.session.set({ artworkDraft: window.statusEditor.draft() });
      await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?artwork') });
    });
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'artwork-picker';
  dialog.innerHTML = `
    <form>
      <h2>Upload artwork</h2>
      <label>Use as<select name="target"><option value="3">Thumbnail</option><option value="4">Small badge</option></select></label>
      <label>PNG, JPEG or WebP · up to 8 MB<input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required></label>
      <img alt="Local artwork preview" hidden>
      <small>Free public link · no scheduled expiry. BasePic hosts your image until deleted. Keep an original copy.</small>
      <details><summary>Manage uploaded images</summary><div class="uploads"></div></details>
      <output role="status"></output>
      <footer><button type="button">Cancel</button><button type="submit" disabled>Upload image</button></footer>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const { target: destination, photo } = form.elements;
  if (ruleIcon) destination.parentElement.hidden = true;
  const history = form.querySelector('.uploads');
  const preview = form.querySelector('img');
  const output = form.querySelector('output');
  const submit = form.querySelector('[type=submit]');
  const cancel = form.querySelector('[type=button]');
  const endpoint = 'https://api.pixelvault.dev/v1/images';
  async function companion(action, data) {
    if (window.__TAURI__) {
      return window.__TAURI__.core.invoke(action === 'upload' ? 'upload_artwork' : 'remove_artwork',
        action === 'upload' ? data : { item: data });
    }
    const { serverUrl = 'http://localhost:17654' } = await chrome.storage.local.get('serverUrl');
    const server = new URL(serverUrl);
    if (!['localhost', '127.0.0.1'].includes(server.hostname) || !['http:', 'https:'].includes(server.protocol)) {
      throw Error('Choose a local companion in extension settings.');
    }
    const upload = action === 'upload';
    const response = await fetch(server.origin + '/api/artwork' + (upload ? '' : '/remove'), {
      method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(46000),
      headers: { 'X-Status-Artwork': '1', 'Content-Type': upload ? 'image/png' : 'application/json' },
      body: upload ? data : JSON.stringify(data)
    }).catch(() => { throw Error('Start Discord Status Companion and check its connection.'); });
    if (response.status === 404) throw Error('Update the companion to use account-free uploads.');
    if (!response.ok) throw Error((await response.text()).slice(0, 160) || 'Upload service unavailable.');
    return upload ? response.json() : null;
  }
  const storageKey = 'anonymousArtwork';
  let photoBlob;
  let busy = false;
  let generation = 0;
  function records() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '[]').filter(r => r.end === null || r.end > Date.now());
    } catch { return []; }
  }
  function renderHistory() {
    const items = records();
    history.textContent = items.length ? '' : 'No recent uploads on this device.';
    for (const item of items) {
      const row = document.createElement('div');
      const reuse = document.createElement('button');
      reuse.type = 'button';
      reuse.textContent = 'Use ' + item.id.slice(-6) + (item.end ? ' · until ' + new Date(item.end).toLocaleDateString() : ' · no expiry');
      const thumb = document.createElement('img');
      thumb.referrerPolicy = 'no-referrer';
      thumb.src = item.url;
      thumb.alt = '';
      reuse.prepend(thumb);
      reuse.onclick = () => useUrl(item.url);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Delete';
      remove.onclick = async () => {
        if (remove.textContent === 'Delete') { remove.textContent = 'Confirm delete'; return; }
        remove.disabled = true;
        try {
          if (item.provider === 'basepic') {
            await companion('remove', { id: item.id, token: item.token });
          } else {
            const response = await fetch(endpoint + '/' + encodeURIComponent(item.id), {
              method: 'DELETE', headers: { Authorization: 'Bearer ' + item.token },
              credentials: 'omit', redirect: 'error'
            });
            if (!response.ok && response.status !== 404) throw new Error();
          }
          localStorage.setItem(storageKey, JSON.stringify(records().filter(r => r.id !== item.id)));
          for (const input of inputs) if (input.value === item.url) {
            input.value = '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
          renderHistory();
          output.textContent = 'Deleted. Update any presets or rules using this link.';
        } catch { remove.disabled = false; output.textContent = 'Unable to delete this image. Try again.'; }
      };
      row.append(reuse, remove);
      history.append(row);
    }
  }
  function useUrl(url) {
    const input = ruleIcon || inputs[Number(destination.value)];
    input.value = url;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    dialog.close();
    button.textContent = 'Image ready · upload another';
  }

  function resetPreview() {
    generation++;
    photoBlob = null;
    submit.disabled = true;
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
    preview.hidden = true;
    output.textContent = '';
  }

  function openPicker() {
    renderHistory();
    dialog.showModal();
  }
  button.addEventListener('click', openPicker);
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    resetPreview();
    photo.value = '';
    inputs[0].scrollIntoView({ block: 'nearest' });
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());

  photo.addEventListener('change', async () => {
    resetPreview();
    const file = photo.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      output.textContent = 'Choose a PNG, JPEG or WebP up to 8 MB.';
      return;
    }
    const token = generation;
    try {
      // Re-encode locally to discard EXIF, original filename and extra frames.
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (token !== generation) return;
      if (!blob) throw new Error();
      photoBlob = blob;
      preview.src = URL.createObjectURL(blob);
      preview.hidden = false;
      submit.disabled = false;
    } catch {
      if (token === generation) output.textContent = 'Unable to read that image. Try another file.';
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!photoBlob || busy) return;
    busy = true;
    for (const field of form.querySelectorAll('input,select,button')) field.disabled = true;
    output.textContent = 'Uploading to BasePic…';
    try {
      const data = await companion('upload', await photoBlob.arrayBuffer());
      const url = data.image_url;
      if (!url || !url.startsWith('https://') || !data.id || !data.delete_key) throw Error('Invalid image response.');
      const item = { provider: 'basepic', id: data.id, url, token: data.delete_key,
        end: data.expires_at ? Date.parse(data.expires_at) : null };
      try { localStorage.setItem(storageKey, JSON.stringify([item, ...records()])); }
      catch { output.textContent = 'Image uploaded but storage is full. Save this link: ' + url; return; }
      useUrl(url);
      if (item.end) button.textContent = 'Image expires ' + new Date(item.end).toLocaleDateString();
    } catch (error) {
      output.textContent = error.message || String(error);
    } finally {
      busy = false;
      for (const field of form.querySelectorAll('input,select,button')) field.disabled = false;
    }
  });

  if (extension && editor) {
    chrome.storage.session.get('artworkDraft').then(({ artworkDraft = [] }) => {
      window.statusEditor.load(artworkDraft);
      chrome.storage.session.remove('artworkDraft');
      openPicker();
    });
  }
})();
