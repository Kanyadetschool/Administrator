/* ============================================================
   Kanyadet News Widget — news pop-ups + full News page (no bell icon)
   - Toasts keep cycling in the corner like before (card style)
   - Floating bell icon (bottom-right) opens a dropdown with
     category tabs (All/General/Education/KNEC/MOE/TSC/Guidelines)
     and a settings toggle to pick which categories feed the toasts
     and the dropdown list
   - Read/unread + category prefs persist in localStorage
   ============================================================ */

(function () {
if (window.KANYADET_NEWS_DISABLED === true) return; // host page can opt out entirely

var READ_KEY = 'kanyadetReadNewsHeadlines';
var PREFS_KEY = 'kanyadetNewsCategoryPrefs';
var LAST_VISIT_KEY = 'kanyadetNewsLastVisit';
var SOUND_PREF_KEY = 'kanyadetNewsSoundEnabled';
var TOAST_PREF_KEY = 'kanyadetNewsToastsEnabled';
var CACHE_KEY = 'kanyadetNewsCache';
var CACHE_TTL_MS = 14 * 60 * 1000;   // reuse cached stories for 14 minutes
var REFRESH_MS = 15 * 60 * 1000;     // background refresh while the tab is open
var READ_CAP = 400;                  // max read headlines remembered
var TOAST_VISIBLE_MS = 8000;         // how long a news card stays on screen
var TOAST_GAP_MS = 30000;            // quiet gap between cards
// Optional: URL of ONE pre-merged JSON file (array of {category,title,link,pubDate}, or
// {items:[...]}) produced by a Cloud Function / scheduled job. When set, the widget uses it
// first and only falls back to the many feed requests below if it fails.
var NEWS_AGGREGATE_URL = '';
// Where clicking a pop-up should take people to read more news. On the command center the
// page sets window.KANYADET_NEWS_OPEN itself (switches to its News view). On any OTHER page
// that loads this widget, set this to the command center's News page, e.g.
// 'https://<command-center-host>/index.html#news'. If neither is available, a click just
// opens the story itself.
var NEWS_PAGE_URL = '';
var SAVED_KEY = 'kanyadetNewsSaved';
var KNOWN_CATS_KEY = 'kanyadetNewsKnownCategories';
var CATEGORY_PRIORITY = ['Education', 'MOE', 'TSC', 'General', 'Politics', 'KNEC', 'Guidelines', 'Health', 'Business', 'Technology', 'Sports', 'World'];

var GN = '&hl=en-KE&gl=KE&ceid=KE:en';
var GN_SEARCH = 'https://news.google.com/rss/search?q=';
var GN_TOPIC = 'https://news.google.com/rss/headlines/section/topic/';
var NEWS_FEEDS = [
  { category: 'General',    url: 'https://news.google.com/rss?hl=en-KE&gl=KE&ceid=KE:en', limit: 6 },
  /* Education — several angles so the category stays fresh */
  { category: 'Education',  url: GN_SEARCH + 'education+Kenya' + GN, limit: 4 },
  { category: 'Education',  url: GN_SEARCH + 'CBC+OR+%22Junior+School%22+Kenya+curriculum' + GN, limit: 4 },
  { category: 'Education',  url: GN_SEARCH + 'KCSE+OR+KPSEA+OR+KCPE+Kenya' + GN, limit: 4 },
  { category: 'Education',  url: GN_SEARCH + 'HELB+OR+university+funding+Kenya' + GN, limit: 3 },
  { category: 'Education',  url: GN_SEARCH + 'school+capitation+OR+%22school+fees%22+Kenya' + GN, limit: 3 },
  { category: 'KNEC',       url: GN_SEARCH + 'KNEC' + GN, limit: 4 },
  { category: 'MOE',        url: GN_SEARCH + '%22Ministry+of+Education%22+Kenya' + GN, limit: 4 },
  { category: 'TSC',        url: GN_SEARCH + 'TSC+Kenya+teachers' + GN, limit: 4 },
  { category: 'TSC',        url: GN_SEARCH + 'teachers+promotion+OR+transfer+OR+recruitment+TSC' + GN, limit: 3 },
  /* Politics */
  { category: 'Politics',   url: GN_SEARCH + 'Kenya+politics' + GN, limit: 4 },
  { category: 'Politics',   url: GN_SEARCH + '%22National+Assembly%22+OR+Parliament+OR+Senate+Kenya' + GN, limit: 3 },
  { category: 'Politics',   url: GN_SEARCH + 'Kenya+government+policy+%22State+House%22' + GN, limit: 3 },
  { category: 'Politics',   url: GN_SEARCH + 'county+governors+OR+%22county+government%22+Kenya' + GN, limit: 3 },
  /* More topics */
  { category: 'Health',     url: GN_TOPIC + 'HEALTH?hl=en-KE&gl=KE&ceid=KE:en', limit: 4 },
  { category: 'Business',   url: GN_TOPIC + 'BUSINESS?hl=en-KE&gl=KE&ceid=KE:en', limit: 4 },
  { category: 'Technology', url: GN_TOPIC + 'TECHNOLOGY?hl=en-KE&gl=KE&ceid=KE:en', limit: 4 },
  { category: 'Sports',     url: GN_TOPIC + 'SPORTS?hl=en-KE&gl=KE&ceid=KE:en', limit: 4 },
  { category: 'World',      url: GN_TOPIC + 'WORLD?hl=en-KE&gl=KE&ceid=KE:en', limit: 4 }
];

// Static fallback — used only if every live fetch fails
var FALLBACK_ITEMS = [
  { category: 'General', title: 'Thanks for being part of the Kanyadet Community! Your support matters.', link: null, pubDate: null },
  { category: 'General', title: 'Check the library for the latest new arrivals.', link: null, pubDate: null },
  { category: 'General', title: 'See the notice board for the current lunch menu.', link: null, pubDate: null },
  { category: 'General', title: 'Congratulations to our recent competition winners!', link: null, pubDate: null },
  { category: 'General', title: 'Check the website for the latest exam schedule.', link: null, pubDate: null }
];

/* ---------- icon set (inline SVG, no external font dependency) ---------- */
var ICONS = {
  bell: '<path d="M12 2a6 6 0 0 0-6 6v3.09c0 .4-.16.78-.44 1.06L4 14h16l-1.56-1.85A1.5 1.5 0 0 1 18 11.09V8a6 6 0 0 0-6-6z"/><path d="M9.5 18a2.5 2.5 0 0 0 5 0"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z"/><path d="M20 18H6.5a2.5 2.5 0 0 0 0 5H20"/>',
  trophy: '<path d="M8 4h8v4a4 4 0 0 1-8 0V4z"/><path d="M5 5H3v2a4 4 0 0 0 4 4"/><path d="M19 5h2v2a4 4 0 0 1-4 4"/><path d="M10 15h4v3h-4z"/><path d="M8 21h8"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  flag: '<path d="M4 21V4a1 1 0 0 1 1-1h12l-2 5 2 5H6a1 1 0 0 0-1 1v7"/>',
  megaphone: '<path d="M3 11v2a2 2 0 0 0 2 2h1l3 5h2l-1-5h4l6 4V6l-6 4H5a2 2 0 0 0-2 1z"/>',
  landmark: '<path d="M3 21h18"/><path d="M5 21V10"/><path d="M9 21V10"/><path d="M15 21V10"/><path d="M19 21V10"/><path d="M2 10l10-6 10 6"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4V3z"/>',
  document: '<path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5"/><path d="M9 13h6M9 17h6"/>',
  heart: '<path d="M12 21s-7-4.35-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.65-9.5 9-9.5 9z"/>',
  trending: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c4 3 4 9.8 0 12.8M18.4 5.6c-4 3-4 9.8 0 12.8"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>'
};

var CATEGORY_ICON = {
  General: 'megaphone',
  Education: 'book',
  KNEC: 'calendar',
  MOE: 'flag',
  TSC: 'trophy',
  Politics: 'landmark',
  Guidelines: 'document',
  Health: 'heart',
  Business: 'trending',
  Technology: 'chip',
  Sports: 'ball',
  World: 'globe'
};

// Rotates the same blue/teal/gold accents used throughout the site's
// notices across categories, so the list reads with a bit of variety
// instead of one flat color.
var CATEGORY_ACCENT = {
  General: 'gold',
  Education: 'blue',
  KNEC: 'teal',
  MOE: 'blue',
  TSC: 'gold',
  Politics: 'teal',
  Guidelines: 'gold',
  Health: 'teal',
  Business: 'gold',
  Technology: 'blue',
  Sports: 'teal',
  World: 'blue'
};

function iconSvg(name) {
  var paths = ICONS[name] || ICONS.bell;
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
}

/* ---------- link safety + item normalising ---------- */
function safeLink(link) {
  if (!link) return null;
  try {
    var u = new URL(String(link), location.href);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.toString() : null;
  } catch (e) { return null; }
}

function cleanItem(raw) {
  if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) return null;
  return {
    category: String(raw.category || 'General'),
    title: raw.title.trim(),
    link: safeLink(raw.link),
    pubDate: raw.pubDate || null
  };
}

/* ---------- read tracking ---------- */
function getReadHeadlines() {
  try { return JSON.parse(localStorage.getItem(READ_KEY)) || []; }
  catch (e) { return []; }
}

function markHeadlineRead(title) {
  var read = getReadHeadlines();
  if (read.indexOf(title) === -1) {
    read.push(title);
    if (read.length > READ_CAP) read = read.slice(-READ_CAP); // keep storage bounded
    try { localStorage.setItem(READ_KEY, JSON.stringify(read)); } catch (e) {}
  }
}

function isRead(title) {
  return getReadHeadlines().indexOf(title) !== -1;
}

/* ---------- saved/bookmarked headlines ----------
   Whole stories are saved (not just titles) so they stay available in the Saved tab
   after they drop out of the live feeds. Older title-only entries are still read and
   upgraded as soon as the same story shows up in the feeds again. */
function getSavedItems() {
  try {
    var raw = JSON.parse(localStorage.getItem(SAVED_KEY)) || [];
    return raw.map(function (e) {
      if (typeof e === 'string') return { category: 'General', title: e, link: null, pubDate: null, legacy: true };
      return cleanItem(e);
    }).filter(Boolean);
  } catch (e) { return []; }
}

function writeSaved(list) {
  var out = list.map(function (e) {
    return e.legacy ? e.title : { category: e.category, title: e.title, link: e.link, pubDate: e.pubDate };
  });
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(out)); } catch (e) {}
}

function getSavedHeadlines() {
  return getSavedItems().map(function (i) { return i.title; });
}

function isSaved(title) {
  return getSavedHeadlines().indexOf(title) !== -1;
}

function toggleSaved(item) {
  var saved = getSavedItems();
  var idx = -1;
  saved.forEach(function (s, i) { if (s.title === item.title) idx = i; });
  if (idx === -1) {
    saved.push({ category: item.category, title: item.title, link: item.link, pubDate: item.pubDate });
  } else {
    saved.splice(idx, 1);
  }
  writeSaved(saved);
}

function hydrateSaved(items) {
  var saved = getSavedItems();
  var changed = false;
  saved = saved.map(function (s) {
    if (!s.legacy) return s;
    for (var i = 0; i < items.length; i++) {
      if (items[i].title === s.title) {
        changed = true;
        return { category: items[i].category, title: items[i].title, link: items[i].link, pubDate: items[i].pubDate };
      }
    }
    return s;
  });
  if (changed) writeSaved(saved);
}

/* ---------- last-visit tracking (for the "new since last visit" divider) ---------- */
function getLastVisitTimestamp() {
  var stored = parseInt(localStorage.getItem(LAST_VISIT_KEY), 10);
  return isNaN(stored) ? 0 : stored;
}

function updateLastVisitTimestamp() {
  try { localStorage.setItem(LAST_VISIT_KEY, String(Date.now())); } catch (e) {}
}

function countNewUnreadSince(items, boundary) {
  return items.filter(function (item) {
    if (isRead(item.title)) return false;
    var t = item.pubDate ? new Date(item.pubDate).getTime() : 0;
    return t > boundary;
  }).length;
}

/* ---------- sound/vibration alert on new unread ---------- */
function isSoundEnabled() {
  return localStorage.getItem(SOUND_PREF_KEY) === '1';
}

function setSoundEnabled(on) {
  try { localStorage.setItem(SOUND_PREF_KEY, on ? '1' : '0'); } catch (e) {}
}

function toastsEnabled() {
  if (window.KANYADET_NEWS_TOASTS === false) return false; // host page can switch pop-ups off
  return localStorage.getItem(TOAST_PREF_KEY) !== '0';
}

function setToastsEnabled(on) {
  try { localStorage.setItem(TOAST_PREF_KEY, on ? '1' : '0'); } catch (e) {}
}

function playUnreadAlert() {
  if (!isSoundEnabled()) return;
  try {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      var ctx = new Ctx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    }
  } catch (e) {}
  if (navigator.vibrate) {
    try { navigator.vibrate(120); } catch (e) {}
  }
}

/* Debounces alert triggers so a burst of new items (e.g. several arriving
   from a refresh in quick succession) fires one alert instead of one per
   call. Callers pass how many new items they're reporting; counts pile up
   until the debounce window elapses, then a single alert fires. */
var pendingNewAlertCount = 0;
var alertDebounceTimer = null;
var ALERT_DEBOUNCE_MS = 1500;

function queueUnreadAlert(newCount) {
  if (!newCount) return;
  pendingNewAlertCount += newCount;
  if (alertDebounceTimer) clearTimeout(alertDebounceTimer);
  alertDebounceTimer = setTimeout(function () {
    playUnreadAlert();
    pendingNewAlertCount = 0;
    alertDebounceTimer = null;
  }, ALERT_DEBOUNCE_MS);
}

/* ---------- category selection (which feeds show, shared by toasts + dropdown) ---------- */
function getEnabledCategories() {
  try {
    var stored = JSON.parse(localStorage.getItem(PREFS_KEY));
    if (stored && stored.length) {
      // Categories added since the visitor last saved their choices start enabled
      // (they can untick them); categories they already knew about are left as chosen.
      var known = [];
      try { known = JSON.parse(localStorage.getItem(KNOWN_CATS_KEY)) || []; } catch (e) {}
      var fresh = CATEGORY_PRIORITY.filter(function (c) { return known.indexOf(c) === -1; });
      if (fresh.length) {
        var legacy = !known.length; // first run of this version: everything before it was already "known"
        if (!legacy) stored = stored.concat(fresh.filter(function (c) { return stored.indexOf(c) === -1; }));
        else stored = stored.concat(['Health', 'Business', 'Technology', 'Sports', 'World'].filter(function (c) { return stored.indexOf(c) === -1; }));
        try {
          localStorage.setItem(PREFS_KEY, JSON.stringify(stored));
          localStorage.setItem(KNOWN_CATS_KEY, JSON.stringify(CATEGORY_PRIORITY));
        } catch (e) {}
      }
      return stored;
    }
  } catch (e) {}
  return CATEGORY_PRIORITY.slice();
}

function saveEnabledCategories(list) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(list));
  try { localStorage.setItem(KNOWN_CATS_KEY, JSON.stringify(CATEGORY_PRIORITY)); } catch (e) {}
}

function sortByCategoryPriority(items) {
  return items.slice().sort(function (a, b) {
    return CATEGORY_PRIORITY.indexOf(a.category) - CATEGORY_PRIORITY.indexOf(b.category);
  });
}

/* ---------- helpers ---------- */
function timeAgo(dateStr) {
  if (!dateStr) return 'Just now';
  var diffMs = Date.now() - new Date(dateStr).getTime();
  var mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + 'm ago';
  var hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + 'h ago';
  return Math.floor(hrs / 24) + 'd ago';
}

function sourceFromLink(link) {
  if (!link) return '';
  try { return new URL(link).hostname.replace('www.', ''); }
  catch (e) { return ''; }
}

/* ---------- styles ---------- */
function injectStyles() {
  if (document.getElementById('kanyadet-news-styles')) return;
  var style = document.createElement('style');
  style.id = 'kanyadet-news-styles';
  style.textContent =
    /* Shared tokens — same palette/type system as the security notice
       (wm-security-notice.js): soft white/gold gradient, Fraunces
       headline, Plus Jakarta Sans body, blue/teal/gold accents. */
    ':root{--nw-blue:#2980b9;--nw-blue-dk:#1a5276;--nw-teal:#16a085;--nw-gold:#f39c12;' +
    '--nw-chip:#f3f5f8;--nw-border:rgba(20,30,45,.08);--nw-border-strong:rgba(20,30,45,.14);' +
    '--nw-text:#101c2c;--nw-text2:#5b6472;--nw-text3:#98a0ac;' +
    '--nw-card-shadow:0 20px 48px -16px rgba(30,50,80,.26),0 6px 16px -8px rgba(41,128,185,.14);}' +
    /* news card (top-centre ticker). Prefixed .nw-toast* so it can never clash
       with the host page's own .toast / .toast-* classes. Slides down from above. */
    '.nw-toast{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);z-index:2900;min-height:86px;' +
    'width:max-content;max-width:min(420px,calc(100vw - 24px));box-sizing:border-box;' +
    'background:linear-gradient(160deg,#ffffff,#f8f1e3 130%);' +
    'border-radius:18px;padding:12px 36px 12px 14px;display:flex;align-items:center;gap:12px;' +
    'border:1px solid var(--nw-border-strong);box-shadow:var(--nw-card-shadow);' +
    'font-family:"Plus Jakarta Sans",-apple-system,sans-serif;' +
    'opacity:0;pointer-events:none;transform:translate(-50%,calc(-100% - 40px));' +
    'transition:transform .6s cubic-bezier(.22,1,.36,1),opacity .45s ease;cursor:default;overflow:hidden;will-change:transform,opacity;}' +
    '.nw-toast::before{content:"";position:absolute;top:0;left:0;right:0;height:4px;' +
    'background:linear-gradient(90deg,var(--nw-blue),var(--nw-teal) 55%,var(--nw-gold));}' +
    '.nw-toast.clickable{cursor:pointer;}' +
    '.nw-toast.nw-toast-enter{opacity:1;pointer-events:auto;transform:translate(-50%,0);}' +
    '@media (prefers-reduced-motion:reduce){.nw-toast{transition:opacity .2s ease;transform:translate(-50%,0);}}' +
    '.nw-toast-icon{width:38px;height:38px;border-radius:50%;' +
    'background:linear-gradient(135deg,var(--nw-blue),var(--nw-blue-dk));' +
    'display:flex;align-items:center;justify-content:center;flex-shrink:0;color:#fff;}' +
    '.nw-toast-text{flex:1;min-width:0;}' +
    '.nw-toast-title{font-weight:700;font-size:13.5px;margin:0;color:var(--nw-text);' +
    'line-height:1.35;font-family:"Plus Jakarta Sans",-apple-system,sans-serif;}' +
    '.nw-toast-time{font-size:11.5px;color:var(--nw-text3);margin:2px 0 0;font-family:"Plus Jakarta Sans",-apple-system,sans-serif;}' +
    '.nw-toast-close{position:absolute;top:8px;right:8px;width:24px;height:24px;border:none;border-radius:50%;background:transparent;color:var(--nw-text3);font-size:18px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;}' +
    '.nw-toast-close:hover,.nw-toast-close:focus-visible{background:var(--nw-chip);color:var(--nw-text);outline:none;}' +
    /* bell icon + dropdown — same soft gradient card as the notice */
    '.news-tab:focus-visible, .news-settings-btn:focus-visible, .news-mark-all:focus-visible { outline: 3px solid var(--nw-gold); outline-offset: 2px; }' +
    '.news-empty { margin: 18px 6px; text-align: center; font-size: 12.5px; color: var(--nw-text2); line-height: 1.5; }' +
    '.news-page-panel { position: relative; display: flex; flex-direction: column; overflow: hidden; background: linear-gradient(160deg,#ffffff,#f8f1e3 130%); color: var(--nw-text); border-radius: 22px; box-shadow: var(--nw-card-shadow); border: 1px solid var(--nw-border-strong); font-family: "Plus Jakarta Sans", -apple-system, sans-serif; }' +
    '.news-page-panel::before { content: ""; display: block; height: 4px; flex-shrink: 0; background: linear-gradient(90deg,var(--nw-blue),var(--nw-teal) 55%,var(--nw-gold)); }' +
    '.news-page-panel .news-list { display: grid; grid-template-columns: repeat(auto-fill,minmax(300px,1fr)); gap: 10px; padding: 16px 18px 22px; align-content: start; }' +
    '.news-page-panel .news-item { margin-bottom: 0; }' +
    '.news-page-panel .news-divider, .news-page-panel .news-empty { grid-column: 1 / -1; }' +
    '.news-search { margin: 14px 18px 0; width: calc(100% - 36px); box-sizing: border-box; padding: 9px 14px; border-radius: 999px; border: 1px solid var(--nw-border-strong); background: #fff; color: var(--nw-text); font: inherit; font-size: 13px; }' +
    '.news-search:focus { outline: 3px solid rgba(41,128,185,.25); border-color: var(--nw-blue); }' +
    '.news-panel-head { display: flex; justify-content: space-between; align-items: center; padding: 16px 18px 14px; background: transparent; border-bottom: 1px solid var(--nw-border); }' +
    '.news-panel-head h4 { color: var(--nw-text); font-size: 17px; font-weight: 600; margin: 0; font-family: "Fraunces", serif; letter-spacing: -.2px; }' +
    '.news-mark-all { color: var(--nw-blue); font-size: 11.5px; font-weight: 600; cursor: pointer; text-decoration: none; }' +
    '.news-mark-all:hover { text-decoration: underline; }' +
    '.news-settings-btn { background: var(--nw-chip); border: 1px solid var(--nw-border); color: var(--nw-blue-dk); font-size: 11px; font-weight: 700; cursor: pointer; padding: 5px 11px; border-radius: 999px; }' +
    '.news-settings-panel { display: none; padding: 12px 18px 8px; background: transparent; border-bottom: 1px solid var(--nw-border); }' +
    '.news-settings-panel.open { display: block; }' +
    '.news-settings-panel label { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--nw-text2); padding: 5px 0; cursor: pointer; }' +
    '.news-settings-panel input { accent-color: var(--nw-blue); }' +
    '.news-tabs { display: flex; gap: 6px; flex-wrap: wrap; padding: 12px 18px 0; background: transparent; }' +
    '.news-tab { background: #fff; color: var(--nw-text2); border: 1px solid var(--nw-border); padding: 4px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 600; cursor: pointer; }' +
    '.news-tab.active { background: linear-gradient(135deg,var(--nw-blue),var(--nw-blue-dk)); color: #fff; border-color: transparent; font-weight: 700; }' +
    '.news-list { overflow-y: auto; padding: 12px 14px 16px; flex: 1; background: transparent; }' +
    '.news-item { position: relative; display: flex; align-items: center; gap: 10px; padding: 10px 13px; margin-bottom: 8px; border-radius: 14px; background: var(--nw-chip); color: var(--nw-text); text-decoration: none; border: 1px solid var(--nw-border); transition: border-color .15s ease, background .15s ease; }' +
    '.news-item:hover { border-color: var(--nw-border-strong); background: #eef1f4; }' +
    '.news-item.unread { background: #fff; border-color: rgba(41,128,185,.22); }' +
    '.news-item.unread::after { content: ""; position: absolute; top: 12px; right: 12px; width: 7px; height: 7px; border-radius: 50%; background: var(--nw-blue); flex-shrink: 0; }' +
    '.news-thumb { width: 34px; height: 34px; border-radius: 50%; background: rgba(41,128,185,.14); display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--nw-blue); }' +
    '.news-thumb-teal { background: rgba(22,160,133,.15); color: var(--nw-teal); }' +
    '.news-thumb-gold { background: rgba(243,156,18,.16); color: var(--nw-gold); }' +
    '.news-item-text { flex: 1; min-width: 0; }' +
    '.news-item-title { font-size: 12.5px; font-weight: 600; line-height: 1.35; margin: 0; color: var(--nw-text); }' +
    '.news-source { display: block; font-size: 10.5px; color: var(--nw-text3); margin-top: 3px; }' +
    '.news-divider { position: relative; text-align: center; margin: 12px 0 10px; }' +
    '.news-divider::before { content: ""; position: absolute; top: 50%; left: 0; right: 0; height: 1px; background: var(--nw-border); }' +
    '.news-divider span { position: relative; background: #fbf7ee; padding: 0 8px; font-size: 10px; font-weight: 800; color: var(--nw-blue-dk); text-transform: uppercase; letter-spacing: .1em; font-family: "Plus Jakarta Sans", sans-serif; }' +
    '.news-sound-toggle { border-top: 1px solid var(--nw-border); margin-top: 4px; padding-top: 8px !important; }' +
    '.news-pin { background: none; border: none; padding: 4px; margin: 0; flex-shrink: 0; color: var(--nw-text3); cursor: pointer; display: flex; align-items: center; justify-content: center; }' +
    '.news-pin.pinned { color: var(--nw-gold); }';
  document.head.appendChild(style);
}

/* ---------- KNEC official pages (plain HTML, not RSS — scraped client-side) ----------
   These knec.ac.ke pages don't expose feeds, so each is fetched through a CORS proxy (KNEC's
   server sends no Access-Control-Allow-Origin header, so a direct browser fetch always fails —
   we go straight to the proxy instead of wasting a doomed request) and parsed the same way:
   KNEC's theme prefixes each item with a label ("News", "Guidelines", ...) and ends it with a
   "Read more" link — we strip both to get the title. Neither page publishes dates, so these
   items carry pubDate:null like the static fallback items do — no time badge shown, intentional. */
var KNEC_PAGES = [
  { url: 'https://www.knec.ac.ke/news-2/', category: 'KNEC', label: 'News' },
  { url: 'https://www.knec.ac.ke/category/guidelines/', category: 'Guidelines', label: 'Guidelines' }
];
var KNEC_ORIGIN = 'https://www.knec.ac.ke/';
var KNEC_CORS_PROXIES = [
  'https://api.allorigins.win/raw?url=',
  'https://corsproxy.io/?url='
];
var KNEC_ITEM_LIMIT = 8;

function fetchKnecHtml(url) {
  return fetch(url, { cache: 'no-store' }).then(function (res) {
    if (!res.ok) throw new Error('bad status');
    return res.text();
  });
}

function parseKnecHtml(html, category, label) {
  var doc = new DOMParser().parseFromString(html, 'text/html');
  var items = [];
  var seen = {};

  var links = Array.prototype.slice.call(doc.querySelectorAll('a'));
  links.forEach(function (a) {
    var text = (a.textContent || '').trim().toLowerCase();
    if (text.indexOf('read more') !== 0) return; // KNEC's own "Read more" link text

    var href = a.getAttribute('href');
    if (!href) return;
    try { href = new URL(href, KNEC_ORIGIN).toString(); } catch (e) { return; }
    href = safeLink(href);
    if (!href) return;

    var title = extractKnecTitle(a, label);
    if (!title || seen[title]) return;
    seen[title] = true;
    items.push({ category: category, title: title, link: href, pubDate: null });
  });

  return items.slice(0, KNEC_ITEM_LIMIT);
}

// Walks up from a "Read more" link to the smallest ancestor whose text, once the
// leading category label and trailing "Read more" are stripped, looks like a real title.
function extractKnecTitle(anchor, label) {
  var labelPattern = new RegExp('^\\s*' + label + '\\s+', 'i');
  var containerSelectors = ['li', 'article', '.post', '.entry', 'div'];
  for (var i = 0; i < containerSelectors.length; i++) {
    var container = anchor.closest(containerSelectors[i]);
    if (!container) continue;
    var text = (container.textContent || '')
      .replace(labelPattern, '')
      .replace(/\s*Read more.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length > 5 && text.length < 200) return text;
  }
  return null;
}

// Tries each CORS proxy in turn (rather than a direct fetch, which KNEC's server always
// rejects) so one proxy being down or rate-limited doesn't take the whole category out.
function fetchViaProxies(url, proxies) {
  if (!proxies.length) return Promise.reject(new Error('all proxies failed'));
  var proxied = proxies[0] + encodeURIComponent(url) + '&_=' + Date.now();
  return fetchKnecHtml(proxied).catch(function () {
    return fetchViaProxies(url, proxies.slice(1));
  });
}

function fetchKnecPage(page) {
  return fetchViaProxies(page.url, KNEC_CORS_PROXIES)
    .then(function (html) { return parseKnecHtml(html, page.category, page.label); })
    .catch(function () { return []; });
}

function fetchAllKnecPages() {
  return Promise.all(KNEC_PAGES.map(fetchKnecPage)).then(function (results) {
    return results.reduce(function (all, items) { return all.concat(items); }, []);
  });
}

function fetchAllNews() {
  if (!NEWS_AGGREGATE_URL) return fetchAllNewsFromFeeds();
  return fetch(NEWS_AGGREGATE_URL, { cache: 'no-store' })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var list = ((Array.isArray(data) ? data : data && data.items) || []).map(cleanItem).filter(Boolean);
      if (!list.length) throw new Error('empty');
      return list;
    })
    .catch(function () { return fetchAllNewsFromFeeds(); });
}

function fetchAllNewsFromFeeds() {
  var fetches = NEWS_FEEDS.map(function (feed) {
    var apiUrl = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feed.url);
    return fetch(apiUrl)
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.status === 'ok' && data.items && data.items.length) {
          return data.items.slice(0, feed.limit).map(function (item) {
            return cleanItem({
              category: feed.category,
              title: item.title,
              link: item.link,
              pubDate: item.pubDate
            });
          }).filter(Boolean);
        }
        return [];
      })
      .catch(function () { return []; });
  });

  fetches.push(fetchAllKnecPages());

  return Promise.all(fetches).then(function (results) {
    var seen = {};
    var combined = [];
    results.forEach(function (items) {
      items.forEach(function (item) {
        if (!seen[item.title]) {
          seen[item.title] = true;
          combined.push(item);
        }
      });
    });
    return combined.length ? combined : FALLBACK_ITEMS;
  }).catch(function () {
    return FALLBACK_ITEMS;
  });
}

/* ---------- news ticker (top-centre, slides down, cycles continuously) ----------
   Reads the live story list each time, shows newest unread stories first, skips ones
   already read, pauses on hover/focus, can be dismissed, and waits while the tab is hidden. */
var newsItems = [];
var shownThisSession = {};

function itemTimeMs(item) {
  return item.pubDate ? new Date(item.pubDate).getTime() || 0 : 0;
}

function newsPageAvailable() {
  return typeof window.KANYADET_NEWS_OPEN === 'function' || !!NEWS_PAGE_URL;
}

function openNewsPage(item) {
  if (typeof window.KANYADET_NEWS_OPEN === 'function') {
    try { window.KANYADET_NEWS_OPEN(item); return true; } catch (e) {}
  }
  if (NEWS_PAGE_URL) {
    window.location.href = NEWS_PAGE_URL;
    return true;
  }
  return false;
}

function pickToastItem() {
  var enabled = getEnabledCategories();
  var pool = newsItems.filter(function (item) {
    return enabled.indexOf(item.category) !== -1 && !isRead(item.title);
  });
  if (!pool.length) return null;
  pool.sort(function (a, b) {
    return (itemTimeMs(b) - itemTimeMs(a)) ||
      (CATEGORY_PRIORITY.indexOf(a.category) - CATEGORY_PRIORITY.indexOf(b.category));
  });
  var fresh = pool.filter(function (item) { return !shownThisSession[item.title]; });
  if (!fresh.length) { shownThisSession = {}; fresh = pool; } // everything shown once — start a new round
  return fresh[0];
}

function scheduleNextToast(delay) {
  setTimeout(showNextToast, delay);
}

function showNextToast() {
  if (!toastsEnabled()) { scheduleNextToast(60000); return; }
  if (document.hidden) {
    document.addEventListener('visibilitychange', function onVisible() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', onVisible);
      scheduleNextToast(2000);
    });
    return;
  }
  var item = pickToastItem();
  if (!item) { scheduleNextToast(5 * 60000); return; }
  shownThisSession[item.title] = true;

  var el = document.createElement('div');
  var canOpen = !!(item.link || newsPageAvailable());
  el.className = 'nw-toast' + (canOpen ? ' clickable' : '');
  if (newsPageAvailable()) el.title = 'See more news';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML =
    '<div class="nw-toast-icon">' + iconSvg(CATEGORY_ICON[item.category] || 'bell') + '</div>' +
    '<div class="nw-toast-text">' +
      '<p class="nw-toast-title"></p>' +
      '<p class="nw-toast-time"></p>' +
    '</div>' +
    '<button type="button" class="nw-toast-close" aria-label="Dismiss news">\u00d7</button>';
  el.querySelector('.nw-toast-title').textContent = item.title; // safe text insert
  el.querySelector('.nw-toast-time').textContent = timeAgo(item.pubDate);

  var remaining = TOAST_VISIBLE_MS, startedAt = 0, hideTimer = null, closed = false;
  function startHide() {
    startedAt = Date.now();
    hideTimer = setTimeout(close, remaining);
  }
  function pauseHide() {
    if (!hideTimer) return;
    clearTimeout(hideTimer);
    hideTimer = null;
    remaining = Math.max(2000, remaining - (Date.now() - startedAt));
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(hideTimer);
    el.classList.remove('nw-toast-enter'); // slides back up and fades out
    setTimeout(function () {
      el.remove();
      scheduleNextToast(TOAST_GAP_MS);
    }, 700); // exit animation duration
  }

  el.addEventListener('mouseenter', pauseHide);
  el.addEventListener('focusin', pauseHide);
  el.addEventListener('mouseleave', function () { if (!closed && !hideTimer) startHide(); });
  el.addEventListener('focusout', function () { if (!closed && !hideTimer) startHide(); });
  el.querySelector('.nw-toast-close').addEventListener('click', function (event) {
    event.stopPropagation();
    close();
  });
  if (canOpen) {
    el.addEventListener('click', function () {
      if (!openNewsPage(item) && item.link) {
        // No news page to go to: fall back to opening the story itself.
        markHeadlineRead(item.title);
        updateUnreadUI(newsItems);
        window.open(item.link, '_blank', 'noopener');
      }
      close();
    });
  }
  document.body.appendChild(el);

  // Two frames so the browser paints the hidden (off-screen) state first —
  // that is what makes the slide-down transition actually animate.
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      el.classList.add('nw-toast-enter');
      startHide();
    });
  });
}

/* ---------- full News page (mounted into a host page's container) ---------- */
var unreadListeners = [];
var lastUnread = 0;

function buildNewsPanel(container) {
  var panel = document.createElement('div');
  panel.className = 'news-page-panel';
  panel.innerHTML =
    '<div class="news-panel-head"><h4>Latest news</h4>' +
      '<span style="display:flex; align-items:center; gap:12px;">' +
        '<button class="news-settings-btn" type="button" aria-label="Choose categories" aria-expanded="false">Categories</button>' +
        '<span class="news-mark-all" role="button" tabindex="0">Mark all as read</span>' +
      '</span>' +
    '</div>' +
    '<div class="news-settings-panel"></div>' +
    '<input class="news-search" type="search" placeholder="Search headlines\u2026" aria-label="Search headlines">' +
    '<div class="news-tabs" role="tablist" aria-label="News categories"></div>' +
    '<div class="news-list"></div>';
  container.innerHTML = '';
  container.appendChild(panel);
  return panel;
}

var boundaryCaptured = false;
function captureBoundary() {
  if (boundaryCaptured) return;
  boundaryCaptured = true;
  sessionBoundaryValue = getLastVisitTimestamp(); // captured before this visit updates it
}

function mountNewsPage(container) {
  if (!container) return;
  injectStyles();
  captureBoundary();
  var panel = buildNewsPanel(container);
  panelUpdater = renderNewsPanel(newsItems, panel, sessionBoundaryValue);
  updateLastVisitTimestamp();
  refreshNews(false);
}

window.KanyadetNews = {
  mount: mountNewsPage,
  refresh: function (force) { return refreshNews(!!force); },
  getItems: function () { return newsItems.slice(); },
  // cb(unreadCount) runs now and whenever the unread count changes (e.g. for a sidebar badge)
  onUnread: function (cb) {
    if (typeof cb !== 'function') return;
    unreadListeners.push(cb);
    try { cb(lastUnread); } catch (e) {}
  }
};

function renderNewsPanel(items, dropdown, sessionBoundary) {
  var tabsEl = dropdown.querySelector('.news-tabs');
  var listEl = dropdown.querySelector('.news-list');
  var settingsPanel = dropdown.querySelector('.news-settings-panel');
  var settingsBtn = dropdown.querySelector('.news-settings-btn');

  function itemTime(item) {
    return item.pubDate ? new Date(item.pubDate).getTime() : 0;
  }

  var activeFilter = 'All';
  var searchEl = dropdown.querySelector('.news-search');
  var searchTerm = '';
  if (searchEl) {
    searchEl.addEventListener('input', function () {
      searchTerm = searchEl.value.trim().toLowerCase();
      renderList(activeFilter);
    });
  }

  function renderItemsList(list) {
    listEl.innerHTML = '';
    if (searchTerm) {
      list = list.filter(function (item) { return item.title.toLowerCase().indexOf(searchTerm) !== -1; });
    }
    if (!list.length) {
      var empty = document.createElement('p');
      empty.className = 'news-empty';
      empty.textContent = searchTerm
        ? 'No stories match your search.'
        : activeFilter === 'Saved'
          ? 'No saved stories yet. Tap the bookmark on a story to keep it here.'
          : (!items.length && refreshing)
            ? 'Loading news\u2026'
            : 'No stories to show right now.';
      listEl.appendChild(empty);
      return;
    }
    var sorted = list.slice().sort(function (a, b) { return itemTime(b) - itemTime(a); });
    var seenNew = false;
    var dividerInserted = false;
    sorted.forEach(function (item) {
      var isNewSinceVisit = itemTime(item) > sessionBoundary;
      if (isNewSinceVisit) seenNew = true;
      if (!isNewSinceVisit && seenNew && !dividerInserted) {
        var divider = document.createElement('div');
        divider.className = 'news-divider';
        var dividerLabel = document.createElement('span');
        dividerLabel.textContent = 'New since last visit';
        divider.appendChild(dividerLabel);
        listEl.appendChild(divider);
        dividerInserted = true;
      }
      var el = document.createElement('a');
      var unread = !isRead(item.title);
      el.className = 'news-item' + (unread ? ' unread' : '');
      var href = safeLink(item.link);
      el.href = href || '#';
      el.target = href ? '_blank' : '_self';
      el.rel = 'noopener';
      var metaBits = [];
      if (sourceFromLink(item.link)) metaBits.push(sourceFromLink(item.link));
      if (item.pubDate) metaBits.push(timeAgo(item.pubDate));

      var thumb = document.createElement('div');
      var accent = CATEGORY_ACCENT[item.category];
      thumb.className = 'news-thumb' + (accent && accent !== 'blue' ? ' news-thumb-' + accent : '');
      thumb.innerHTML = iconSvg(CATEGORY_ICON[item.category] || 'bell');
      el.appendChild(thumb);

      var textWrap = document.createElement('div');
      textWrap.className = 'news-item-text';
      var titleEl = document.createElement('p');
      titleEl.className = 'news-item-title';
      titleEl.textContent = item.title;
      textWrap.appendChild(titleEl);
      if (metaBits.length) {
        var meta = document.createElement('span');
        meta.className = 'news-source';
        meta.textContent = metaBits.join(' \u00b7 ');
        textWrap.appendChild(meta);
      }
      el.appendChild(textWrap);

      var pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'news-pin' + (isSaved(item.title) ? ' pinned' : '');
      pinBtn.setAttribute('aria-label', isSaved(item.title) ? 'Remove from saved' : 'Save for later');
      pinBtn.innerHTML = iconSvg('bookmark');
      pinBtn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        toggleSaved(item);
        var nowSaved = isSaved(item.title);
        pinBtn.classList.toggle('pinned', nowSaved);
        pinBtn.setAttribute('aria-label', nowSaved ? 'Remove from saved' : 'Save for later');
        if (activeFilter === 'Saved') renderList('Saved');
      });
      el.appendChild(pinBtn);

      el.addEventListener('click', function () {
        markHeadlineRead(item.title);
        el.classList.remove('unread');
        updateUnreadUI(items);
      });
      listEl.appendChild(el);
    });
  }

  function renderList(filterCat) {
    activeFilter = filterCat;
    if (filterCat === 'Saved') {
      renderItemsList(getSavedItems());
      return;
    }
    var enabled = getEnabledCategories();
    var pool = items.filter(function (item) { return enabled.indexOf(item.category) !== -1; });
    if (filterCat === 'All') {
      renderItemsList(sortByCategoryPriority(pool));
    } else {
      renderItemsList(pool.filter(function (item) { return item.category === filterCat; }));
    }
  }

  function renderTabs() {
    tabsEl.innerHTML = '';
    var enabled = getEnabledCategories();
    var cats = ['All'].concat(CATEGORY_PRIORITY.filter(function (c) { return enabled.indexOf(c) !== -1; })).concat(['Saved']);
    if (cats.indexOf(activeFilter) === -1) activeFilter = 'All'; // keep the open tab across refreshes
    cats.forEach(function (cat) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'news-tab' + (cat === activeFilter ? ' active' : '');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', cat === activeFilter ? 'true' : 'false');
      tab.textContent = cat;
      tab.addEventListener('click', function () {
        tabsEl.querySelectorAll('.news-tab').forEach(function (t) {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');
        renderList(cat);
      });
      tabsEl.appendChild(tab);
    });
    renderList(activeFilter);
  }

  function renderSettings() {
    settingsPanel.innerHTML = '';
    var enabled = getEnabledCategories();
    CATEGORY_PRIORITY.forEach(function (cat) {
      var label = document.createElement('label');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = enabled.indexOf(cat) !== -1;
      checkbox.addEventListener('change', function () {
        var current = getEnabledCategories();
        if (checkbox.checked) {
          if (current.indexOf(cat) === -1) current.push(cat);
        } else {
          current = current.filter(function (c) { return c !== cat; });
        }
        if (current.length === 0) {
          checkbox.checked = true;
          return;
        }
        saveEnabledCategories(current); // also reshapes the toast pool live
        renderTabs();
      });
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(cat));
      settingsPanel.appendChild(label);
    });

    var popupLabel = document.createElement('label');
    popupLabel.className = 'news-sound-toggle';
    var popupCheckbox = document.createElement('input');
    popupCheckbox.type = 'checkbox';
    popupCheckbox.checked = toastsEnabled();
    popupCheckbox.disabled = window.KANYADET_NEWS_TOASTS === false;
    popupCheckbox.addEventListener('change', function () { setToastsEnabled(popupCheckbox.checked); });
    popupLabel.appendChild(popupCheckbox);
    popupLabel.appendChild(document.createTextNode('Show news pop-ups'));
    settingsPanel.appendChild(popupLabel);

    var soundLabel = document.createElement('label');
    var soundCheckbox = document.createElement('input');
    soundCheckbox.type = 'checkbox';
    soundCheckbox.checked = isSoundEnabled();
    soundCheckbox.addEventListener('change', function () {
      setSoundEnabled(soundCheckbox.checked);
      if (soundCheckbox.checked) playUnreadAlert(); // quick preview so they know it's on
    });
    soundLabel.appendChild(soundCheckbox);
    soundLabel.appendChild(document.createTextNode('Sound & vibration alerts'));
    settingsPanel.appendChild(soundLabel);
  }

  settingsBtn.addEventListener('click', function () {
    var open = settingsPanel.classList.toggle('open');
    settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  hydrateSaved(items);
  renderSettings();
  renderTabs();

  dropdown.querySelector('.news-mark-all').addEventListener('click', function () {
    items.forEach(function (item) { markHeadlineRead(item.title); });
    listEl.querySelectorAll('.news-item').forEach(function (el) { el.classList.remove('unread'); });
    updateUnreadUI(items);
  });
  dropdown.querySelector('.news-mark-all').addEventListener('keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.click(); }
  });

  // Lets the caller swap in refreshed stories without rebuilding the panel (keeps the open tab).
  return function update(newItems) {
    items = newItems;
    hydrateSaved(items);
    renderTabs();
  };
}

function updateUnreadUI(items) {
  var unreadCount = items.filter(function (i) { return !isRead(i.title); }).length;
  lastUnread = unreadCount;
  unreadListeners.forEach(function (cb) { try { cb(unreadCount); } catch (e) {} });
}

/* ---------- cache + refresh ---------- */
function loadCachedNews() {
  try {
    var c = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (c && c.items && c.items.length) {
      var list = c.items.map(cleanItem).filter(Boolean);
      if (list.length) return { t: c.t || 0, items: list };
    }
  } catch (e) {}
  return null;
}

function saveCachedNews(items) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), items: items })); } catch (e) {}
}

var panelUpdater = null;
var refreshing = null;
var initialAlertDone = false;
var sessionBoundaryValue = 0;

function applyItems(items, persist) {
  var prev = {};
  newsItems.forEach(function (i) { prev[i.title] = true; });
  var hadItems = newsItems.length > 0;
  newsItems = items;
  if (persist) saveCachedNews(items);
  if (panelUpdater) panelUpdater(items);
  updateUnreadUI(items);
  if (!initialAlertDone) {
    initialAlertDone = true;
    queueUnreadAlert(countNewUnreadSince(items, sessionBoundaryValue));
  } else if (hadItems) {
    queueUnreadAlert(items.filter(function (i) { return !prev[i.title] && !isRead(i.title); }).length);
  }
}

function refreshNews(force) {
  var cached = loadCachedNews();
  if (!force && cached && Date.now() - cached.t < CACHE_TTL_MS) return Promise.resolve();
  if (refreshing) return refreshing;
  refreshing = fetchAllNews().then(function (items) {
    refreshing = null;
    if (items === FALLBACK_ITEMS) {
      if (!newsItems.length) applyItems(FALLBACK_ITEMS, false); // never cache the static fallback
      return;
    }
    applyItems(items, true);
  }).catch(function () { refreshing = null; });
  return refreshing;
}

/* ---------- init ---------- */
function initNewsWidget() {
  if (window.__kanyadetNewsStarted) return; // never start twice (duplicate script tag / repeated load event)
  window.__kanyadetNewsStarted = true;
  injectStyles();
  captureBoundary();

  var cached = loadCachedNews();
  if (cached) applyItems(cached.items, false); // instant paint from the last visit
  refreshNews(false);                          // network only if the cache is stale

  setInterval(function () { if (!document.hidden) refreshNews(false); }, REFRESH_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshNews(false); });
  setTimeout(showNextToast, 10000); // toast ticker starts after initial delay
}

window.addEventListener('load', initNewsWidget);

})();
