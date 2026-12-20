// Background Service Worker

const DEFAULT_SERVER_URL = 'http://localhost:17654';
const LEGACY_SERVER_URL = 'http://localhost:3000';
const BACKEND_CANDIDATE_URLS = [
  DEFAULT_SERVER_URL,
  'http://127.0.0.1:17654',
  LEGACY_SERVER_URL,
  'http://127.0.0.1:3000'
];
const DEFAULT_UPDATE_INTERVAL_SECONDS = 5;
const DEFAULT_STALE_THRESHOLD_MS = 30000;
const DEFAULT_AUTO_PICK_MODE = 'smart';
const DEFAULT_ENABLED_SITES = [
  'youtube',
  'youtubemusic',
  'netflix',
  'primevideo',
  'hulu',
  'disneyplus',
  'appletv',
  'hotstar',
  'crunchyroll',
  'spotify',
  'soundcloud',
  'applemusic',
  'bandcamp',
  'twitch',
  'discord',
  'meet',
  'github',
  'vscode',
  'linear',
  'jira',
  'notion',
  'googledocs',
  'figma',
  'canva',
  'chatgpt',
  'coursera',
  'udemy',
  'khanacademy',
  'leetcode',
  'reddit',
  'twitter',
  'instagram',
  'linkedin',
  'steam',
  'chess',
  'lichess',
  'skribbl',
  'geoguessr',
  'google',
  'wikipedia'
];
const DEFAULT_REQUIRE_PLAYING_SITES = [];
const LOG_LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const MAX_LOG_ENTRIES = 80;
const ACTIVE_TAB_GRACE_MS = 45000;
const EXTENSION_VERSION = chrome.runtime.getManifest().version;
const CONTENT_SCRIPT_FILES = {
  youtube: ['scripts/cover.js', 'scripts/youtube.js'],
  netflix: ['scripts/cover.js', 'scripts/netflix.js'],
  spotify: ['scripts/cover.js', 'scripts/spotify.js'],
  meet: ['scripts/googlemeet.js'],
  generic: ['scripts/cover.js', 'scripts/generic.js']
};

let isEnabled = true;
let mode = 'auto';
let autoPickMode = DEFAULT_AUTO_PICK_MODE;
let currentActivity = null;
let lastActivity = null;
let lastReport = null;
let reportGeneration = 0;
let selectionEpoch = 0;
let publishing = null;
const closedTabs = new Set();
// Keep writes ordered. A late response must never undo a newer click.
function enqueueWrite(fn) {
  const pending = publishing ? publishing.catch(() => {}).then(fn) : fn();
  publishing = pending;
  const finish = () => { if (publishing === pending) publishing = null; };
  pending.then(finish, finish);
  return pending;
}
function chooseAuto() {
  selectionEpoch++;
  invalidateReport();
  mode = 'auto';
  selectedTabId = null;
  companionManualModeActive = false;
  chrome.storage.local.set({ mode, selectedTabId, companionSelectedActivityId: null });
  if (isEnabled) applyBestActivity(true);
}
function invalidateReport() {
  lastReport = null;
  reportGeneration++;
}

function pageIdentity(value) {
  try {
    const page = new URL(value);
    const site = siteForUrl(value);
    if (site === 'netflix') return 'netflix:' + page.pathname;
    if (site === 'youtube' || site === 'youtubemusic') return page.origin + page.pathname + '?' + (page.searchParams.get('v') || '');
    return page.href;
  } catch { return ''; }
}
let selectedTabId = null;
let activeTabId = null;
let companionManualModeActive = false;
let activityRegistry = {};
let pruneTimer = null;
let healthTimer = null;
let tickTimer = null;
let settings = {
  serverUrl: DEFAULT_SERVER_URL,
  updateInterval: DEFAULT_UPDATE_INTERVAL_SECONDS,
  enabledSites: DEFAULT_ENABLED_SITES,
  staleThresholdMs: DEFAULT_STALE_THRESHOLD_MS,
  logLevel: 'info',
  privacyMode: 'normal',
  logosOnly: false,
  incognitoNever: true,
  requirePlayingSites: DEFAULT_REQUIRE_PLAYING_SITES,
  blockedDomains: [],
  pauseDuringMeetings: false
};

log('info', 'Service worker started');

function sendManual(request, sendResponse) {
  if (!isEnabled) {
    log('warn', 'Manual activity ignored while disabled');
    sendResponse({ ok: false, reason: 'Enable sharing first' });
    return;
  }

  if (settings.privacyMode !== 'normal') {
    sendResponse({ ok: false, reason: 'Switch to normal privacy to share a custom status' });
    return;
  }
  if (request.expiresAt && request.expiresAt <= Date.now()) {
    sendResponse({ ok: false, reason: 'Status has already expired' });
    return;
  }
  const thumbnailUrl = String(request.thumbnailUrl || '').trim();
  const iconUrl = String(request.iconUrl || '').trim();
  if ([thumbnailUrl, iconUrl].some(value => value && !validArtwork(value))) {
    sendResponse({ ok: false, reason: 'Use a direct HTTPS image URL (max 300 characters, no SVG)' });
    return;
  }
  const activityName = String(request.title || request.activity || 'Custom Status').trim();
  const details = String(request.message || 'Custom activity').trim();
  const state = String(request.submessage || '').trim();

  currentActivity = {
    id: 'manual:extension',
    activityName,
    details,
    state,
    largeImageKey: 'manual',
    largeImageText: activityName,
    thumbnailUrl,
    smallImageKey: iconUrl || undefined,
    smallImageText: iconUrl ? activityName : undefined,
    buttons: request.buttons || [],
    expiresAt: request.expiresAt || null,
    platform: 'Manual',
    lastSeen: Date.now()
  };
  selectionEpoch++;
  mode = 'manual';
  companionManualModeActive = false;
  selectedTabId = null;
  chrome.storage.local.set({ mode, selectedTabId: null, companionSelectedActivityId: currentActivity.id });
  log('info', 'Manual activity set', { title: currentActivity.activityName });
  updateDiscordStatus(currentActivity, true).then(ok => sendResponse({ ok: Boolean(ok) }),
    error => sendResponse({ ok: false, reason: error.message }));
  return true;
}

const scheduleAlarm = 'scheduledDiscordStatus';
let startingSchedule = false;
async function checkSchedule() {
  if (startingSchedule) return;
  startingSchedule = true;
  try {
    const { scheduledStatus: job, enabled, privacyMode } = await chrome.storage.local.get(['scheduledStatus', 'enabled', 'privacyMode']);
    if (!job) return;
    if (job.startAt > Date.now()) {
      await chrome.alarms.create(scheduleAlarm, { when: job.startAt });
      return;
    }
    if (enabled === false || (privacyMode && privacyMode !== 'normal') ||
        (job.request.expiresAt && job.request.expiresAt <= Date.now())) {
      await chrome.storage.local.remove('scheduledStatus');
      return;
    }
    const result = await new Promise(resolve => sendManual(job.request, resolve));
    const latest = (await chrome.storage.local.get('scheduledStatus')).scheduledStatus;
    if (latest?.startAt !== job.startAt) return;
    if (result?.ok) await chrome.storage.local.remove('scheduledStatus');
    else await chrome.alarms.create(scheduleAlarm, { delayInMinutes: 1 });
  } finally { startingSchedule = false; }
}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === scheduleAlarm) checkSchedule();
});

function setBrowserSharing(enabled) {
    isEnabled = Boolean(enabled);
    chrome.storage.local.set({ enabled: isEnabled });
    log('info', 'Status toggled', { enabled: isEnabled });

    if (!isEnabled) {
      currentActivity = null;
      clearDiscordStatus();
    } else if (mode === 'auto') {
      refreshOpenTabs();
      applyBestActivity();
    }
}

async function runCommand(command) {
  const data = await chrome.storage.local.get(['enabled', 'mode', 'privacyMode', 'presetQueue', 'lastPreset']);
  if (command === 'toggle-sharing') {
    setBrowserSharing(data.enabled === false);
    return;
  }
  if (command === 'clear-status') {
    currentActivity = lastActivity = selectedTabId = null;
    await chrome.storage.local.set({ selectedTabId: null });
    await clearDiscordStatus();
    return;
  }
  if (command !== 'next-preset') return;
  const items = data.presetQueue || [];
  if (!items.length || data.enabled === false || (data.privacyMode && data.privacyMode !== 'normal')) {
    return chrome.action.openPopup?.();
  }
  const item = items[(items.findIndex(p => p.title === data.lastPreset) + 1) % items.length];
  const result = await new Promise(resolve => sendManual({ ...item,
    expiresAt: item.minutes ? Date.now() + Number(item.minutes) * 60000 : null }, resolve));
  if (result?.ok) await chrome.storage.local.set({ lastPreset: item.title });
  else await chrome.action.openPopup?.();
}
chrome.commands?.onCommand.addListener(command => {
  runCommand(command).catch(error => log('warn', 'Shortcut failed', { error: error.message }));
});

let extraSettingsReady = false;
const withExtraSites = typeof importScripts === 'function';
if (withExtraSites) importScripts('extra-sites.js');

// Initialize
chrome.storage.local.get([
  'enabled',
  'mode',
  'autoPickMode',
  'selectedTabId',
  'detectedActivities',
  'currentActivity',
  'serverUrl',
  'updateInterval',
  'enabledSites',
  'staleThresholdMs',
  'logLevel',
  'privacyMode',
  'logosOnly', 'siteRules',
  'incognitoNever',
  'requirePlayingSites',
  'requirePlayingConfigured',
  'blockedDomains',
  'pauseDuringMeetings'
], (result) => {
  isEnabled = result.enabled !== false;
  mode = normalizeMode(result.mode);
  autoPickMode = normalizeAutoPickMode(result.autoPickMode);
  selectedTabId = normalizeTabId(result.selectedTabId);
  settings = normalizeSettings(result);
  extraSettingsReady = true;
  activityRegistry = arrayToRegistry(result.detectedActivities || []);
  currentActivity = result.currentActivity?.extraOrigin ? null : result.currentActivity || null;
  if (withExtraSites) extraReady.then(() => {
    if (result.currentActivity?.extraOrigin) chrome.storage.local.set({currentActivity:null});
    persistActivityRegistry();
    refreshOpenTabs();
  });
  removeDisabledActivities();
  log('info', 'Initialized', { enabled: isEnabled, mode, selectedTabId, settings });
  startTimers();
  refreshBackendHealth();
  syncActiveTab();
  refreshOpenTabs();
  checkSchedule();
});

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extraPlayback') {
    if (sender.tab && !sender.frameId && extraRule(sender.tab)) scanExtra(sender.tab);
    return;
  }
  if (request.action === 'extraSites') {
    if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return;
    extraCommand(request).then(sendResponse, error => sendResponse({error:error.message}));
    return true;
  }
  if (request.action === 'draftPolicies') {
    if (sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
    chrome.storage.local.get(['siteRules'], ({ siteRules = [] }) => {
      extraReady.then(() => sendResponse(request.pages.map(page => {
        const site = siteForUrl(page);
        if (site) return siteRules.find(rule => rule.name === site)?.privacy || 'normal';
        const origin = extraOrigin(page);
        if (!origin || extraRules.get(origin)?.mode === 'never') return 'block';
        return extraRules.get(origin)?.format === 'site' ? 'name' : 'normal';
      })));
    });
    return true;
  }
  if (request.action === 'clearLogs') {
    chrome.storage.local.set({ activityLogs: [] }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  log('debug', 'Message received', { action: request.action, from: sender.url || sender.tab?.url || 'extension' });
  
  if (request.action === 'toggleStatus') {
    setBrowserSharing(request.enabled);
  } else if (request.action === 'changeMode') {
    mode = normalizeMode(request.mode);
    chrome.storage.local.set({ mode });
    log('info', 'Mode changed', { mode });

    if (mode === 'auto') chooseAuto();
  } else if (request.action === 'changeAutoPickMode') {
    autoPickMode = normalizeAutoPickMode(request.autoPickMode);
    chrome.storage.local.set({ autoPickMode });
    log('info', 'Auto pick mode changed', { autoPickMode });

    chooseAuto();
  } else if (request.action === 'setEnabledSites') {
    const enabledSites = Array.isArray(request.enabledSites)
      ? request.enabledSites.map(site => String(site).trim().toLowerCase()).filter(Boolean)
      : DEFAULT_ENABLED_SITES;
    settings = { ...settings, enabledSites };
    chrome.storage.local.set({ enabledSites });
    log('info', 'Enabled sites changed', { enabledSites });
    removeDisabledActivities();
    refreshOpenTabs();

    if (mode === 'auto' && isEnabled) {
      applyBestActivity();
    }
  } else if (request.action === 'setPrivacyMode') {
    const privacyMode = normalizePrivacyMode(request.privacyMode);
    settings = { ...settings, privacyMode };
    chrome.storage.local.set({ privacyMode });
    log('info', 'Privacy mode changed', { privacyMode });
    applyBestActivity();
  } else if (request.action === 'setRequirePlayingSites') {
    const requirePlayingSites = Array.isArray(request.requirePlayingSites)
      ? normalizeStringList(request.requirePlayingSites)
      : DEFAULT_REQUIRE_PLAYING_SITES;
    settings = { ...settings, requirePlayingSites };
    chrome.storage.local.set({ requirePlayingSites, requirePlayingConfigured: true });
    log('info', 'Playing-only rules changed', { requirePlayingSites });
    applyBestActivity();
  } else if (request.action === 'setManualActivity') {
    return sendManual(request, sendResponse);
  } else if (request.action === 'clearActivity') {
    currentActivity = null;
    lastActivity = null;
    selectedTabId = null;
    chrome.storage.local.set({ selectedTabId: null });
    clearDiscordStatus();
  } else if (request.action === 'selectActivityTab') {
    const requestedTab = normalizeTabId(request.tabId);
    const candidate = activityRegistry[requestedTab];
    if (requestedTab !== null && (!isEnabled || !candidate || getRuleBlockReason(candidate) ||
        !isSiteEnabled(candidate, candidate.sourceUrl || candidate.url))) {
      sendResponse({ ok: false, reason: 'This tab is unavailable or sharing is disabled' });
      return;
    }
    selectedTabId = requestedTab;
    chrome.storage.local.set({ selectedTabId });

    if (selectedTabId === null) {
      chooseAuto();
      sendResponse({ ok: true });
      return;
    }

    const selectedActivity = activityRegistry[selectedTabId];
    if (selectedActivity) {
      mode = 'auto';
      companionManualModeActive = false;
      chrome.storage.local.set({ mode, companionSelectedActivityId: selectedActivity.id || `tab:${selectedTabId}` });
      currentActivity = selectedActivity;
      selectionEpoch++;
      invalidateReport();
      updateDiscordStatus(currentActivity, true).then(ok => sendResponse({ ok: Boolean(ok) }),
    error => sendResponse({ ok: false, reason: error.message }));
      return true;
    }
  } else if (request.action === 'activityDetected') {
    const tabId = sender.tab?.id;
    if (!Number.isFinite(tabId) || closedTabs.has(tabId)) {
      log('warn', 'Ignoring activity without a sender tab', { activity: request.activity });
      sendResponse({ ok: false, reason: 'missing-tab' });
      return;
    }

    if (request.activity?.url && sender.tab.url && pageIdentity(request.activity.url) !== pageIdentity(sender.tab.url)) {
      sendResponse({ ok: false, reason: 'previous-page' });
      return;
    }
    const enrichedActivity = {
      ...request.activity,
      id: `tab:${tabId}`,
      tabId,
      tabTitle: sender.tab?.title || request.activity?.details || 'Unknown tab',
      sourceUrl: siteForUrl(sender.tab?.url) === 'netflix' ? request.activity.url : sender.tab?.url || request.activity?.url || '',
      lastSeen: Date.now(),
      isActiveTab: tabId === activeTabId
    };

    if (settings.incognitoNever && sender.tab?.incognito) {
      delete activityRegistry[tabId];
      persistActivityRegistry();
      log('debug', 'Activity ignored because tab is incognito', { tabId });
      sendResponse({ ok: false, reason: 'incognito-disabled' });
      return;
    }

    if (!isSiteEnabled(enrichedActivity, sender.tab?.url)) {
      delete activityRegistry[tabId];
      persistActivityRegistry();
      log('debug', 'Activity ignored because site is disabled', { tabId, platform: enrichedActivity.platform });
      sendResponse({ ok: false, reason: 'site-disabled' });
      return;
    }

    const ruleReason = getRuleBlockReason(enrichedActivity);
    if (ruleReason) {
      delete activityRegistry[tabId];
      persistActivityRegistry();
      log('debug', 'Activity ignored by rule', { tabId, reason: ruleReason, platform: enrichedActivity.platform });
      if (currentActivity?.tabId === tabId) {
        applyBestActivity();
      }
      sendResponse({ ok: false, reason: ruleReason });
      return;
    }

    activityRegistry[tabId] = enrichedActivity;
    persistActivityRegistry();
    log('debug', 'Activity detected', {
      tabId,
      platform: enrichedActivity.platform,
      details: enrichedActivity.details,
      state: enrichedActivity.state
    });

    if (isEnabled && mode === 'auto') applyBestActivity();
    else refreshInventory();
  } else if (request.action === 'refreshSelectedActivity') {
    invalidateReport();
    refreshOpenTabs();
    if (mode === 'auto' || selectedTabId !== null) {
      applyBestActivity();
    }
  } else if (request.action === 'reconnectDiscord') {
    if (sender.url && !sender.url.startsWith(chrome.runtime.getURL(''))) return;
    reconnectDiscord().then(sendResponse, () => sendResponse({ ok: false, reason: 'Open the companion and try again.' }));
    return true;
  } else if (request.action === 'refreshBackendHealth') {
    refreshBackendHealth();
  }

  sendResponse({ ok: true });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;

  const settingsChanged = [
    'serverUrl',
    'updateInterval',
    'enabledSites',
    'staleThresholdMs',
    'logLevel',
    'privacyMode',
    'logosOnly', 'siteRules',
    'incognitoNever',
    'requirePlayingSites',
    'requirePlayingConfigured',
    'blockedDomains',
    'pauseDuringMeetings'
  ].some(key => changes[key]);

  if (settingsChanged) {
    chrome.storage.local.get([
      'serverUrl',
      'updateInterval',
      'enabledSites',
      'staleThresholdMs',
      'logLevel',
      'privacyMode',
      'logosOnly', 'siteRules',
      'incognitoNever',
      'requirePlayingSites',
      'requirePlayingConfigured',
      'blockedDomains',
      'pauseDuringMeetings'
    ], (result) => {
      settings = normalizeSettings(result);
      log('info', 'Settings reloaded', { settings });
      removeDisabledActivities();
      if (withExtraSites) refreshOpenTabs();
      if (settings.privacyMode === 'private') clearDiscordStatus();
      else if (mode === 'auto' && isEnabled) applyBestActivity();
      startTimers();
      refreshBackendHealth();
    });
  }

  if (changes.autoPickMode) {
    autoPickMode = normalizeAutoPickMode(changes.autoPickMode.newValue);
  }

  if (changes.mode) {
    mode = normalizeMode(changes.mode.newValue);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (withExtraSites) forgetExtraTab(tabId);
  closedTabs.add(tabId);
  if (closedTabs.size > 512) closedTabs.delete(closedTabs.values().next().value);
  selectionEpoch++;
  invalidateReport();
  const wasCurrent = currentActivity?.tabId === tabId;
  if (activityRegistry[tabId]) {
    delete activityRegistry[tabId];
    persistActivityRegistry();
  }

  if (mode === 'manual') { refreshInventory(); return; }
  if (selectedTabId === tabId) {
    selectedTabId = null;
    chrome.storage.local.set({ selectedTabId });
    currentActivity = null;
    lastActivity = null;
    chrome.storage.local.set({ currentActivity: null, companionSelectedActivityId: null });
    if (isEnabled) applyBestActivity();
  } else if (mode === 'auto' && isEnabled && (wasCurrent || !currentActivity || currentActivity.tabId != null)) {
    applyBestActivity();
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  activeTabId = activeInfo.tabId;
  markActiveActivity();
  log('debug', 'Active tab changed', { tabId: activeTabId });

  if (mode === 'auto' && isEnabled) {
    requestTabActivity(activeTabId);
    applyBestActivity();
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (withExtraSites && (changeInfo.url || changeInfo.status === 'complete')) {
    const grant = temporarySites.get(tabId);
    if (grant && extraOrigin(tab.url) !== grant.origin) forgetExtraTab(tabId);
    if (activityRegistry[tabId]?.extraOrigin && !extraRule(tab)) removeExtra(tabId);
    if (extraRule(tab)) {
      if (changeInfo.url) extraScans.delete(tabId);
      scanExtra(tab);
      return;
    }
  }
  if (!changeInfo.url) {
    return;
  }

  const previous = activityRegistry[tabId];
  if (!previous && tabId !== activeTabId) return;
  const supported = isUrlSupported(changeInfo.url);
  const changed = previous && pageIdentity(previous.sourceUrl || previous.url) !== pageIdentity(changeInfo.url);
  const wasCurrent = currentActivity?.tabId === tabId || selectedTabId === tabId;
  if (previous && (changed || !supported)) {
    if (!supported && selectedTabId === tabId) {
      selectedTabId = null;
      chrome.storage.local.set({selectedTabId, companionSelectedActivityId: null});
    }
    delete activityRegistry[tabId];
    if (wasCurrent) currentActivity = null;
    persistActivityRegistry();
  }
  if (mode === 'auto' && isEnabled) {
    if (supported) requestTabActivity(tabId);
    if (changed && wasCurrent && supported) {
      // Give the new player time to replace its metadata before falling back.
      setTimeout(() => {
        if (mode === 'auto' && isEnabled && !activityRegistry[tabId] && !currentActivity) applyBestActivity();
      }, 1600);
    } else if (!supported && wasCurrent) applyBestActivity();
  }
});

function normalizeMode(value) {
  return value === 'manual' ? 'manual' : 'auto';
}

function normalizeAutoPickMode(value) {
  return value === 'active' ? 'active' : DEFAULT_AUTO_PICK_MODE;
}

function normalizePrivacyMode(value) {
  return ['normal', 'platform', 'private'].includes(value) ? value : 'normal';
}

function normalizeTabId(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const tabId = Number(value);
  return Number.isFinite(tabId) ? tabId : null;
}

function normalizeSettings(values = {}) {
  const updateInterval = Math.min(
    60,
    Math.max(2, Number.parseInt(values.updateInterval, 10) || DEFAULT_UPDATE_INTERVAL_SECONDS)
  );
  const enabledSites = Array.isArray(values.enabledSites)
    ? values.enabledSites
    : String(values.enabledSites || DEFAULT_ENABLED_SITES.join(',')).split(',');
  const staleThresholdMs = Math.min(
    300000,
    Math.max(10000, Number.parseInt(values.staleThresholdMs, 10) || DEFAULT_STALE_THRESHOLD_MS)
  );
  const logLevel = LOG_LEVELS[values.logLevel] ? values.logLevel : 'info';
  const privacyMode = normalizePrivacyMode(values.privacyMode);
  const incognitoNever = values.incognitoNever !== false;
  const requirePlayingSites = values.requirePlayingConfigured === true && Array.isArray(values.requirePlayingSites)
    ? normalizeStringList(values.requirePlayingSites)
    : DEFAULT_REQUIRE_PLAYING_SITES;
  const blockedDomains = Array.isArray(values.blockedDomains)
    ? normalizeStringList(values.blockedDomains)
    : String(values.blockedDomains || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  const pauseDuringMeetings = values.pauseDuringMeetings === true;

  return {
    serverUrl: normalizeServerUrl(values.serverUrl || DEFAULT_SERVER_URL),
    updateInterval,
    enabledSites: enabledSites.map(site => site.trim().toLowerCase()).filter(Boolean),
    staleThresholdMs,
    logLevel,
    privacyMode,
    logosOnly: Boolean(values.logosOnly),
    siteRules: Array.isArray(values.siteRules) ? values.siteRules : [],
    incognitoNever,
    requirePlayingSites,
    blockedDomains,
    pauseDuringMeetings
  };
}

function normalizeStringList(values = []) {
  return values.map(value => String(value).trim().toLowerCase()).filter(Boolean);
}

function normalizeServerUrl(url) {
  return String(url || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '') || DEFAULT_SERVER_URL;
}

function backendCandidates(preferredUrl = settings.serverUrl) {
  return [...new Set([
    normalizeServerUrl(preferredUrl),
    ...BACKEND_CANDIDATE_URLS.map(normalizeServerUrl)
  ])];
}

function looksLikeCompanionStatus(payload) {
  return payload && typeof payload === 'object' && typeof payload.discord_rpc === 'string';
}

async function fetchCompanionHealth(serverUrl) {
  const response = await fetch(`${serverUrl}/health?extension=${encodeURIComponent(EXTENSION_VERSION)}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(2500),
    redirect: 'manual'
  });

  if (!response.ok) {
    return null;
  }

  const payload = await response.json().catch(() => null);
  return looksLikeCompanionStatus(payload) ? payload : null;
}

async function discoverBackendServer() {
  for (const serverUrl of backendCandidates()) {
    try {
      const health = await fetchCompanionHealth(serverUrl);
      if (!health) {
        continue;
      }

      if (settings.serverUrl !== serverUrl) {
        settings.serverUrl = serverUrl;
        chrome.storage.local.set({ serverUrl });
        log('info', 'Companion backend discovered', { serverUrl });
      }

      return { serverUrl, health };
    } catch (error) {
      log('debug', 'Companion discovery probe failed', { serverUrl, error: error.message });
    }
  }

  return null;
}

function startTimers() {
  if (pruneTimer) clearInterval(pruneTimer);
  if (healthTimer) clearInterval(healthTimer);
  if (tickTimer) clearInterval(tickTimer);

  pruneTimer = setInterval(pruneStaleActivities, 5000);
  healthTimer = setInterval(refreshBackendHealth, 5000);
  // Each detector replies with current metadata. Never re-send a cached title here.
  tickTimer = setInterval(refreshOpenTabs, settings.updateInterval * 1000);
}

function arrayToRegistry(entries) {
  const registry = {};
  for (const entry of entries) {
    const tabId = normalizeTabId(entry?.tabId);
    if (entry && !entry.extraOrigin && tabId !== null && !closedTabs.has(tabId)) {
      registry[tabId] = { ...entry, tabId };
    }
  }
  return registry;
}

function registryToArray() {
  return Object.values(activityRegistry).sort((a, b) => {
    if (a.tabId === activeTabId && b.tabId !== activeTabId) return -1;
    if (b.tabId === activeTabId && a.tabId !== activeTabId) return 1;
    return Number(!!b.isPlaying) - Number(!!a.isPlaying) ||
      Number(b.tabId === currentActivity?.tabId) - Number(a.tabId === currentActivity?.tabId) ||
      a.tabId - b.tabId;
  });
}

function persistActivityRegistry() {
  chrome.storage.local.set({
    detectedActivities: registryToArray().map(privacyTransformActivity).filter(Boolean),

    selectedTabId
  });
}

function pickAutoActivity() {
  const activeActivity = getFreshActiveActivity();
  if (autoPickMode === 'active' || activeActivity?.isPlaying) return activeActivity;
  const entries = registryToArray().filter(item => Date.now() - item.lastSeen <= settings.staleThresholdMs);
  return entries.find(item => item.isPlaying) || activeActivity || entries[0] || null;
}

function applyBestActivity(explicit = false) {
  if (mode !== 'auto' || !isEnabled) return;
  const selectedActivity = selectedTabId !== null ? activityRegistry[selectedTabId] : null;
  currentActivity = selectedTabId !== null ? selectedActivity : pickAutoActivity();

  if (currentActivity) {
    updateDiscordStatus(currentActivity, explicit).catch(error => log('warn', 'Auto selection failed', { message: error.message }));
  } else {
    clearDiscordStatus(!explicit);
  }
}

function getFreshActiveActivity() {
  if (activeTabId === null) {
    return null;
  }

  const activity = activityRegistry[activeTabId];
  if (!activity?.lastSeen) {
    return null;
  }

  if (Date.now() - activity.lastSeen > ACTIVE_TAB_GRACE_MS) {
    return null;
  }

  return activity;
}

function markActiveActivity() {
  for (const activity of Object.values(activityRegistry)) {
    activity.isActiveTab = activity.tabId === activeTabId;
  }
  persistActivityRegistry();
}

function pruneStaleActivities() {
  const now = Date.now();
  let changed = false;

  for (const [tabId, activity] of Object.entries(activityRegistry)) {
    if (!activity?.lastSeen || now - activity.lastSeen > settings.staleThresholdMs) {
      delete activityRegistry[tabId];
      changed = true;
    }
  }

  if (!changed) {
    return;
  }

  persistActivityRegistry();

  if (mode === 'manual') { refreshInventory(); return; }
  if (selectedTabId !== null && !activityRegistry[selectedTabId]) {
    currentActivity = null;
    lastActivity = null;
    clearDiscordStatus(true);
  } else if (currentActivity?.tabId != null && !activityRegistry[currentActivity.tabId] && mode === 'auto' && isEnabled) {
    applyBestActivity();
  }
}

function removeDisabledActivities() {
  let changed = false;

  for (const [tabId, activity] of Object.entries(activityRegistry)) {
    if (!isSiteEnabled(activity, activity.sourceUrl || activity.url || '') || getRuleBlockReason(activity)) {
      delete activityRegistry[tabId];
      changed = true;
    }
  }

  if (!changed) {
    return;
  }

  if (selectedTabId !== null && !activityRegistry[selectedTabId]) {
    selectedTabId = null;
    currentActivity = null;
    lastActivity = null;
  }

  if (mode === 'auto' && currentActivity?.tabId && !activityRegistry[currentActivity.tabId]) {
    currentActivity = null;
    lastActivity = null;
  }

  persistActivityRegistry();
}

function refreshOpenTabs() {
  chrome.tabs.query({}, (tabs) => {
    if (chrome.runtime.lastError) return;
    const open = new Set(tabs.map(tab => tab.id));
    const missing = Object.keys(activityRegistry).map(Number).filter(id => !open.has(id));
    if (missing.length || (selectedTabId !== null && !open.has(selectedTabId)) ||
        (currentActivity?.tabId != null && !open.has(currentActivity.tabId))) {
      for (const id of missing) delete activityRegistry[id];
      if (!open.has(selectedTabId)) selectedTabId = null;
      persistActivityRegistry();
      if (mode === 'auto' && isEnabled) applyBestActivity();
      else refreshInventory();
    }
    for (const tab of tabs) {
      if (withExtraSites && extraRule(tab)) { scanExtra(tab); continue; }
      if (activityRegistry[tab.id]?.extraOrigin) removeExtra(tab.id);
      if (!tab.id || !isUrlSupported(tab.url)) continue;
      ensureTabDetector(tab);
    }
  });
}

function ensureTabDetector(tab) {
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { action: 'detectActivity' }, () => {
    const error = chrome.runtime.lastError;
    if (!error || closedTabs.has(tab.id)) return;

    if (!/Receiving end does not exist/i.test(error.message || '')) {
      log('debug', 'Tab refresh failed', { tabId: tab.id, error: error.message });
      return;
    }

    injectTabDetector(tab);
  });
}

function injectTabDetector(tab) {
  if (!chrome.scripting?.executeScript || !tab?.id) {
    return;
  }

  const files = contentScriptsForUrl(tab.url);
  if (!files.length) return;

  chrome.scripting.executeScript({ target: { tabId: tab.id }, files }, () => {
    const error = chrome.runtime.lastError;
    if (error) {
      if (!/Cannot access|No tab with id|The extensions gallery/i.test(error.message || '')) {
        log('debug', 'Content script injection skipped', { tabId: tab.id, error: error.message });
      }
      return;
    }
    requestTabActivity(tab.id);
  });
}

function contentScriptsForUrl(url = '') {
  return CONTENT_SCRIPT_FILES[siteForUrl(url)] || CONTENT_SCRIPT_FILES.generic;
}

function requestTabActivity(tabId) {
  chrome.tabs.sendMessage(tabId, { action: 'detectActivity' }, () => {
    const error = chrome.runtime.lastError;
    if (error && !/Receiving end does not exist/i.test(error.message || '')) {
      log('debug', 'Tab refresh failed', { tabId, error: error.message });
    }
  });
}

function syncActiveTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    activeTabId = Number.isFinite(tab?.id) ? tab.id : null;
    markActiveActivity();
    if (activeTabId !== null) {
      requestTabActivity(activeTabId);
    }
  });
}

// Match host boundaries, never site names in page paths or query strings.
function siteForUrl(value) {
  let url;
  try { url = new URL(value); } catch { return ''; }
  if (url.protocol !== 'https:') return '';
  const host = url.hostname.replace(/^www\./, '');
  const aliases = {
    'music.youtube.com': 'youtubemusic', 'meet.google.com': 'meet', 'docs.google.com': 'googledocs',
    'tv.apple.com': 'appletv', 'music.apple.com': 'applemusic', 'open.spotify.com': 'spotify',
    'vscode.dev': 'vscode', 'github.dev': 'vscode', 'linear.app': 'linear', 'notion.so': 'notion',
    'x.com': 'twitter', 'store.steampowered.com': 'steam', 'steamcommunity.com': 'steam',
    'skribbl.io': 'skribbl', 'twitch.tv': 'twitch', 'en.wikipedia.org': 'wikipedia',
    'coursera.org': 'coursera', 'khanacademy.org': 'khanacademy', 'lichess.org': 'lichess'
  };
  if (Object.hasOwn(aliases, host)) return aliases[host];
  if (host === 'atlassian.net' || host.endsWith('.atlassian.net')) return 'jira';
  if (host.endsWith('.bandcamp.com')) return 'bandcamp';
  if (host === 'amazon.com' && url.pathname.startsWith('/gp/video/')) return 'primevideo';
  const standard = ['youtube', 'netflix', 'hotstar', 'crunchyroll', 'spotify', 'discord', 'github',
    'chatgpt', 'google', 'primevideo', 'hulu', 'disneyplus', 'soundcloud', 'bandcamp', 'figma',
    'canva', 'udemy', 'leetcode', 'reddit', 'twitter', 'instagram', 'linkedin', 'chess', 'geoguessr'];
  return standard.find(site => host === site + '.com') || '';
}

function isUrlSupported(url = '') {
  return !isBlockedDomain(url) && settings.enabledSites.includes(siteForUrl(url));
}

function isSiteEnabled(activity, url = '') {
  if (activity?.extraOrigin) return withExtraSites && permitExtra(activity);
  return url ? isUrlSupported(url) : settings.enabledSites.includes(siteKeyForActivity(activity));
}

function siteKeyForActivity(activity = {}) {
  return siteForUrl(activity.sourceUrl || activity.url) || activity.largeImageKey ||
    String(activity.platform || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function validArtwork(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      url.href.length <= 300 && !/\.svg$/i.test(url.pathname);
  } catch { return false; }
}

function isBlockedDomain(url = '') {
  if (!settings.blockedDomains?.length) return false;
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = String(url).toLowerCase();
  }
  return settings.blockedDomains.some(domain => hostname.includes(domain));
}

function getRuleBlockReason(activity) {
  if (settings.privacyMode === 'private') {
    return 'private-mode';
  }

  if (isBlockedDomain(activity.sourceUrl || activity.url || '')) {
    return 'blocked-domain';
  }

  if (activity.extraOrigin && (!withExtraSites || !permitExtra(activity))) return 'not-allowed';
  const siteKey = siteKeyForActivity(activity);
  if (settings.siteRules?.some(rule => rule.name === siteKey && rule.privacy === 'block')) return 'site-blocked';
  if (settings.requirePlayingSites.includes(siteKey) && activity.isPlaying === false) {
    return 'not-playing';
  }

  if (settings.pauseDuringMeetings && ['meet', 'googlemeet'].includes(siteKey)) {
    return 'meeting-paused';
  }

  return '';
}

function privacyTransformActivity(activity) {
  if (!activity || settings.privacyMode === 'private') return null;

  if (activity.extraOrigin) {
    if (!withExtraSites || !permitExtra(activity)) return null;
    if (settings.privacyMode === 'platform') return {
      id:activity.id, tabId:activity.tabId, extraOrigin:activity.extraOrigin, platform:activity.platform,
      details:activity.platform, tabTitle:activity.platform, state:'Browsing', largeImageKey:'browsing',
      lastSeen:activity.lastSeen, isActiveTab:activity.isActiveTab
    };
    return activity;
  }
  const rule = settings.siteRules?.find(item => item.name === siteKeyForActivity(activity));
  if (rule?.privacy === 'block') return null;
  const icon = validArtwork(rule?.icon) ? rule.icon : '';
  if (settings.privacyMode !== 'platform' && rule?.privacy !== 'name') {
    if (activity.tabId == null) return activity;
    const thumbnailUrl = icon || (!settings.logosOnly && validArtwork(activity.thumbnailUrl) ? activity.thumbnailUrl : '');
    if (rule?.profile?.trim()) {
      return { id: activity.id, tabId: activity.tabId, platform: activity.platform,
        details: rule.profile.trim().slice(0, 100), state: activity.platform, tabTitle: activity.platform,
        largeImageKey: siteKeyForActivity(activity), thumbnailUrl: icon, lastSeen: activity.lastSeen,
        isActiveTab: activity.isActiveTab };
    }
    return { ...activity, thumbnailUrl };
  }

  const platform = activity.platform || 'Browser';
  const action = activity.isPlaying === false ? 'Paused on' : actionForPlatform(platform);
  return {
    id: activity.id,
    tabId: activity.tabId,
    platform,
    largeImageKey: siteKeyForActivity(activity),
    largeImageText: platform,
    thumbnailUrl: icon,
    lastSeen: activity.lastSeen,
    isActiveTab: activity.isActiveTab,
    details: `${action} ${platform}`,
    state: 'Private mode',
    tabTitle: platform
  };
}

function actionForPlatform(platform = '') {
  const key = platform.toLowerCase();
  if (/spotify|soundcloud|music|bandcamp/.test(key)) return 'Listening on';
  if (/youtube|netflix|prime|hulu|disney|apple tv|hotstar|crunchyroll|twitch/.test(key)) return 'Watching';
  if (/github|vscode|linear|jira/.test(key)) return 'Working in';
  if (/wikipedia|coursera|udemy|khan|leetcode|docs|notion/.test(key)) return 'Reading';
  return 'Using';
}

// Update Discord status
async function updateDiscordStatus(activity, explicit = false) {
  const epoch = selectionEpoch;
  if (!isEnabled) {
    return;
  }

  const displayActivity = privacyTransformActivity(activity);
  if (!displayActivity) {
    currentActivity = null;
    await clearDiscordStatus();
    return;
  }

  try {
    let serverUrl = settings.serverUrl;
    const activityChanged = JSON.stringify(displayActivity) !== JSON.stringify(lastActivity);
    log('info', 'Updating Discord status', {
      platform: displayActivity.platform,
      details: displayActivity.details,
      state: displayActivity.state,
      serverUrl
    });

    let response = await reportActivitiesToBackend(serverUrl, displayActivity, explicit);

    if (!response.ok && epoch === selectionEpoch) {
      const discovered = await discoverBackendServer();
      if (epoch === selectionEpoch && discovered && discovered.serverUrl !== serverUrl) {
        serverUrl = discovered.serverUrl;
        response = await reportActivitiesToBackend(serverUrl, displayActivity, explicit);
      }
    }

    if (!response.ok) {
      chrome.storage.local.set({
        backendStatus: 'connected',
        discordRpcStatus: response.status === 503 ? 'disconnected' : 'unknown'
      });
      log('warn', 'Backend rejected activity update', { status: response.status, serverUrl });
      if (explicit) {
        const detail = await response.json().catch(() => ({}));
        throw Object.assign(new Error(detail.message || 'Could not publish. Check the companion and reconnect Discord.'), {rejected:true});
      }
      return;
    }

    if (epoch !== selectionEpoch || currentActivity !== activity) return true;
    chrome.storage.local.set({ currentActivity: displayActivity });
    if (activityChanged) {
      lastActivity = displayActivity;
    }
    chrome.storage.local.set({ backendStatus: 'connected', discordRpcStatus: 'connected' });
    log('info', 'Activity sent successfully', { serverUrl });
    return true;
  } catch (error) {
    if (error.rejected) throw error;
    chrome.storage.local.set({ backendStatus: 'unreachable' });
    log('warn', 'Backend not reachable', { error: error.message });
    if (explicit) throw error;
  }
}

function sendActivityToBackend(serverUrl, activity) {
  return fetch(`${serverUrl}/api/update-activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalizeActivityForBackend(activity))
  });
}

// Discord advances timestamps on its own. Compare the playback origin rather than
// sending another SET_ACTIVITY for each timer tick or duplicate detector response.
function reportIdentity(serverUrl, body) {
  const starts = [];
  const activities = body.activities.map(({lastSeen, mediaCurrentTime, ...item}) => {
    starts.push(item.isPlaying && Number.isFinite(mediaCurrentTime)
      ? lastSeen - mediaCurrentTime * 1000 : null);
    if (!item.isPlaying && Number.isFinite(mediaCurrentTime)) item.mediaCurrentTime = Math.floor(mediaCurrentTime);
    return item;
  });
  return { key: JSON.stringify([serverUrl, {...body, activities}]), starts };
}

function sameReport(a, b) {
  return a?.key === b.key && a.starts.every((at, i) =>
    at === b.starts[i] || (at !== null && b.starts[i] !== null && Math.abs(at - b.starts[i]) < 1800));
}

// While a custom status or desktop app is pinned, keep the selector live
// without asking the companion to publish any of the browser candidates.
function refreshInventory() {
  if (!isEnabled || mode !== 'manual' || settings.privacyMode === 'private') return;
  reportActivitiesToBackend(settings.serverUrl, null).catch(() => {});
}

async function reportActivitiesToBackend(serverUrl, fallbackActivity, explicit = false) {
  const activities = registryToArray()
    .filter(item => !getRuleBlockReason(item) && isSiteEnabled(item, item.sourceUrl || item.url))
    .map(privacyTransformActivity)
    .filter(Boolean)
    .map(normalizeActivityForBackend);
  if (fallbackActivity && !activities.some(activity => activity.id === (fallbackActivity.id || `tab:${fallbackActivity.tabId}`))) {
    activities.unshift(normalizeActivityForBackend(fallbackActivity));
  }

  const selectedActivity = selectedTabId !== null ? activityRegistry[selectedTabId] : null;
  const fallbackId = fallbackActivity
    ? normalizeActivityForBackend(fallbackActivity).id
    : null;
  const body = {
    activities,
    selectionIntent: !fallbackActivity ? 'inventory' : explicit ? 'choose' : 'follow',
    preferredActivityId: fallbackId,
    selectedActivityId: selectedActivity?.id
      || (selectedTabId !== null ? `tab:${selectedTabId}` : null)
      || (mode === 'manual' && !companionManualModeActive ? fallbackId : null),
    autoPickMode
  };

  const identity = reportIdentity(serverUrl, body);
  const automatic = !fallbackActivity || (mode === 'auto' && fallbackActivity.tabId != null);
  if (automatic && sameReport(lastReport, identity) && Date.now() - lastReport.sent < 45000) {
    return lastReport.pending;
  }
  const generation = ++reportGeneration;
  const pending = enqueueWrite(() => postReport(serverUrl, body, fallbackActivity));
  lastReport = automatic ? { ...identity, sent: Date.now(), pending } : null;
  try {
    const response = await pending;
    if (!response.ok && generation === reportGeneration) invalidateReport();
    return response;
  } catch (error) {
    if (generation === reportGeneration) invalidateReport();
    throw error;
  }
}

async function postReport(serverUrl, body, fallbackActivity) {
  const route = body.selectionIntent === 'inventory' ? 'browser-inventory' : 'report-activities';
  const response = await fetch(`${serverUrl}/api/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000), body: JSON.stringify(body)
  });

  if (response.status === 404 && fallbackActivity) {
    return sendActivityToBackend(serverUrl, fallbackActivity);
  }

  return response;
}

function normalizeActivityForBackend(activity) {
  if (activity.extraOrigin) {
    const {extraOrigin, ...safe} = activity;
    return {...safe, isActiveTab: activity.tabId === activeTabId};
  }
  const tabId = normalizeTabId(activity?.tabId);
  return {
    ...activity,
    id: activity?.id || (tabId !== null ? `tab:${tabId}` : 'manual'),
    tabId,
    tabTitle: activity?.tabTitle || activity?.details || activity?.platform || 'Activity',
    sourceUrl: activity?.sourceUrl || activity?.url || '',
    isActiveTab: tabId !== null && tabId === activeTabId,
    lastSeen: activity?.lastSeen || Date.now()
  };
}

async function clearDiscordStatus(automatic = false) {
  invalidateReport();
  const generation = reportGeneration;
  try {
    const discovered = await discoverBackendServer();
    const serverUrl = discovered?.serverUrl || settings.serverUrl;

    if (generation !== reportGeneration) return;
    if (automatic && (discovered?.health?.selected_activity_id?.startsWith('manual:') ||
        discovered?.health?.selected_activity_id?.startsWith('system:'))) return;
    await enqueueWrite(() => fetch(`${serverUrl}/api/clear-activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000)
    }));

    if (generation !== reportGeneration) return;
    chrome.storage.local.set({ currentActivity: null });
    lastActivity = null;
    log('info', 'Activity cleared');
  } catch (error) {
    if (generation !== reportGeneration) return;
    chrome.storage.local.set({ currentActivity: null });
    log('warn', 'Failed to clear activity', { error: error.message });
  }
}

async function reconnectDiscord() {
  invalidateReport();
  try {
    const server = await discoverBackendServer();
    if (!server) return { ok: false, reason: 'Start Discord Status Companion, then retry.' };
    const response = await fetch(server.serverUrl + '/api/reconnect-rpc', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) return { ok: false, reason: response.status === 404
      ? 'Update the companion to reconnect.' : 'Open Discord desktop and try again.' };
    if (isEnabled && mode === 'auto' && !companionManualModeActive) {
      invalidateReport();
      refreshOpenTabs();
      applyBestActivity();
    }
    return { ok: true };
  } finally {
    await refreshBackendHealth();
  }
}

async function refreshBackendHealth() {
  const epoch = selectionEpoch;
  const generation = reportGeneration;
  try {
    const discovered = await discoverBackendServer();
    if (!discovered) {
      invalidateReport();
      chrome.storage.local.set({ backendStatus: 'unreachable', discordRpcStatus: 'disconnected' });
      log('warn', 'Health check failed', { serverUrl: settings.serverUrl });
      return;
    }

    if (generation !== reportGeneration || epoch !== selectionEpoch || publishing) return;
    if (!discovered.health.last_activity || discovered.health.discord_rpc !== 'connected' || discovered.health.privacy_shield) invalidateReport();
    syncCompanionSelection(discovered.health);

    chrome.storage.local.set({
      backendStatus: 'connected',
      discordRpcStatus: discovered.health.discord_rpc || 'disconnected',
      privacyShield: Boolean(discovered.health.privacy_shield),
      companionVersion: discovered.health.companion_version || null,
      companionExpectedExtensionVersion: discovered.health.expected_extension_version || null,
      extensionVersion: EXTENSION_VERSION
    });
    log('debug', 'Health check passed', {
      serverUrl: discovered.serverUrl,
      discordRpcStatus: discovered.health.discord_rpc || 'disconnected'
    });
  } catch (error) {
    chrome.storage.local.set({
      backendStatus: 'unreachable',
      discordRpcStatus: 'disconnected',
      companionVersion: null,
      companionExpectedExtensionVersion: null,
      extensionVersion: EXTENSION_VERSION
    });
    log('debug', 'Health check could not reach backend', { error: error.message });
  }
}

function syncCompanionSelection(health = {}) {
  const selectedId = typeof health.selected_activity_id === 'string' && health.selected_activity_id.trim()
    ? health.selected_activity_id.trim()
    : null;
  if (!selectedId && health.last_activity?.tabId != null &&
      closedTabs.has(health.last_activity.tabId) && mode === 'auto' && isEnabled) {
    invalidateReport();
    applyBestActivity();
    return;
  }
  const selectedTab = selectedId?.startsWith('tab:')
    ? normalizeTabId(selectedId.slice(4))
    : null;

  if (selectedTab !== null && closedTabs.has(selectedTab)) {
    if (isEnabled && !publishing) applyBestActivity();
    return;
  }
  if (selectedId) {
    const isBrowserTabSelection = selectedId.startsWith('tab:');
    companionManualModeActive = !isBrowserTabSelection;
    mode = isBrowserTabSelection ? 'auto' : 'manual';
    selectedTabId = selectedTab;
    const companionActivity = health.last_activity?.id !== selectedId ? null : isBrowserTabSelection
      ? privacyTransformActivity(activityRegistry[selectedTab] || null)
      : activityFromCompanionSnapshot(health.last_activity);
    currentActivity = companionActivity;
    chrome.storage.local.set({
      mode,
      selectedTabId,
      companionSelectedActivityId: selectedId,
      currentActivity: companionActivity
    });
    return;
  }

  chrome.storage.local.set({ companionSelectedActivityId: null });

  if (selectedTabId !== null) {
    companionManualModeActive = false;
    mode = 'auto';
    selectedTabId = null;
    chrome.storage.local.set({ mode, selectedTabId });
    if (isEnabled) {
      applyBestActivity();
    }
    return;
  }

  if (companionManualModeActive || mode === 'manual') {
    companionManualModeActive = false;
    mode = 'auto';
    selectedTabId = null;
    chrome.storage.local.set({ mode, selectedTabId });
    if (isEnabled) {
      applyBestActivity();
    }
  }
}

function activityFromCompanionSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return null;
  }

  return {
    id: snapshot.id || null,
    tabId: normalizeTabId(snapshot.tabId),
    tabTitle: snapshot.tabTitle || snapshot.details || snapshot.platform || 'Activity',
    platform: snapshot.platform || 'Activity',
    details: snapshot.details || 'Activity',
    state: snapshot.state || 'Active',
    url: snapshot.url || '',
    sourceUrl: snapshot.url || '',
    activityName: snapshot.activityName || '',
    thumbnailUrl: snapshot.thumbnailUrl || '',
    largeImageKey: /^https?:/i.test(snapshot.largeImageKey || '') ? (siteForUrl(snapshot.url || '') || snapshot.platform) : snapshot.largeImageKey || null,
    smallImageKey: snapshot.smallImageKey || null,
    isActiveTab: Boolean(snapshot.isActiveTab),
    lastSeen: Date.now()
  };
}

function log(level, message, details = {}) {
  const normalizedLevel = LOG_LEVELS[level] ? level : 'info';
  const currentLevel = settings?.logLevel || 'info';
  const shouldStore = LOG_LEVELS[normalizedLevel] >= LOG_LEVELS[currentLevel];

  if (shouldStore) {
    const consoleMethod = normalizedLevel === 'error'
      ? 'error'
      : normalizedLevel === 'warn'
        ? 'warn'
        : 'log';
    console[consoleMethod](`[Background] ${message}`, details);
  }

  if (!shouldStore) {
    return;
  }

  const entry = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    timestamp: new Date().toISOString(),
    level: normalizedLevel,
    message,
    details
  };

  chrome.storage.local.get(['activityLogs'], (result) => {
    const logs = Array.isArray(result.activityLogs) ? result.activityLogs : [];
    logs.unshift(entry);
    chrome.storage.local.set({ activityLogs: logs.slice(0, MAX_LOG_ENTRIES) });
  });
}
