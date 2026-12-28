// ══════════════════════════════════════════════════════════════
// Kanyadet School Portal — Service Worker
// Strategy:
//   • HTML pages (this app + siblings)  → network-first (4 s timeout), cache fallback
//   • Same-origin JS / CSS / JSON       → network-first (4 s timeout), cache fallback,
//     so a new deploy never runs old script against new HTML
//   • Images / fonts / CDN libraries    → stale-while-revalidate, runtime cache capped
//   • Firebase / Google API traffic     → never intercepted, goes straight
//     to network (SW cannot make RTDB/Firestore/Auth calls work offline —
//     that's handled by app-level caching, not here)
//
// IMPORTANT: bump CACHE_VERSION every time you deploy changes to any
// precached file, or returning users will keep seeing the old version.
// ══════════════════════════════════════════════════════════════

const CACHE_VERSION = '00.00.03'; // flat student_images/{Name}.jpg photo paths (purges old grade-folder photo cache), precache default.jpg
const SHELL_CACHE = `kanyadet-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `kanyadet-runtime-${CACHE_VERSION}`;

// On a weak connection a plain fetch can hang for a very long time. After this many ms we serve the cached copy
// (if there is one) and let the network request finish in the background to refresh it.
const NETWORK_TIMEOUT_MS = 10000;
// Student photos etc. are cached at runtime; keep only the newest N so phone storage is never exhausted
// (a full disk makes the browser wipe ALL site data, including these caches).
const RUNTIME_MAX_ENTRIES = 300;

// Core files needed for the app shell to boot offline.
// Add/remove paths here to match your actual file layout.
const PRECACHE_URLS = [
  './',
  './index.html',
  './Results-portal.html',
  './teachers.html',
  './js/enrollment-core.js',
  './lunch/lunch.html',
  './lunch/food.html',
  './images/logo.png',
  './imgs/logo.png',
  './js/image-popup.js',
  './Report-Cards/css/swalOnly.css',
  './Report-Cards/student_images/default.jpg', // fallback avatar so photos degrade gracefully offline
  // Pinned CDN libs (versioned URLs = safe to cache long-term)
  'https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.min.css',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/micromodal@0.4.10/dist/micromodal.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;600;700&display=swap',
  // Firebase SDK modules — REQUIRED just to boot the app (index.html imports
  // these directly). They live on gstatic.com/firebasejs, which is normally
  // in NEVER_INTERCEPT below since that domain also serves live Firebase
  // config data — so these 4 exact files are carved out as an explicit
  // exception (see ALWAYS_CACHE_EXACT) and precached here so a reload while
  // offline never depends on the browser's own (evictable) HTTP cache for
  // something this critical.
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js',
];

// Exact files that must be served from cache-first even though their
// domain is otherwise in NEVER_INTERCEPT — these are static SDK code, not
// live backend calls, so caching them is safe and actually necessary for
// the app to boot at all when offline.
const ALWAYS_CACHE_EXACT = new Set([
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js',
]);

// Domains that must ALWAYS go to the network untouched.
// (Auth, Firestore, Realtime Database, Google Sign-In popups, etc.)
const NEVER_INTERCEPT = [
  'googleapis.com',
  'firebaseio.com',
  'firebaseapp.com',
  'firebase.google.com',
  'gstatic.com/firebasejs',
  'accounts.google.com',
  'identitytoolkit',
];

function shouldBypass(url) {
  if (ALWAYS_CACHE_EXACT.has(url)) return false; // SDK code, not live backend traffic — safe & necessary to cache
  return NEVER_INTERCEPT.some(d => url.includes(d));
}

// ── INSTALL: precache the app shell ─────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // addAll fails hard if ANY url 404s — use allSettled so one bad
      // path (e.g. a file that doesn't exist in your repo) doesn't
      // block the whole install.
      Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => console.warn('[SW] precache skipped:', url, err.message))
        )
      )
    ).then(() => self.skipWaiting())
  );
});

// ── ACTIVATE: drop old cache versions ───────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(async () => {
      // Preload is off: it can answer from the browser's HTTP cache and hand back an old page.
      try { if (self.registration.navigationPreload) await self.registration.navigationPreload.disable(); } catch (e) {}
      return self.clients.claim();
    })
  );
});

// ── FETCH: route requests ───────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // never intercept writes
  if (request.headers.has('range')) return; // audio/video range requests: let the browser handle them
  const url = request.url;

  if (shouldBypass(url)) return; // let Firebase/Google traffic pass straight through

  // enrollment-core.js decides who counts as a student (rosters, counts). Never serve a stale copy while the
  // network is up; the cached copy is only the offline fallback.
  if (/\/js\/enrollment-core\.js(\?|$)/.test(url)) {
    event.respondWith(networkFirst(event));
    return;
  }

  // HTML navigations → network-first, cache fallback, offline fallback last
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(networkFirst(event));
    return;
  }

  // Same-origin code and data (js / css / json / manifest) → network-first, so the page and its scripts
  // are always from the same deploy when online, and still work from cache when offline.
  const u = new URL(url);
  if (u.origin === self.location.origin && /\.(?:m?js|css|json|webmanifest)$/i.test(u.pathname)) {
    event.respondWith(networkFirst(event));
    return;
  }

  // Everything else (images/fonts/CDN libs) → stale-while-revalidate
  event.respondWith(staleWhileRevalidate(event));
});

function timeoutAfter(ms) { return new Promise((resolve) => setTimeout(() => resolve(null), ms)); }

async function networkFirst(event) {
  const { request } = event;
  // Store under the URL WITHOUT ?query/#hash so deep links (?qe=...) don't create
  // one cache entry per link, and an offline reload still finds the page.
  const key = new URL(request.url); key.search = ''; key.hash = '';

  const networkPromise = (async () => {
    // no-cache: always revalidate with the server, never trust the browser's saved copy
    const fresh = await fetch(request, { cache: 'no-cache' });
    if (fresh && fresh.ok && fresh.type !== 'opaque') {
      const copy = fresh.clone();
      // waitUntil keeps the worker alive until the cache write finishes
      event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.put(key.href, copy)).catch(() => {}));
    }
    return fresh;
  })();
  networkPromise.catch(() => {}); // avoid an unhandled rejection if the cache answers first

  try {
    // Fast path: network answers within the timeout.
    const first = await Promise.race([networkPromise, timeoutAfter(NETWORK_TIMEOUT_MS)]);
    if (first) return first;
    // Slow network: prefer the cached copy now; the request keeps running and refreshes the cache.
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    return await networkPromise; // nothing cached: keep waiting for the network
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    // last resort for pages: the root shell so the app still boots
    if (request.mode === 'navigate') {
      const shellFallback = await caches.match('./index.html');
      if (shellFallback) return shellFallback;
      return new Response(
        '<h1>Offline</h1><p>This page has not been cached yet. Connect once online to enable offline access.</p>',
        { status: 503, headers: { 'Content-Type': 'text/html' } }
      );
    }
    return new Response('', { status: 504 }); // scripts/styles must fail cleanly, not return an HTML page
  }
}

// Keep only the newest `max` entries (cache.keys() is in insertion order, oldest first).
async function trimCache(cacheName, max) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
  } catch (e) {}
}

async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const networkFetch = fetch(request)
    .then((response) => {
      if (response && response.status === 200) {
        const copy = response.clone();
        event.waitUntil(cache.put(request, copy).then(() => trimCache(RUNTIME_CACHE, RUNTIME_MAX_ENTRIES)).catch(() => {}));
      }
      return response;
    })
    .catch(() => null);
  if (cached) { event.waitUntil(networkFetch); return cached; } // refresh in the background
  return (await networkFetch) || new Response('', { status: 504 });
}