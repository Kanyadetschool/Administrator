/* ============================================================================
   Kanyadet National Results Launcher  (drop-in replacement for toggle.js)
   - Same hooks as before: #toggleBtn opens it; legacy #linkModal / #modalContent are left untouched
   - Command-palette style: search, filters, keyboard navigation, quick-open numbers
   - Ctrl/Cmd + K opens from anywhere, Esc closes, focus is trapped and restored (WCAG 2.2 AA)
   - Light / dark (follows the page's data-theme or the OS), reduced-motion aware
   - English / Kiswahili, role badge (if Firebase is on the page), recently-opened shortcuts
   - API: window.KKLauncher.open() / .close() / .toggle()
   ============================================================================ */
(function () {
  'use strict';
  if (window.KKLauncher) return;

  var BASE = 'https://kanyadet-school-admin.web.app/';
  var LINKS = [
    { id: 'kjsea-admin',    group: 'admin',    tag: 'KJSEA', icon: '🛠️', g: ['#0b3d5c', '#1b6a97'], url: BASE + 'Kjsea-Kpsea/Admin-Kjsea-Results.html',
      en: ['KJSEA Admin', 'Upload, manage and analyse Junior School results'], sw: ['KJSEA - Msimamizi', 'Pakia, simamia na changanua matokeo ya Sekondari Msingi'] },
    { id: 'kpsea-admin',    group: 'admin',    tag: 'KPSEA', icon: '🛠️', g: ['#0f766e', '#14b8a6'], url: BASE + 'Kjsea-Kpsea/Admin-Kpsea-Results.html',
      en: ['KPSEA Admin', 'Upload, manage and analyse Primary results'], sw: ['KPSEA - Msimamizi', 'Pakia, simamia na changanua matokeo ya Msingi'] },
    { id: 'kjsea-teachers', group: 'teachers', tag: 'KJSEA', icon: '👩‍🏫', g: ['#6d28d9', '#8b5cf6'], url: BASE + 'Kjsea-Kpsea/Teachers-Kjsea-Results.html',
      en: ['KJSEA Teachers', 'View learner results, pathways and reports'], sw: ['KJSEA - Walimu', 'Tazama matokeo ya wanafunzi, njia na ripoti'] },
    { id: 'kpsea-teachers', group: 'teachers', tag: 'KPSEA', icon: '👩‍🏫', g: ['#b45309', '#f59e0b'], url: BASE + 'Kjsea-Kpsea/Teachers-Kpsea-Results.html',
      en: ['KPSEA Teachers', 'View learner results and print individual reports'], sw: ['KPSEA - Walimu', 'Tazama matokeo ya wanafunzi na uchapishe ripoti'] },
    { id: 'results-portal', group: 'portal',   tag: 'PORTAL', icon: '📊', g: ['#be123c', '#f43f5e'], url: BASE + 'Results-portal.html',
      en: ['Results Portal', 'Termly results, analytics and report cards'], sw: ['Tovuti ya Matokeo', 'Matokeo ya muhula, takwimu na kadi za ripoti'] }
  ];
  var UI = {
    en: { eyebrow: 'KANYADET · NATIONAL RESULTS', title: 'Results Launcher', sub: 'Jump to any results workspace in one step.', search: 'Search workspaces…',
          all: 'All', admin: 'Admin', teachers: 'Teachers', portal: 'Portal', recent: 'Recent', none: 'No workspace matches', try: 'Try a different word or clear the filter.',
          open: 'Open', close: 'Close', navigate: 'Navigate', quick: 'Quick open', adminOnly: 'Admin accounts only', role: { admin: 'Admin', staff: 'Staff', none: 'No staff role' }, lang: 'Kiswahili' },
    sw: { eyebrow: 'KANYADET · MATOKEO YA KITAIFA', title: 'Kizindua Matokeo', sub: 'Nenda kwenye eneo lolote la matokeo kwa hatua moja.', search: 'Tafuta eneo la kazi…',
          all: 'Yote', admin: 'Msimamizi', teachers: 'Walimu', portal: 'Tovuti', recent: 'Za hivi karibuni', none: 'Hakuna linalolingana', try: 'Jaribu neno lingine au ondoa kichujio.',
          open: 'Fungua', close: 'Funga', navigate: 'Sogea', quick: 'Fungua haraka', adminOnly: 'Akaunti za wasimamizi tu', role: { admin: 'Msimamizi', staff: 'Mfanyakazi', none: 'Hakuna jukumu' }, lang: 'English' }
  };

  var lang = 'en', filter = 'all', query = '', active = 0, role = null, root = null, lastFocus = null, visible = [];
  try { lang = localStorage.getItem('kkLaunchLang') || ((navigator.language || '').toLowerCase().indexOf('sw') === 0 ? 'sw' : 'en'); } catch (e) {}
  function recent() { try { return JSON.parse(localStorage.getItem('kkLaunchRecent') || '[]'); } catch (e) { return []; } }
  function pushRecent(id) { try { var r = recent().filter(function (x) { return x !== id; }); r.unshift(id); localStorage.setItem('kkLaunchRecent', JSON.stringify(r.slice(0, 3))); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function L(k) { return UI[lang][k]; }
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');

  /* ---------------------------------------------------------------- styles */
  var CSS = '\
#toggleBtn{background:linear-gradient(135deg,#0b3d5c,#14b8a6)!important;color:#fff!important;border:0!important;border-radius:16px!important;box-shadow:0 10px 26px rgba(11,61,92,.38)!important;transition:transform .2s,box-shadow .2s!important}\
#toggleBtn:hover{transform:translateY(-2px) scale(1.04)!important;box-shadow:0 14px 32px rgba(11,61,92,.45)!important}\
#toggleBtn:focus-visible{outline:3px solid #5eead4!important;outline-offset:3px!important}\
#kkLaunch{--l-bg:rgba(255,255,255,.92);--l-ink:#0f172a;--l-mut:#64748b;--l-line:rgba(15,23,42,.1);--l-soft:rgba(15,23,42,.05);--l-acc:#0f766e;--l-ring:#14b8a6;--l-sh:0 40px 100px rgba(2,12,27,.45);\
position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-start;justify-content:center;padding:max(5vh,20px) 16px 20px;overflow:auto;font-family:"Poppins","Segoe UI",system-ui,sans-serif;\
background:radial-gradient(900px 420px at 85% -10%,rgba(20,184,166,.28),transparent 60%),radial-gradient(800px 500px at -10% 110%,rgba(59,130,246,.28),transparent 60%),rgba(3,10,20,.62);backdrop-filter:blur(12px) saturate(1.2);-webkit-backdrop-filter:blur(12px) saturate(1.2);animation:kkl-fade .22s ease}\
:root[data-theme=dark] #kkLaunch{--l-bg:rgba(15,25,45,.92);--l-ink:#e8eef8;--l-mut:#94a3b8;--l-line:rgba(148,163,184,.18);--l-soft:rgba(148,163,184,.1);--l-acc:#5eead4}\
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) #kkLaunch{--l-bg:rgba(15,25,45,.92);--l-ink:#e8eef8;--l-mut:#94a3b8;--l-line:rgba(148,163,184,.18);--l-soft:rgba(148,163,184,.1);--l-acc:#5eead4}}\
#kkLaunch *{box-sizing:border-box}\
.kkl{width:min(900px,100%);margin:auto;background:var(--l-bg);color:var(--l-ink);border:1px solid var(--l-line);border-radius:28px;box-shadow:var(--l-sh);overflow:hidden;animation:kkl-pop .32s cubic-bezier(.2,.9,.2,1)}\
.kkl-top{padding:26px 28px 18px;display:flex;gap:16px;align-items:flex-start;justify-content:space-between}\
.kkl-eyebrow{font-size:11px;letter-spacing:2.2px;font-weight:600;color:var(--l-acc)}\
.kkl h2{margin:6px 0 4px;font-size:clamp(22px,3.2vw,30px);font-weight:700;letter-spacing:-.5px}\
.kkl-sub{margin:0;font-size:13.5px;color:var(--l-mut)}\
.kkl-tools{display:flex;gap:8px;align-items:center;flex:none}\
.kkl-btn{height:38px;min-width:38px;padding:0 12px;border-radius:12px;border:1px solid var(--l-line);background:var(--l-soft);color:var(--l-ink);font:600 12px "Poppins",sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .15s,transform .15s}\
.kkl-btn:hover{background:var(--l-line)}.kkl-btn:active{transform:scale(.96)}\
.kkl-search{margin:0 28px;position:relative}\
.kkl-search input{width:100%;height:52px;border-radius:16px;border:1.5px solid var(--l-line);background:var(--l-soft);color:var(--l-ink);padding:0 96px 0 48px;font:500 15px "Poppins",sans-serif;outline:none;transition:border-color .15s,box-shadow .15s}\
.kkl-search input::placeholder{color:var(--l-mut)}\
.kkl-search input:focus{border-color:var(--l-ring);box-shadow:0 0 0 4px rgba(20,184,166,.22)}\
.kkl-search svg{position:absolute;left:16px;top:15px;width:22px;height:22px;color:var(--l-mut)}\
.kkl-kbd{position:absolute;right:12px;top:13px;display:flex;gap:4px}\
kbd.kkl-k{font:600 11px "Poppins",monospace;color:var(--l-mut);background:var(--l-bg);border:1px solid var(--l-line);border-bottom-width:2px;border-radius:7px;padding:3px 7px}\
.kkl-chips{display:flex;gap:8px;flex-wrap:wrap;padding:16px 28px 4px}\
.kkl-chip{height:34px;padding:0 15px;border-radius:999px;border:1px solid var(--l-line);background:transparent;color:var(--l-mut);font:600 12.5px "Poppins",sans-serif;cursor:pointer;transition:all .15s}\
.kkl-chip:hover{color:var(--l-ink);background:var(--l-soft)}\
.kkl-chip[aria-pressed=true]{background:linear-gradient(135deg,#0b3d5c,#1b6a97);color:#fff;border-color:transparent;box-shadow:0 6px 16px rgba(11,61,92,.3)}\
.kkl-recent{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 28px 0;font-size:12px;color:var(--l-mut)}\
.kkl-recent a{color:var(--l-ink);text-decoration:none;padding:4px 10px;border-radius:999px;background:var(--l-soft);border:1px solid var(--l-line);font-weight:600}\
.kkl-recent a:hover{border-color:var(--l-ring)}\
.kkl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;padding:18px 28px 8px}\
.kkl-card{position:relative;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:20px;border:1.5px solid var(--l-line);background:var(--l-soft);color:var(--l-ink);text-decoration:none;outline:none;transition:transform .18s,border-color .18s,box-shadow .18s,background .18s;animation:kkl-rise .4s both}\
.kkl-card:hover,.kkl-card[data-active=true]{transform:translateY(-3px);border-color:var(--l-ring);background:var(--l-bg);box-shadow:0 16px 36px rgba(2,12,27,.22)}\
.kkl-card:focus-visible{box-shadow:0 0 0 4px rgba(20,184,166,.4)}\
.kkl-ic{width:48px;height:48px;border-radius:15px;display:flex;align-items:center;justify-content:center;font-size:23px;color:#fff;box-shadow:0 8px 18px rgba(0,0,0,.22)}\
.kkl-name{font-size:15.5px;font-weight:700;line-height:1.3}\
.kkl-desc{font-size:12.5px;color:var(--l-mut);line-height:1.55;margin-top:3px}\
.kkl-meta{display:flex;align-items:center;gap:8px;margin-top:auto}\
.kkl-tag{font-size:10.5px;font-weight:700;letter-spacing:1px;padding:3px 9px;border-radius:999px;background:rgba(20,184,166,.15);color:var(--l-acc)}\
.kkl-lock{font-size:11px;color:var(--l-mut)}\
.kkl-num{margin-left:auto}\
.kkl-arrow{position:absolute;right:16px;top:18px;color:var(--l-mut);transition:transform .18s,color .18s;font-size:18px}\
.kkl-card:hover .kkl-arrow,.kkl-card[data-active=true] .kkl-arrow{transform:translate(3px,-3px);color:var(--l-acc)}\
.kkl-empty{grid-column:1/-1;text-align:center;padding:42px 12px;color:var(--l-mut)}.kkl-empty b{display:block;color:var(--l-ink);font-size:16px;margin-bottom:4px}\
.kkl-foot{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:14px 28px 20px;border-top:1px solid var(--l-line);margin-top:10px;font-size:11.5px;color:var(--l-mut)}\
.kkl-foot span{display:inline-flex;gap:6px;align-items:center}\
.kkl-role{margin-left:auto;font-weight:600;color:var(--l-ink);display:inline-flex;gap:7px;align-items:center}\
.kkl-dot{width:8px;height:8px;border-radius:50%;background:#94a3b8}.kkl-dot.admin{background:#22c55e}.kkl-dot.staff{background:#3b82f6}.kkl-dot.none{background:#ef4444}\
mark.kkl-m{background:rgba(250,204,21,.35);color:inherit;border-radius:4px;padding:0 2px}\
@keyframes kkl-fade{from{opacity:0}to{opacity:1}}@keyframes kkl-pop{from{opacity:0;transform:translateY(14px) scale(.975)}to{opacity:1;transform:none}}@keyframes kkl-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}\
@media (max-width:620px){.kkl-top{padding:20px 18px 14px}.kkl-search,.kkl-chips,.kkl-recent,.kkl-grid,.kkl-foot{margin-left:0;margin-right:0;padding-left:18px;padding-right:18px}.kkl-search{margin:0 18px;padding:0}.kkl-kbd{display:none}.kkl-search input{padding-right:14px}.kkl-hints{display:none!important}}\
@media (prefers-reduced-motion:reduce){#kkLaunch,#kkLaunch *{animation:none!important;transition:none!important}}';

  function injectCss() {
    if (document.getElementById('kk-launch-css')) return;
    var s = document.createElement('style'); s.id = 'kk-launch-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ---------------------------------------------------------------- render */
  function matches(l) {
    if (filter !== 'all' && l.group !== filter) return false;
    if (!query) return true;
    var hay = (l[lang][0] + ' ' + l[lang][1] + ' ' + l.tag + ' ' + l.group).toLowerCase();
    return query.toLowerCase().split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
  }
  function hi(text) {
    var t = esc(text); if (!query.trim()) return t;
    query.trim().split(/\s+/).forEach(function (w) { if (w.length > 1) t = t.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark class="kkl-m">$1</mark>'); });
    return t;
  }
  function renderBody() {
    visible = LINKS.filter(matches);
    if (active >= visible.length) active = Math.max(0, visible.length - 1);
    var rec = recent().map(function (id) { return LINKS.filter(function (l) { return l.id === id; })[0]; }).filter(Boolean);
    root.querySelector('.kkl-chips').innerHTML = ['all', 'admin', 'teachers', 'portal'].map(function (f) {
      return '<button class="kkl-chip" data-f="' + f + '" aria-pressed="' + (filter === f) + '">' + esc(L(f)) + '</button>';
    }).join('');
    root.querySelector('.kkl-recent').innerHTML = rec.length && !query ? esc(L('recent')) + ': ' + rec.map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener" data-id="' + l.id + '">' + l.icon + ' ' + esc(l[lang][0]) + '</a>'; }).join('') : '';
    var grid = root.querySelector('.kkl-grid');
    if (!visible.length) { grid.innerHTML = '<div class="kkl-empty"><b>' + esc(L('none')) + '</b>' + esc(L('try')) + '</div>'; return; }
    grid.innerHTML = visible.map(function (l, i) {
      var lock = l.group === 'admin' && role && role !== 'admin' ? '<span class="kkl-lock" title="' + esc(L('adminOnly')) + '">🔒 ' + esc(L('adminOnly')) + '</span>' : '';
      return '<a class="kkl-card" role="link" href="' + esc(l.url) + '" target="_blank" rel="noopener" data-id="' + l.id + '" data-i="' + i + '" data-active="' + (i === active) + '" tabindex="' + (i === active ? 0 : -1) + '" style="animation-delay:' + (i * 45) + 'ms">' +
        '<div class="kkl-ic" style="background:linear-gradient(135deg,' + l.g[0] + ',' + l.g[1] + ')" aria-hidden="true">' + l.icon + '</div><span class="kkl-arrow" aria-hidden="true">↗</span>' +
        '<div><div class="kkl-name">' + hi(l[lang][0]) + '</div><div class="kkl-desc">' + hi(l[lang][1]) + '</div></div>' +
        '<div class="kkl-meta"><span class="kkl-tag">' + esc(l.tag) + '</span>' + lock + (i < 9 ? '<kbd class="kkl-k kkl-num" aria-hidden="true">' + (i + 1) + '</kbd>' : '') + '</div></a>';
    }).join('');
  }
  function paintRole() {
    var el = root && root.querySelector('.kkl-role'); if (!el) return;
    el.innerHTML = role ? '<span class="kkl-dot ' + (role === 'admin' || role === 'staff' ? role : 'none') + '"></span>' + esc(L('role')[role === 'admin' || role === 'staff' ? role : 'none']) : '';
  }
  function build() {
    root = document.createElement('div'); root.id = 'kkLaunch';
    root.innerHTML = '<div class="kkl" role="dialog" aria-modal="true" aria-labelledby="kkl-title">' +
      '<div class="kkl-top"><div><div class="kkl-eyebrow"></div><h2 id="kkl-title"></h2><p class="kkl-sub"></p></div>' +
      '<div class="kkl-tools"><button class="kkl-btn" data-a="lang" type="button"></button><button class="kkl-btn" data-a="close" type="button" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>' +
      '<div class="kkl-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' +
      '<input type="search" autocomplete="off" spellcheck="false" aria-label="Search"><span class="kkl-kbd" aria-hidden="true"><kbd class="kkl-k">' + (isMac ? '⌘' : 'Ctrl') + '</kbd><kbd class="kkl-k">K</kbd></span></div>' +
      '<div class="kkl-chips" role="group"></div><div class="kkl-recent"></div><div class="kkl-grid" role="list"></div>' +
      '<div class="kkl-foot"><span class="kkl-hints" style="display:contents"><span><kbd class="kkl-k">↑↓←→</kbd><i data-l="navigate"></i></span><span><kbd class="kkl-k">↵</kbd><i data-l="open"></i></span><span><kbd class="kkl-k">1-9</kbd><i data-l="quick"></i></span><span><kbd class="kkl-k">Esc</kbd><i data-l="close"></i></span></span><span class="kkl-role"></span></div></div>';
    document.body.appendChild(root);
    root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button,a'); if (!b) return;
      if (b.dataset.a === 'close') return close();
      if (b.dataset.a === 'lang') { lang = lang === 'en' ? 'sw' : 'en'; try { localStorage.setItem('kkLaunchLang', lang); } catch (x) {} return paint(); }
      if (b.dataset.f) { filter = b.dataset.f; active = 0; return renderBody(); }
      if (b.dataset.id) pushRecent(b.dataset.id);
    });
    var input = root.querySelector('input');
    input.addEventListener('input', function () { query = input.value; active = 0; renderBody(); });
    root.addEventListener('keydown', onKey);
  }
  function paint() {
    root.querySelector('.kkl-eyebrow').textContent = L('eyebrow');
    root.querySelector('h2').textContent = L('title');
    root.querySelector('.kkl-sub').textContent = L('sub');
    root.querySelector('input').placeholder = L('search');
    root.querySelector('[data-a=lang]').textContent = '🌐 ' + L('lang');
    [].forEach.call(root.querySelectorAll('[data-l]'), function (i) { i.textContent = L(i.dataset.l); });
    root.lang = lang; renderBody(); paintRole();
  }
  function setActive(i) {
    if (!visible.length) return; active = (i + visible.length) % visible.length;
    [].forEach.call(root.querySelectorAll('.kkl-card'), function (c, n) { c.dataset.active = String(n === active); c.tabIndex = n === active ? 0 : -1; });
    var c = root.querySelectorAll('.kkl-card')[active]; if (c) { c.focus({ preventScroll: false }); }
  }
  function onKey(e) {
    var inInput = e.target === root.querySelector('input');
    if (e.key === 'Escape') { e.preventDefault(); return close(); }
    if (e.key === 'Tab') {
      var f = [].filter.call(root.querySelectorAll('button,a[href],input'), function (x) { return x.offsetParent !== null && x.tabIndex !== -1 || x === document.activeElement; });
      if (!f.length) return; var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    var cols = 1, cards = root.querySelectorAll('.kkl-card');
    if (cards.length > 1) { cols = 0; var top0 = cards[0].offsetTop; for (var i = 0; i < cards.length && cards[i].offsetTop === top0; i++) cols++; }
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(visible.length - 1, active + cols)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (active - cols < 0) root.querySelector('input').focus(); else setActive(active - cols); }
    else if (e.key === 'Enter' && inInput && visible.length) { e.preventDefault(); go(visible[active]); }
    else if (/^[1-9]$/.test(e.key) && !inInput && visible[+e.key - 1]) { e.preventDefault(); go(visible[+e.key - 1]); }
  }
  function go(l) { pushRecent(l.id); window.open(l.url, '_blank', 'noopener'); }

  /* ------------------------------------------------------------ open/close */
  function open() {
    if (root) return; injectCss(); lastFocus = document.activeElement; filter = 'all'; query = ''; active = 0;
    build(); paint(); document.documentElement.style.overflow = 'hidden';
    var btn = document.getElementById('toggleBtn'); if (btn) btn.setAttribute('aria-expanded', 'true');
    setTimeout(function () { root && root.querySelector('input').focus(); }, 30);
    loadRole();
  }
  function close() {
    if (!root) return; root.remove(); root = null; document.documentElement.style.overflow = '';
    var btn = document.getElementById('toggleBtn'); if (btn) btn.setAttribute('aria-expanded', 'false');
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
  }
  function toggle() { root ? close() : open(); }

  /* Role badge: only if Firebase is already on the page (no extra loading, no failure if not) */
  function loadRole() {
    try {
      var u = window.firebase && firebase.auth && firebase.auth().currentUser;
      if (!u || !firebase.database) return;
      firebase.database().ref('staff/' + u.uid).once('value').then(function (s) {
        role = s.val() || 'none'; if (root) { paintRole(); renderBody(); }
      }).catch(function () {});
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('toggleBtn');
    if (btn) {
      btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-label', 'Open results launcher'); btn.title = 'Results launcher (' + (isMac ? '⌘' : 'Ctrl') + '+K)';
      btn.addEventListener('click', function (e) { e.preventDefault(); open(); });
    }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); toggle(); }
  });
  window.KKLauncher = { open: open, close: close, toggle: toggle };
})();