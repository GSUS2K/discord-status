// Select only URLs that survive the companion's Discord artwork validation.
function usableCover(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, window.location.href);
    url.hash = '';
    if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 300 ||
        /\.svg$/i.test(url.pathname)) return '';
    return url.href;
  } catch { return ''; }
}

// JSON-LD can contain a graph, an ImageObject, or several image sizes.
function structuredCover() {
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(script.textContent);
      for (const item of [data].flat()) {
        for (const entry of [item, item?.['@graph']].flat()) {
          for (const image of [entry?.thumbnailUrl, entry?.image].flat()) {
            const cover = usableCover(image?.contentUrl || image?.url || image);
            if (cover) return cover;
          }
        }
      }
    } catch {
      // Ignore incomplete metadata during navigation.
    }
  }
  return '';
}

// Media events do not bubble. Capture them even when a site replaces the player.
function watchPlayback(detect) {
  let timer;
  const notify = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const activity = detect();
      if (activity && chrome.runtime?.id) {
        chrome.runtime.sendMessage({ action: 'activityDetected', activity }).catch(() => {});
      }
    }, 120);
  };
  for (const event of ['pause', 'playing', 'seeked', 'loadedmetadata', 'ended', 'ratechange']) {
    document.addEventListener?.(event, notify, true);
  }
}

// Ignore miniature previews when the page also has a main movie player.
function primaryMedia(selector) {
  const nodes = Array.from(document.querySelectorAll(selector));
  const area = node => (node.clientWidth || 0) * (node.clientHeight || 0);
  return nodes.sort((a, b) => area(b) - area(a) || Number(a.paused) - Number(b.paused))[0]
    || document.querySelector(selector);
}
