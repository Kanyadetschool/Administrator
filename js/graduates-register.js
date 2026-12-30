// Graduates register: the permanent roll of everyone who has completed, one year at a time.
import { enrollmentRows, learnerStatus } from './enrollment-core.js';
import { animateGraduates } from './graduates-animation.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const no = v => String(v || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const nameOf = r => r['Official Student Name'] || r.Name || 'Unnamed learner';

const initials = r => nameOf(r).split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

// Runs on the MOE sign-in page: fills both fields from the #kk= part of the address.
const BOOKMARKLET = String.raw`javascript:(()=>{const m=location.hash.match(/kk=([^,&]*),([^&]+)/),p=document.querySelector('input[type=password]');if(!m||!p){alert('Open this page from a graduate record first.');return}const a=[...(p.form||document).querySelectorAll('input')].find(i=>i!==p&&(i.getAttribute('type')||'text')==='text');const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,decodeURIComponent(v));e.dispatchEvent(new Event('input',{bubbles:true}))};if(a)set(a,m[1]);set(p,m[2])})()`;

const CSS = `
.gr-av{flex:none;width:46px;height:46px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#f2c230;color:#1f3142;font-weight:700;font-size:14px;border:2px solid #fff}
.gr-av img{width:100%;height:100%;object-fit:cover}
.gr-dlg .gr-av{width:112px;height:112px;margin:12px auto 0;font-size:30px;border:5px solid #f5a623;background:#eef0f4;box-shadow:0 8px 18px rgba(20,48,107,.25)}
.gr{--navy:#2b4257;--deep:#1f3142;--sun:#f2c230;background:var(--navy);color:#fff;border-radius:14px;overflow:hidden;font-family:Montserrat,system-ui,sans-serif}
.gr-hero{position:relative;text-align:center;padding:76px 20px 64px;overflow:hidden}
.gr-hero svg{position:absolute;pointer-events:none}
.gr-wave{top:0;left:0;width:46%;height:100%}
.gr-sprig{width:210px;height:120px;right:-8px;bottom:-6px}
.gr-sprig.l{left:-8px;right:auto;transform:scaleX(-1)}
.gr-hero h3{position:relative;margin:0;color:#fff;font-size:clamp(30px,6vw,62px);font-weight:700;letter-spacing:.14em;text-shadow:0 4px 14px rgba(0,0,0,.35)}
.gr-hero p{position:relative;margin:10px 0 24px;letter-spacing:.3em;font-size:12px}
.gr-bar{position:relative;display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.gr-bar input,.gr-bar select,.gr-bar button{padding:11px 20px;border:0;border-radius:99px;background:var(--sun);color:var(--deep);font-family:inherit;font-size:13px;font-weight:600;box-shadow:0 6px 14px rgba(0,0,0,.28)}
.gr-bar input{background:#fff;width:min(280px,100%)}
.gr-bar button{cursor:pointer}
.gr-bm{padding:11px 20px;border:2px dashed var(--sun);border-radius:99px;color:#fff;font-weight:600;font-size:13px;cursor:grab;text-decoration:none}
.gr [data-list]{padding:0 28px 30px}
.gr-year{padding-top:26px;border-top:1px solid rgba(255,255,255,.2);margin-bottom:26px}
.gr-year h3{margin:0 0 14px;color:var(--sun);font-size:34px;text-align:center;letter-spacing:.2em}
.gr-year h3 small{display:block;color:#c9d6e2;font-size:12px;font-weight:400;letter-spacing:.08em}
/* grid rows read left to right in rank order */
.gr-roll{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.gr-name{display:flex;align-items:center;gap:12px;padding:12px 14px;border:0;border-radius:4px 22px;background:var(--deep);color:#fff;font-family:inherit;font-size:13px;font-weight:600;text-align:left;cursor:pointer;box-shadow:0 8px 16px rgba(0,0,0,.25)}
.gr-name:hover,.gr-name:focus-visible{background:var(--sun);color:#1f3142}
.gr-info{min-width:0;overflow-wrap:anywhere}.gr-info small{display:block;margin-top:3px;font-weight:400;font-size:11px;opacity:.75}
.gr [data-list]>p{text-align:center;padding-top:20px}
.gr-dlg{position:fixed;inset:0;margin:auto;width:min(960px,96vw);height:min(660px,94vh);max-height:94vh;overflow:hidden;padding:0;border:0;border-radius:20px;background:#f6f7fb;color:#14306b;box-shadow:0 40px 90px rgba(0,0,0,.6);font-family:Poppins,Montserrat,system-ui,sans-serif}
.gr-dlg[open]{display:grid;grid-template-columns:310px 1fr}
.gr-dlg::backdrop{background:rgba(10,16,30,.72);backdrop-filter:blur(6px)}
.gr-side{position:relative;overflow:auto;padding:38px 24px 24px;text-align:center;color:#fff;background:linear-gradient(165deg,#1d3f86,#0e1f49 70%)}
.gr-art{position:absolute;top:0;left:0;width:55%;opacity:.55;pointer-events:none}
.gr-side>:not(.gr-art){position:relative}
.gr-dots{display:flex;justify-content:center;gap:6px}
.gr-dots i{width:8px;height:8px;border-radius:50%;background:#f5a623}
.gr-dlg h4{margin:16px 0 4px;font-size:23px;line-height:1.2;color:#fff;overflow-wrap:anywhere}
.gr-sub{margin:0;color:#ffc53d;letter-spacing:.28em;text-transform:uppercase;font-size:11px}
.gr-dlg dl{margin:22px 0 0;text-align:left}
.gr-dlg dl div{padding:9px 14px;margin-top:8px;border-radius:12px;background:rgba(255,255,255,.1)}
.gr-dlg dt{font-size:10px;letter-spacing:.1em;text-transform:uppercase;opacity:.65}
.gr-dlg dd{margin:2px 0 0;font-weight:600;font-size:14px;overflow-wrap:anywhere}
.gr-main{overflow:auto;padding:22px 26px}
.gr-main form{display:flex;justify-content:flex-end;margin:0 0 6px}
.gr-x{width:34px;height:34px;border:0;border-radius:50%;background:#fff;color:#14306b;font-size:20px;cursor:pointer;box-shadow:0 2px 8px rgba(20,48,107,.18)}
.gr-placed{position:relative;padding:18px 20px;margin-bottom:18px;border-radius:16px;color:#3b2200;background:linear-gradient(120deg,#ffc53d,#f28c0f);box-shadow:0 12px 24px rgba(242,140,15,.3)}
.gr-placed small{display:block;font-size:10px;letter-spacing:.14em;text-transform:uppercase}
.gr-placed strong{display:block;font-size:26px;line-height:1.25}
.gr-placed span{display:inline-block;margin-top:6px;padding:2px 12px;border-radius:99px;background:#14306b;color:#fff;font-size:12px;font-weight:600}
.gr-placed p{margin:8px 0 0;font-size:13px}
.gr-dlg h5{margin:0 0 10px;font-size:13px;letter-spacing:.06em;text-transform:uppercase}
.gr-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin-bottom:14px}
.gr-stats div{padding:12px;border-radius:14px;background:#fff;text-align:center;box-shadow:0 4px 14px rgba(20,48,107,.08)}
.gr-stats b{display:block;font-size:28px;line-height:1.1}
.gr-stats span{font-size:11px;color:#7a849c}
.gr-subjects{list-style:none;margin:0 0 18px;padding:6px 14px;border-radius:14px;background:#fff;box-shadow:0 4px 14px rgba(20,48,107,.08)}
.gr-subjects li{display:grid;grid-template-columns:minmax(0,1.3fr) 1fr 40px 22px;align-items:center;gap:10px;padding:8px 0;font-size:12px}
.gr-subjects li+li{border-top:1px solid #eceff5}
.gr-subjects i{height:8px;border-radius:9px;background:linear-gradient(90deg,#2f7fc1,#7ec3ee) left/var(--w) 100% no-repeat #e9edf5}
.gr-subjects em{font-style:normal;font-weight:600;color:#c56a00}
.gr-subjects b{text-align:right}
.gr-moe{display:block;padding:12px;border-radius:99px;background:#14306b;color:#fff;text-align:center;text-decoration:none;font-weight:600;font-size:13px}
.gr-note{margin:8px 0 0;font-size:12px;color:#5b6783;text-align:center}
@media(prefers-reduced-motion:no-preference){.gr-dlg[open] .gr-subjects i{animation:grBar .9s .35s both}}
@keyframes grBar{from{background-size:0 100%}}
@media(max-width:700px){.gr-dlg{height:fit-content}.gr-dlg[open]{display:block;overflow:auto}.gr-side,.gr-main{overflow:visible}.gr-main{padding:16px}.gr-subjects li{grid-template-columns:minmax(0,1.4fr) .8fr 34px 18px;gap:7px}}
@media(max-width:640px){.gr-wave{width:70%;opacity:.45}.gr-sprig{width:120px}.gr [data-list]{padding:0 14px 20px}}`;

const leaf = (x, y, a, c) => `<path transform="translate(${x} ${y}) rotate(${a})" fill="${c}" d="M0 0Q22-17 52 0Q22 17 0 0Z"/>`;
const sprig = cls => `<svg class="gr-sprig ${cls}" viewBox="0 0 210 120" aria-hidden="true">${
  [[190,112,-165,'#f2c230'],[170,104,-120,'#d9a51f'],[145,100,-172,'#f2c230'],[125,92,-115,'#f2c230'],[100,92,-178,'#d9a51f'],[190,108,-100,'#5f86a3'],[150,110,155,'#5f86a3']]
    .map(l => leaf(...l)).join('')}</svg>`;
const HERO = `<header class="gr-hero">
  <svg class="gr-wave" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#f2c230" d="M0 0H62C50 12 74 18 48 24S38 52 20 62S10 90 0 92Z"/></svg>
  ${sprig('l')}${sprig('')}
  <h3>GRADUATES</h3><p>KANYADET SCHOOL ROLL OF HONOUR</p>`;

// Corner artwork: layered gradient rings and segments, soft shadows and dot grids.
const corner = cls => `<svg class="gr-art ${cls}" viewBox="0 0 200 200" aria-hidden="true">
<defs><linearGradient id="o${cls}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffc53d"/><stop offset="1" stop-color="#f28c0f"/></linearGradient>
<linearGradient id="b${cls}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7ec3ee"/><stop offset="1" stop-color="#1d5a9e"/></linearGradient>
<pattern id="d${cls}" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#c3c9d4"/></pattern></defs>
<rect x="78" y="6" width="70" height="62" fill="url(#d${cls})"/>
<g style="filter:drop-shadow(-3px 5px 5px rgba(20,40,80,.18))" fill="none">
<circle cx="18" cy="22" r="62" stroke="#fff" stroke-width="26"/><circle cx="18" cy="22" r="88" stroke="url(#o${cls})" stroke-width="9"/>
<path d="M0 0H64A64 64 0 0 1 0 64Z" fill="#eef0f4"/><path d="M58 0H104A46 46 0 0 1 58 46Z" fill="url(#b${cls})"/>
<path d="M0 66A44 44 0 0 1 44 110H0Z" fill="url(#o${cls})"/><circle cx="4" cy="132" r="25" stroke="url(#b${cls})" stroke-width="10"/>
<circle cx="132" cy="30" r="11" fill="url(#o${cls})"/></g></svg>`;

const record = r => `<div class="gr-side gr-body">${corner('tl')}
<div class="gr-dots"><i></i><i></i><i></i></div><div class="gr-av">${esc(initials(r))}</div><h4>${esc(nameOf(r))}</h4>
<p class="gr-sub">Class of ${esc(r.graduatedYear)}</p>
<dl>${[['Assessment No', r['Assessment No']], ['ULI', r.ULI], ['Graduated from', r.promotedFrom]]
  .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v || 'Not recorded')}</dd></div>`).join('')}</dl></div>
<div class="gr-main gr-body"><form method="dialog"><button class="gr-x" aria-label="Close">×</button></form>
<div data-exams></div>
<a class="gr-moe" href="https://selection-placement.kemis.go.ke/learners" target="_blank" rel="noopener">Copy number and open Learner Portal</a>
<p class="gr-note">Centre code: <strong data-centre></strong> <span data-copied role="status"></span></p></div>`;

const nameKey = v => String(v || '').toUpperCase().split(/[^A-Z]+/).filter(Boolean).sort().join(' ');

// National results saved by Kjsea-Results.html: 2025 sits in the old node, later years in their own.
async function loadExams({ db, ref, get }){
  const read = async p => (await get(ref(db, p))).val() || {};
  const [years, legacy, byYear] = await Promise.all(['adminPortal/assessmentYears', 'adminPortal/assessments', 'adminPortal/assessmentsByYear'].map(read));
  const nodes = { 'adminPortal/assessments': legacy };
  Object.keys(years).forEach(y => { nodes[`adminPortal/assessmentsByYear/${y}`] = byYear[y] || {}; });
  const sources = [['2025', 'adminPortal/assessments'], ...Object.keys(years).map(y => [y, `adminPortal/assessmentsByYear/${y}`])];
  const lists = await Promise.all(sources.map(async ([year, path]) =>
    Object.values(nodes[path]).filter(x => x && typeof x === 'object').map(x => ({ ...x, examYear: x.examYear || year }))));
  return lists.flat();
}

// Same rule as Enrollment, so older promotions without a saved graduation year still count.
function graduationYear(r){
  if(Number(r.graduatedYear) > 0) return Number(r.graduatedYear);
  const leftGrade9 = learnerStatus(r) === 'inactive' && /^Grade\s*9$/i.test(String(r.promotedFrom || '').trim());
  return leftGrade9 && Number(r.promotedForYear) > 0 ? Number(r.promotedForYear) - 1 : 0;
}

// KJSEA results are the benchmark: a year with results lists exactly its candidates.
// The registry adds details, and covers only the years that have no results yet.
function graduatesFrom(root, exams){
  const rows = enrollmentRows(root).rows;
  const sat = new Map(), years = new Set();
  exams.forEach(x => {
    const year = Number(x.examYear);
    if(!year || !x.fullName || !Object.keys(x.subjects || {}).length) return;
    const byNo = rows.find(r => no(x.assessmentNumber) && no(r['Assessment No']) === no(x.assessmentNumber));
    const named = byNo ? [] : rows.filter(r => nameKey(nameOf(r)) === nameKey(x.fullName));
    const known = byNo || (named.length === 1 ? named[0] : {});
    years.add(year);
    sat.set(`${year}|${no(x.assessmentNumber) || nameKey(x.fullName)}`, { ...known, 'Official Student Name': known['Official Student Name'] || x.fullName,
      'Assessment No': known['Assessment No'] || x.assessmentNumber, graduatedYear: year, promotedFrom: 'Grade 9', kjsea: true });
  });
  const grads = [...sat.values()];
  rows.forEach(r => {
    const earlier = Array.isArray(r.previousGraduatedYears) ? r.previousGraduatedYears.map(Number) : [];
    new Set([graduationYear(r), ...earlier]).forEach(y => { if(y > 0 && !years.has(y)) grads.push({ ...r, graduatedYear: y }); });
  });
  // Latest year first, then by name: CBE does not rank learners.
  grads.sort((a, b) => b.graduatedYear - a.graduatedYear || nameOf(a).localeCompare(nameOf(b)));
  return grads;
}

// Last good copy, so the page opens at once while fresh data loads. Cleared on sign-out.
const CACHE_KEY = 'kn_graduates_v2';
let cache;

export function clearGraduatesCache(){
  cache = null;
  try{ localStorage.removeItem(CACHE_KEY); }catch(e){}
}

// Keep only what the page shows: no guardian or contact details are stored on the device.
const slim = r => ({ 'Official Student Name': nameOf(r), 'Assessment No': r['Assessment No'] || '', graduatedYear: r.graduatedYear,
  promotedFrom: r.promotedFrom || r.Grade || '', ULI: r.ULI || '', _repeating: learnerStatus(r) === 'active' });

// Same list as the page below, for graduation clearance.
export async function loadGraduates(root, deps){
  return graduatesFrom(root, await loadExams(deps));
}

export async function renderGraduates(box, root, deps){
  const { db, ref, get } = deps;
  if(cache === undefined){
    try{ cache = JSON.parse(localStorage.getItem(CACHE_KEY)); }catch(e){ cache = null; }
  }
  // Repaint only when something changed, so an open record or a search is not reset for nothing.
  const show = data => {
    const sig = JSON.stringify(data);
    if(box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    paint(box, data, deps);
  };
  if(cache) show(cache);
  else if(!box.firstElementChild) box.innerHTML = '<p>Loading graduates…</p>';
  if(!root && cache) return; // the saved copy is already showing

  const run = box.dataset.run = String(Math.random());
  let examsFailed = false;
  const [exams, placements] = await Promise.all([
    loadExams({ db, ref, get }).catch(e => { examsFailed = true; console.warn('National results read failed', e); return []; }),
    get(ref(db, 'adminPortal/placements')).then(v => v.val() || {}).catch(() => cache?.placements || {})
  ]);
  if(box.dataset.run !== run) return; // a newer render has taken over
  if(examsFailed && cache) return; // keep the last good copy

  const data = { grads: graduatesFrom(root || {}, exams).map(slim), placements, examsFailed,
    exams: exams.map(({ examYear, fullName, assessmentNumber, totalPoints, centreCode, subjects, pathways }) =>
      ({ examYear, fullName, assessmentNumber, totalPoints, centreCode, subjects, pathways })) };
  if(!root && !data.grads.length) return; // wait for the registry before saying there are none
  if(root && !examsFailed){
    cache = data;
    try{ localStorage.setItem(CACHE_KEY, JSON.stringify(data)); }catch(e){} // full or blocked storage: memory copy still works
  }
  show(data);
}

function paint(box, { grads, exams, placements, examsFailed }, { db, ref, get, photo }){
  if(!grads.length){
    box.innerHTML = examsFailed
      ? '<p>Could not read national results, and the registry has no graduates yet. Check your access, then reopen this page.</p>'
      : '<p>No graduates recorded yet. Run the year-end promotion in Enrollment and they will appear here.</p>';
    return;
  }
  const years = [...new Set(grads.map(r => Number(r.graduatedYear)))].sort((a, b) => b - a);
  box.innerHTML = `<style>${CSS}</style><div class="gr">${HERO}
    <div class="gr-bar"><input type="search" placeholder="Search name or Assessment No" aria-label="Search graduates">
    <select aria-label="Graduation year"><option value="">All years</option>${years.map(y => `<option>${y}</option>`).join('')}</select>
    <button type="button">Download list</button>
    <a class="gr-bm" draggable="true">Fill MOE sign-in</a></div><p data-bm role="status">Drag “Fill MOE sign-in” to your bookmarks bar, once.</p></header>
    <div data-list></div></div><dialog class="gr-dlg"></dialog>`;
  const [search, select, dl, list, dlg] = ['input', 'select', '.gr-bar button', '[data-list]', 'dialog'].map(s => box.querySelector(s));
  let shown = [];

  // Swap initials for the learner's picture, using the portal's own photo lookup.
  const fill = (el, r) => photo(nameOf(r), r.promotedFrom || r.Grade, r['Assessment No']).then(src => {
    if(src) el.innerHTML = `<img src="${esc(src)}" alt="">`;
  }).catch(() => {});
  // Chips load their photo only when scrolled into view.
  const seen = new IntersectionObserver(entries => entries.forEach(en => {
    if(!en.isIntersecting) return;
    seen.unobserve(en.target);
    fill(en.target, grads[en.target.dataset.photo]);
  }), { rootMargin: '200px' });

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    shown = grads.filter(r => (!select.value || String(r.graduatedYear) === select.value) &&
      `${nameOf(r)} ${r['Assessment No'] || ''}`.toLowerCase().includes(q));
    list.innerHTML = years.map(y => {
      const group = shown.filter(r => Number(r.graduatedYear) === y);
      if(!group.length) return '';
      const repeating = group.filter(r => r._repeating).length;
      return `<section class="gr-year"><h3>${y}<small>${group.length} graduate${group.length === 1 ? '' : 's'}${repeating ? `, ${repeating} repeating` : ''}</small></h3><div class="gr-roll">${
        group.map(r => `<button type="button" class="gr-name" data-i="${grads.indexOf(r)}"><span class="gr-av" data-photo="${grads.indexOf(r)}">${esc(initials(r))}</span><span class="gr-info">${esc(nameOf(r))}<small>${esc(r['Assessment No'])}</small></span></button>`).join('')}</div></section>`;
    }).join('') || '<p>No graduate matches that search.</p>';
    seen.disconnect();
    list.querySelectorAll('[data-photo]').forEach(el => seen.observe(el));
  };

  list.addEventListener('click', e => {
    const btn = e.target.closest('[data-i]');
    if(!btn) return;
    const r = grads[btn.dataset.i];
    dlg.innerHTML = record(r);
    fill(dlg.querySelector('.gr-av'), r);
    const mine = exams.filter(x => (no(x.assessmentNumber) && no(x.assessmentNumber) === no(r['Assessment No'])) || nameKey(x.fullName) === nameKey(nameOf(r)));
    // Points are on an 8 point scale per subject.
    dlg.querySelector('[data-exams]').innerHTML = mine.map(x => {
      const subjects = Object.values(x.subjects || {});
      const top = Math.max(8, ...subjects.map(v => Number(v.points) || 0));
      return `<h5>${esc(x.examYear)} national assessment</h5>${Object.keys(x.pathways || {}).length ? `<div class="gr-stats">${Object.entries(x.pathways).map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')}</div>` : ''}
        <ul class="gr-subjects">${subjects.map(v => `<li><span>${esc(v.name || v.code)}</span><i style="--w:${Math.min(100, (Number(v.points) || 0) / top * 100)}%"></i><em>${esc(v.performanceLevel)}</em><b>${esc(v.points ?? '—')}</b></li>`).join('')}</ul>`;
    }).join('') || `<p>${examsFailed ? 'Could not read national results. Check your access, then reopen this page.' : 'No national results found for this learner.'}</p>`;
    // The portal needs its own sign-in, so hand over the KNEC number on the clipboard.
    const knec = mine[0]?.assessmentNumber || r['Assessment No'] || '';
    dlg.querySelector('.gr-moe').addEventListener('click', () => {
      const note = dlg.querySelector('[data-copied]');
      navigator.clipboard.writeText(String(knec))
        .then(() => { note.textContent = `Copied ${knec}. Paste it as the Assessment Number, then type centre code ${centre}.`; })
        .catch(() => { note.textContent = `Could not copy. The number is ${knec}.`; });
    });
    const centre = mine[0]?.centreCode || '42726221';
    dlg.querySelector('[data-centre]').textContent = centre;
    // Carried after the # (not sent to the server) for the "Fill MOE sign-in" bookmark to read.
    dlg.querySelector('.gr-moe').href += `#kk=${encodeURIComponent(knec)},${encodeURIComponent(centre)}`;
    const placed = placements[String(knec).replace(/[.#$\[\]\/\s]/g, '').toUpperCase()];
    if(placed) dlg.querySelector('[data-exams]').insertAdjacentHTML('beforebegin',
      `<div class="gr-placed"><small>Senior school placement, Grade 10 ${esc(placed.year)}</small><strong>${esc(placed.school)}</strong><span>${esc(placed.pathway)}</span><p>${esc(placed.subjects)}</p></div>`);
    dlg.showModal();
  });

  dl.addEventListener('click', () => {
    const cell = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [['Year', 'Name', 'Assessment No'], ...shown.map(r => [r.graduatedYear, nameOf(r), r['Assessment No']])]
      .map(row => row.map(cell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'graduates.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const bm = box.querySelector('.gr-bm'), bmNote = box.querySelector('[data-bm]');
  bm.setAttribute('href', BOOKMARKLET);
  bm.addEventListener('click', e => {
    e.preventDefault(); // it only works on the MOE page
    navigator.clipboard.writeText(BOOKMARKLET)
      .then(() => { bmNote.textContent = 'Code copied. Make a new bookmark and paste it as the URL.'; })
      .catch(() => { bmNote.textContent = 'Could not copy. Drag the button to your bookmarks bar instead.'; });
  });
  search.addEventListener('input', draw);
  select.addEventListener('change', draw);
  draw();
  animateGraduates(box);
}