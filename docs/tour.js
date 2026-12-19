(() => {
  const viewer = document.getElementById('viewer');
  const links = Array.from(document.querySelectorAll('.tour-link'));
  const filters = Array.from(document.querySelectorAll('.tour-groups button'));
  const query = document.getElementById('tourSearch');
  const empty = document.getElementById('noShots');
  const prev = document.getElementById('prevShot');
  const next = document.getElementById('nextShot');
  const source = document.getElementById('fullShot');
  const title = document.getElementById('shotTitle');
  const image = viewer.querySelector('img');
  let filtered = links;
  let current = 0;

  function filter(active) {
    const group = active.textContent;
    const words = query.value.trim().toLowerCase().split(/\s+/);
    for (const button of filters) button.setAttribute('aria-pressed', String(button === active));
    filtered = links.filter(link => {
      const text = [link.textContent,link.dataset.group,link.querySelector('img').alt].join(' ').toLowerCase();
      link.hidden = (group !== 'All' && link.dataset.group !== group) || !words.every(word => text.includes(word));
      return !link.hidden;
    });
    empty.hidden = filtered.length > 0;
    document.getElementById('tourCount').textContent = filtered.length + ' of ' + links.length;
  }
  for (const button of filters) button.addEventListener('click', () => filter(button));
  query.addEventListener('input', () => filter(filters.find(button => button.getAttribute('aria-pressed') === 'true')));
  empty.querySelector('button').addEventListener('click', () => {
    query.value = '';
    filter(filters[0]);
    query.focus();
  });
  filter(filters[0]);
  document.querySelector('.tour-tools').hidden = false;

  // Native links still open full-size images without modal support.
  if (!viewer.showModal) return;
  function show(index) {
    current = (index + filtered.length) % filtered.length;
    const link = filtered[current];
    title.textContent = link.querySelector('span').textContent;
    image.src = source.href = link.href;
    image.alt = link.querySelector('img').alt;
    document.getElementById('shotIndex').textContent = (current + 1) + ' / ' + filtered.length;
    prev.disabled = next.disabled = filtered.length === 1;
    if (!viewer.open) viewer.showModal();
  }
  for (const link of links) link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    show(filtered.indexOf(link));
  });
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  document.getElementById('closeShot').onclick = () => viewer.close();
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') show(current + 1);
    if (event.key === 'ArrowLeft') show(current - 1);
  });
})();
