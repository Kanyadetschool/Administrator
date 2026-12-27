/* Kanyadet portal tools: accessibility, report a problem, English / Kiswahili.
   Add to any portal: <script src="./js/kanyadet-tool.js" defer></script>
   Extra translations: <span data-sw="Maandishi">Text</span> */
(() => {
  // Results Portal: it has its own controls, so put them and the other portals behind one gear
  if (window._kkToolsBar) {
    document.head.insertAdjacentHTML('beforeend', `<style>
/* Language, accessibility and report sit behind one toggle; their original design is unchanged */
.kk-tools:not(.kk-open)>:not(.kk-toggle){display:none!important}
.kk-toggle{display:inline-flex;align-items:center;gap:6px}
/* Open: a pop-up card that also holds the other portals */
.kk-tools.kk-open{flex-direction:column;align-items:stretch!important;gap:8px;width:min(330px,calc(100vw - 20px));max-height:calc(100dvh - 24px);overflow-y:auto;padding:12px;border-radius:18px;background:#fff;color:#223329;border:1px solid #BFCBC2;box-shadow:0 16px 45px rgba(0,0,0,.25)}
.kk-tools.kk-open>.kk-toggle{align-self:flex-end}
.kk-tools.kk-open>.kk-lang{align-self:center}
.kk-tools .kk-portals-title{margin-top:4px;text-align:center;font-weight:800;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6B7F72}
.kk-tools .portal-grid{display:grid!important;grid-template-columns:1fr!important;gap:8px;margin:0!important}
.kk-tools .portal-link{display:flex!important;align-items:center;gap:10px;min-width:0}
.kk-tools .portal-txt{flex:1;min-width:0;text-align:left}
.kk-tools .portal-txt>*{display:block;white-space:normal!important;overflow:visible!important}
/* Nice toggles, in the portal's own green */
.kk-tools .kk-lang{position:relative;display:grid;grid-template-columns:1fr 1fr}
.kk-tools .kk-lang::before{content:'';position:absolute;top:2px;bottom:2px;left:2px;width:calc(50% - 2px);border-radius:999px;background:#3F5A4C;box-shadow:0 2px 8px rgba(0,0,0,.25);transition:transform .35s cubic-bezier(.3,1.4,.5,1)}
.kk-tools .kk-lang:has([data-l=sw][aria-pressed=true])::before{transform:translateX(100%)}
.kk-tools .kk-lang button{position:relative;min-width:44px;font-weight:700;background:none!important}
.kk-tools .kk-lang button[aria-pressed=true]{color:#fff}
.kk-tools [data-kk-open-a11y],.kk-tools [data-kk-report]{display:inline-flex;align-items:center;justify-content:space-between;gap:10px;transition:box-shadow .2s,transform .15s}
.kk-tools [data-kk-open-a11y]:active,.kk-tools [data-kk-report]:active{transform:scale(.96)}
.kk-tools [data-kk-open-a11y]::after,.kk-tools [data-kk-report]::after{content:'';flex-shrink:0;width:30px;height:17px;border-radius:99px;background:radial-gradient(circle 6px at 8.5px 50%,#fff 98%,transparent) #c5d0c9;transition:background .25s}
html:has(#kk-a11y-pop.on) .kk-tools [data-kk-open-a11y]::after{background:radial-gradient(circle 6px at 21.5px 50%,#fff 98%,transparent) #3F5A4C}
.kk-tools [data-kk-report]:active::after{background:radial-gradient(circle 6px at 21.5px 50%,#fff 98%,transparent) #3F5A4C}
@media (prefers-reduced-motion:reduce){.kk-tools *,.kk-tools *::before,.kk-tools *::after{transition:none!important}}
/* The list now lives in the pop-up, not under the sign-in buttons */
.auth-links-title,.auth-links-title+.portal-grid{display:none!important}

/* Toggle styling for the three controls */
.kk-toggle{justify-content:center;width:40px;height:40px;border-radius:50%!important;font-size:18px;box-shadow:0 6px 18px rgba(15,76,129,.25);transition:transform .35s}
.kk-toggle:hover{transform:rotate(45deg)}
.kk-tools .kk-lang{position:relative;display:grid;grid-template-columns:1fr 1fr;padding:3px;border:0;background:#e8f0f8;border-radius:999px}
.kk-tools .kk-lang::before{content:'';position:absolute;top:3px;bottom:3px;left:3px;width:calc(50% - 3px);border-radius:999px;background:linear-gradient(135deg,#0f4c81,#3f8fc5);box-shadow:0 3px 10px rgba(15,76,129,.35);transition:transform .35s cubic-bezier(.3,1.4,.5,1)}
.kk-tools .kk-lang:has([data-l=sw][aria-pressed=true])::before{transform:translateX(100%)}
.kk-tools .kk-lang button{position:relative;min-width:52px;min-height:32px;font-weight:800;color:#0f4c81;background:none!important}
.kk-tools .kk-lang button[aria-pressed=true]{color:#fff}
.kk-tools.kk-open>[data-kk-open-a11y],.kk-tools.kk-open>[data-kk-report]{display:flex;align-items:center;gap:8px;min-height:44px;padding:8px 14px;border:0;border-radius:14px;font-weight:700;color:#0f4c81;background:#eef4fa;transition:background .25s,color .25s,transform .15s}
.kk-tools.kk-open>[data-kk-open-a11y]:active,.kk-tools.kk-open>[data-kk-report]:active{transform:scale(.97)}
/* A switch on the right shows whether Accessibility is open */
.kk-tools.kk-open>[data-kk-open-a11y]::after{content:'';margin-left:auto;width:36px;height:20px;border-radius:99px;background:radial-gradient(circle at 10px 10px,#fff 7px,transparent 8px) #c5d2e0}
html:has(#kk-a11y-pop.on) .kk-tools.kk-open>[data-kk-open-a11y]::after{background:radial-gradient(circle at 26px 10px,#fff 7px,transparent 8px) #0f4c81}
.kk-tools.kk-open>[data-kk-report]::after{content:'\\203A';margin-left:auto;font-size:20px;line-height:1}
#kk-a11y-pop input[type=checkbox]{appearance:none;width:42px;height:24px;border-radius:99px;background:#c5d2e0;position:relative;cursor:pointer;flex-shrink:0;transition:background .25s}
#kk-a11y-pop input[type=checkbox]::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .25s}
#kk-a11y-pop input[type=checkbox]:checked{background:#0f4c81}
#kk-a11y-pop input[type=checkbox]:checked::after{transform:translateX(18px)}
@media (prefers-reduced-motion:reduce){.kk-toggle,.kk-tools *,.kk-tools .kk-lang::before{transition:none!important}}
</style>`);
    (() => {
      let open = false;
      const paint = () => document.querySelectorAll('.kk-tools').forEach(bar => {
        let btn = bar.querySelector(':scope>.kk-toggle');
        if (!btn) {
          btn = Object.assign(document.createElement('button'), { type: 'button', className: 'kk-tbtn kk-toggle' });
          btn.onclick = e => {
            e.stopPropagation();
            open = !open;
            if (!open) document.getElementById('kk-a11y-pop')?.classList.remove('on');
            paint();
          };
          bar.prepend(btn);
        }
        const source = document.querySelector('.auth-links-title+.portal-grid');
        if (open && source && !bar.querySelector('.portal-grid')) {
          bar.append(Object.assign(document.createElement('div'), { className: 'kk-portals-title', textContent: 'Other portals' }), source.cloneNode(true));
        }
        bar.classList.toggle('kk-open', open);
        btn.setAttribute('aria-expanded', open);
        const label = open ? '\u2715' : '\u2699\uFE0F';
        if (btn.textContent !== label) btn.textContent = label;
        btn.setAttribute('aria-label', open ? 'Hide tools' : 'Language, accessibility and report a problem');
      });
      new MutationObserver(() => { if (document.querySelector('.kk-tools:not(:has(>.kk-toggle))')) paint(); })
        .observe(document.documentElement, { childList: true, subtree: true });
      addEventListener('keydown', e => { if (e.key === 'Escape' && open) { open = false; paint(); } });
      paint();
    })();
    return;
  }
  const SITE = 'https://kanyadet-school-admin.web.app/';
  const PORTALS = [['📊', 'Results', SITE + 'Results-portal.html'], ['👪', 'Parents', 'https://kanyadet-school-parents.web.app/'],
    ['🎓', 'Teachers', SITE + 'teachers.html'], ['🛡️', 'Admin', SITE], ['🎒', 'Students', SITE + 'Report-Cards/Individual-student-portal.html']];
  const EMAIL = 'kanyadetprischool@gmail.com';
  const API = 'https://firestore.googleapis.com/v1/projects/kanyadet-school-admin/databases/(default)/documents/problemReports';
  const KEY = 'AIzaSyA_41WpdMjHJOU5s3gQ9aieIayZRvUoRLE'; // the public web key already in the portals
  const CATS = ['signin', 'unlock', 'scores', 'data', 'slow', 'other'];
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const prefs = read('kt-prefs', { size: 0, contrast: false, links: false, motion: false, spacing: false });
  let lang = read('kt-lang', 'en');

  // Common portal words. Add more as "English": "Kiswahili".
  const SW = { 'Dashboard': 'Dashibodi', 'Sign in': 'Ingia', 'Sign out': 'Ondoka', 'Log out': 'Ondoka', 'Home': 'Nyumbani', 'Messages': 'Ujumbe', 'Settings': 'Mipangilio', 'My Profile': 'Wasifu Wangu', 'Announcements': 'Matangazo', 'Attendance': 'Mahudhurio', 'Results': 'Matokeo', 'Students': 'Wanafunzi', 'Teachers': 'Walimu', 'Parents': 'Wazazi', 'Admins': 'Wasimamizi', 'Library': 'Maktaba', 'Search': 'Tafuta', 'Save': 'Hifadhi', 'Cancel': 'Ghairi', 'Submit': 'Wasilisha', 'Delete': 'Futa', 'Edit': 'Hariri', 'Close': 'Funga', 'Next': 'Endelea', 'Back': 'Rudi', 'Download': 'Pakua', 'Print': 'Chapisha', 'Report Cards': 'Kadi za Ripoti', 'Analytics': 'Takwimu', 'Name': 'Jina', 'Grade': 'Darasa', 'Term': 'Muhula', 'Year': 'Mwaka', 'Contact': 'Mawasiliano', 'Help': 'Msaada' };
  const T = {
    en: { title: 'Help & settings', access: 'Accessibility', report: 'Report a problem', size: 'Text size', contrast: 'High contrast', links: 'Underline links', motion: 'Reduce motion', spacing: 'Wider spacing', reset: 'Reset', kind: 'Type of problem', what: 'What happened?', hint: 'Do not include learners’ names or marks.', send: 'Send to admin', portals: 'Other portals', name: 'Your name', contact: 'Phone or email (optional)', noname: 'Please enter your name.', sending: 'Sending…', sent: 'Report sent. Reference ', copy: 'Copy report', copied: 'Copied', empty: 'Describe the problem first.', opened: 'Your email app should open. Press send there to finish.', kinds: ['Cannot sign in', 'Fingerprint, PIN or screen lock', 'Scores or Quick Entry', 'Wrong or missing data', 'Slow or not loading', 'Something else'] },
    sw: { title: 'Msaada na mipangilio', access: 'Ufikivu', report: 'Ripoti tatizo', size: 'Ukubwa wa maandishi', contrast: 'Utofautishaji mkubwa', links: 'Pigia viungo mstari', motion: 'Punguza mwendo', spacing: 'Nafasi pana', reset: 'Weka upya', kind: 'Aina ya tatizo', what: 'Nini kilitokea?', hint: 'Usiweke majina wala alama za wanafunzi.', send: 'Tuma kwa msimamizi', portals: 'Tovuti nyingine', name: 'Jina lako', contact: 'Simu au barua pepe (si lazima)', noname: 'Tafadhali weka jina lako.', sending: 'Inatuma…', sent: 'Ripoti imetumwa. Kumbukumbu ', copy: 'Nakili ripoti', copied: 'Imenakiliwa', empty: 'Eleza tatizo kwanza.', opened: 'Programu ya barua pepe itafunguka. Bonyeza tuma hapo kumaliza.', kinds: ['Siwezi kuingia', 'Alama ya kidole, PIN au kufunga skrini', 'Alama au Quick Entry', 'Data si sahihi au inakosekana', 'Polepole au haifunguki', 'Jambo lingine'] }
  };

  document.head.insertAdjacentHTML('beforeend', `<style>
#kt-btn{position:fixed;left:16px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:15000;width:50px;height:50px;border:0;border-radius:50%;font-size:24px;color:#fff;cursor:pointer;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d);box-shadow:0 10px 28px rgba(0,0,0,.3)}
#kt{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:15002;width:min(360px,calc(100vw - 24px));max-height:calc(100dvh - 40px);overflow:auto;border-radius:20px;background:#fff;color:#132238;box-shadow:0 24px 60px rgba(0,0,0,.35);font:14px/1.45 'Plus Jakarta Sans',system-ui,sans-serif}
#kt[hidden]{display:none}
#kt header{display:flex;align-items:center;gap:10px;padding:14px 16px;color:#fff;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d)}
#kt header b{flex:1}
#kt button,#kt select,#kt textarea{font:inherit}
#kt .seg{display:flex;padding:3px;border-radius:999px;background:rgba(255,255,255,.25)}
#kt .seg button{border:0;background:none;color:#fff;font-weight:800;font-size:12px;padding:4px 10px;border-radius:999px;cursor:pointer}
#kt .seg button[aria-pressed=true]{background:#fff;color:#0f4c81}
#kt-x{border:0;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.22);color:#fff;cursor:pointer}
#kt section{padding:0 16px 14px}
#kt details{border-bottom:1px solid #e6eef5}
#kt summary{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;font-weight:800;color:#0f4c81;cursor:pointer;list-style:none}
#kt summary::-webkit-details-marker{display:none}
#kt summary::after{content:'▾';transition:transform .25s}
#kt details[open] summary::after{transform:rotate(180deg)}
#kt .row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;cursor:pointer}
#kt .sw{appearance:none;width:40px;height:22px;border-radius:99px;background:#c5d2e0;position:relative;cursor:pointer;margin:0;flex-shrink:0;transition:.2s}
#kt .sw::after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.2s}
#kt .sw:checked{background:#0f4c81}#kt .sw:checked::after{left:21px}
#kt .act{border:1px solid #c5d2e0;border-radius:10px;padding:7px 12px;background:#fff;color:#0f4c81;cursor:pointer}
#kt .main{background:#0f4c81;color:#fff;border-color:#0f4c81}
#kt input:not([type=checkbox]),#kt select,#kt textarea{box-sizing:border-box;width:100%;margin:4px 0 8px;padding:9px;border:1px solid #c5d2e0;border-radius:10px;background:#fff;color:#132238}
#kt small{display:block;color:#66788c;margin-bottom:8px}
html.kt-contrast{filter:contrast(1.35)}
html.kt-links a{text-decoration:underline!important}
html.kt-motion *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
html.kt-spacing body :is(p,li,td,label,a,button){line-height:1.8!important;letter-spacing:.03em!important}
#kt .kt-portals{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#kt .kt-portals a{padding:10px;border:1px solid #c5d2e0;border-radius:12px;color:#0f4c81;font-weight:700;text-decoration:none}
@media print{#kt,#kt-btn{display:none!important}}
</style>`);

  const btn = Object.assign(document.createElement('button'), { id: 'kt-btn', type: 'button', textContent: '⚙️' });
  const panel = Object.assign(document.createElement('div'), { id: 'kt', hidden: true });
  panel.setAttribute('role', 'dialog');
  // Kept outside <body> so the contrast filter cannot move these fixed controls
  document.documentElement.append(btn, panel);

  function apply() {
    const root = document.documentElement;
    ['contrast', 'links', 'motion', 'spacing'].forEach(k => root.classList.toggle('kt-' + k, !!prefs[k]));
    document.body.style.zoom = [1, 1.12, 1.25][prefs.size] || 1;
    save('kt-prefs', prefs);
  }

  // Swap exact labels only, keeping the English so it can be restored. Tables and typed text are left alone.
  const originals = new WeakMap();
  function translate(root) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (n.parentElement?.closest('script,style,textarea,td,#kt,[data-sw]')) continue;
      // Forget the saved English if the portal has since changed this text
      const seen = originals.get(n);
      const en = seen && (n.nodeValue === seen.en || n.nodeValue === seen.sw) ? seen.en : n.nodeValue, key = en.trim();
      if (!SW[key]) continue;
      const sw = en.replace(key, SW[key]);
      originals.set(n, { en, sw });
      const next = lang === 'sw' ? sw : en;
      if (n.nodeValue !== next) n.nodeValue = next;
    }
    document.querySelectorAll('[data-sw]').forEach(el => {
      el.dataset.en ||= el.textContent;
      const next = lang === 'sw' ? el.dataset.sw : el.dataset.en;
      if (el.textContent !== next) el.textContent = next;
    });
  }

  function draw() {
    const t = T[lang];
    btn.title = btn.ariaLabel = t.title;
    panel.setAttribute('aria-label', t.title);
    // Keep opened parts open when the language or settings redraw
    const opened = [...panel.querySelectorAll('details[open]')].map(d => d.dataset.part);
    panel.innerHTML = `<header><b>${t.title}</b>
      <div class="seg" role="group" aria-label="Language / Lugha">${['en', 'sw'].map(l => `<button type="button" data-lang="${l}" aria-pressed="${l === lang}">${l.toUpperCase()}</button>`).join('')}</div>
      <button type="button" id="kt-x" aria-label="Close">×</button></header>
      <details data-part="access"><summary>♿ ${t.access}</summary><section>
        <div class="row"><span>${t.size}</span><button type="button" class="act" id="kt-size">${['A', 'A+', 'A++'][prefs.size]}</button></div>
        ${['contrast', 'links', 'motion', 'spacing'].map(k => `<label class="row"><span>${t[k]}</span><input type="checkbox" class="sw" data-pref="${k}" ${prefs[k] ? 'checked' : ''}></label>`).join('')}
        <button type="button" class="act" id="kt-reset">${t.reset}</button></section></details>
      <details data-part="report"><summary>🐞 ${t.report}</summary><section>
        <label>${t.name}<input id="kt-name" maxlength="80" autocomplete="name"></label>
        <label>${t.contact}<input id="kt-contact" maxlength="80"></label>
        <label>${t.kind}<select id="kt-kind">${t.kinds.map((k, i) => `<option value="${CATS[i]}">${k}</option>`).join('')}</select></label>
        <label>${t.what}<textarea id="kt-text" rows="3" maxlength="1000"></textarea></label>
        <small>${t.hint}</small>
        <button type="button" class="act main" id="kt-send">${t.send}</button> <button type="button" class="act" id="kt-copy">${t.copy}</button>
        <small id="kt-msg" role="status"></small></section></details>
      <details data-part="portals"><summary>🏫 ${t.portals}</summary><section><div class="kt-portals">${PORTALS.map(([icon, name, url]) => `<a href="${url}"><span aria-hidden="true">${icon}</span> ${name}</a>`).join('')}</div></section></details>`;
    opened.forEach(p => panel.querySelector(`[data-part="${p}"]`).open = true);
  }

  // Page path only: query strings and hashes can hold private values
  const report = () => {
    const text = panel.querySelector('#kt-text').value.trim();
    if (!text) { panel.querySelector('#kt-msg').textContent = T[lang].empty; return null; }
    return `${panel.querySelector('#kt-kind').value}\n\n${text}\n\nPage: ${location.origin}${location.pathname}\nDate: ${new Date().toLocaleString('en-KE')}\nScreen: ${innerWidth}x${innerHeight}\nBrowser: ${navigator.userAgent}`;
  };

  // Same collection and fields as the Results Portal form, so the admin sees all reports together
  async function send(button, msg, body) {
    const value = id => panel.querySelector(id).value.trim();
    const name = value('#kt-name');
    if (name.length < 2) { msg.textContent = T[lang].noname; return; }
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const ref = 'PRB-' + [...crypto.getRandomValues(new Uint8Array(8))].map(n => letters[n % letters.length]).join('');
    const str = v => ({ stringValue: v });
    const fields = { ref: str(ref), name: str(name), contact: str(value('#kt-contact')), category: str(value('#kt-kind')), message: str(value('#kt-text')),
      diag: str((document.title + '\n' + body).slice(0, 1800)), lang: str(lang), uid: str(window._currentUser?.uid || ''), status: str('new'), at: { integerValue: String(Date.now()) } };
    button.disabled = true;
    msg.textContent = T[lang].sending;
    try {
      const res = await fetch(`${API}?documentId=${ref}&key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }), signal: AbortSignal.timeout(9000) });
      if (!res.ok) throw new Error(res.status + ' ' + await res.text());
      msg.textContent = T[lang].sent + ref;
      panel.querySelector('#kt-text').value = '';
    } catch (err) {
      // Fall back to email so the report is not lost
      console.warn('Report not saved:', err);
      location.href = `mailto:${EMAIL}?subject=${encodeURIComponent('Portal problem: ' + document.title)}&body=${encodeURIComponent(name + '\n' + body)}`;
      msg.textContent = T[lang].opened;
    }
    button.disabled = false;
  }

  const show = open => { panel.hidden = !open; btn.hidden = open; if (open) panel.querySelector('#kt-x').focus(); };
  btn.onclick = () => show(true);
  // Clicking outside closes the pop-up
  document.addEventListener('pointerdown', e => { if (!panel.hidden && !panel.contains(e.target)) show(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { show(false); btn.focus(); } });
  panel.addEventListener('change', e => { const k = e.target.dataset.pref; if (k) { prefs[k] = e.target.checked; apply(); } });
  panel.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lang) { lang = b.dataset.lang; save('kt-lang', lang); document.documentElement.lang = lang; draw(); translate(document.body); }
    else if (b.id === 'kt-x') show(false);
    else if (b.id === 'kt-size') { prefs.size = (prefs.size + 1) % 3; apply(); b.textContent = ['A', 'A+', 'A++'][prefs.size]; }
    else if (b.id === 'kt-reset') { Object.assign(prefs, { size: 0, contrast: false, links: false, motion: false, spacing: false }); apply(); draw(); }
    else if (b.id === 'kt-send' || b.id === 'kt-copy') {
      const body = report();
      if (!body) return;
      const msg = panel.querySelector('#kt-msg');
      if (b.id === 'kt-send') await send(b, msg, body);
      else { try { await navigator.clipboard.writeText(body); msg.textContent = T[lang].copied; } catch (err) { msg.textContent = body; } }
    }
  });

  apply();
  draw();
  if (lang === 'sw') { document.documentElement.lang = 'sw'; translate(document.body); }
  // Translate content that portals add after loading
  let timer;
  new MutationObserver(() => { if (lang === 'sw') { clearTimeout(timer); timer = setTimeout(() => translate(document.body), 300); } })
    .observe(document.body, { childList: true, subtree: true });
})();