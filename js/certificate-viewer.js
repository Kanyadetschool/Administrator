/* Shared birth-certificate PDF viewer — the same full-screen viewer Home Contacts uses
   (PDF.js canvas, page/rotate/zoom controls, grade filter and previous/next learner).
   Requires window.pdfjsLib (already loaded by the portal page).

   const viewer = createCertificateViewer({
     getEntries: () => [{ key, name, grade, url, ... }],   // every learner that has a PDF (used for prev/next)
     photoCandidates: entry => ['./a.jpg', './b.png']       // optional: image URLs to try for the header photo
   });
   viewer.open(entry);  viewer.close();
*/
const CV_STYLE_ID = 'cv-viewer-styles';
const CV_DEFAULT_PHOTO = './Report-Cards/student_images/default.jpg';

function cvEsc(value){
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function cvInjectStyles(){
  if(document.getElementById(CV_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = CV_STYLE_ID;
  style.textContent = `
    .cv-overlay{position:fixed;inset:0;z-index:10050;display:none;background:rgba(0,0,0,.68);outline:none}
    .cv-overlay.open{display:flex}
    .cv-viewer{position:relative;width:100%;height:100%;display:flex;flex-direction:column;background:var(--surface,#fff);overflow:hidden;color:var(--text,#17324d)}
    .cv-head{display:flex;align-items:center;gap:.7rem;padding:.65rem 1.1rem;flex-shrink:0;background:var(--navy,#17324d);border-bottom:1px solid rgba(255,255,255,.08);color:#fff}
    .cv-head button{flex-shrink:0}
    .cv-head button:not([data-cv-close]){width:26px;height:26px;border-radius:6px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#fff;cursor:pointer}
    .cv-head select{color:#fff;background:rgba(255,255,255,.08);padding:.28rem .5rem;border:1px solid rgba(255,255,255,.18);border-radius:6px;font-size:.74rem;max-width:110px}
    .cv-head select option{color:#17324d;background:#fff}
    .cv-photo{width:40px;height:40px;flex-shrink:0;object-fit:cover;border-radius:8px;border:2px solid rgba(255,255,255,.2);background:#fff}
    .cv-tools{display:flex;align-items:center;gap:.45rem;flex-shrink:0;flex-wrap:wrap;background:var(--surface2,#f4f6f8);border-bottom:1px solid var(--border,#d8dee8);padding:.45rem 1rem}
    .cv-tools button,.cv-tools a{min-width:30px;height:30px;padding:0 7px;border-radius:6px;border:1px solid var(--border,#d8dee8);background:var(--surface,#fff);color:var(--navy,#17324d);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font:inherit}
    .cv-tools span{font-size:.78rem;font-weight:700;color:var(--navy,#17324d);min-width:38px;text-align:center}
    .cv-content{position:relative;flex:1;overflow:auto;background:#525659;display:flex;align-items:flex-start;justify-content:center;padding:1rem;min-height:0}
    .cv-content canvas{display:none;box-shadow:0 4px 32px rgba(0,0,0,.5);border-radius:3px;margin:auto;transform-origin:top center}
    .cv-error{display:none;color:#fca5a5;font-size:.9rem;padding:2rem;text-align:center;max-width:600px;line-height:1.6}
    .cv-error a{color:var(--gold,#d4af37);text-decoration:underline}
    .cv-spinner{display:none;margin:.4rem;color:var(--navy-lt,#39618a)}
    .cv-spinner svg{animation:cvSpin .8s linear infinite}
    @keyframes cvSpin{to{transform:rotate(360deg)}}
    @media(max-width:700px){.cv-head{gap:.4rem;padding:.5rem}.cv-head [data-cv-nav-grade]{max-width:80px}.cv-tools{gap:.25rem;padding:.35rem;justify-content:center}}
  `;
  document.head.appendChild(style);
}

export function createCertificateViewer({ getEntries, photoCandidates } = {}){
  cvInjectStyles();
  const overlay = document.createElement('div');
  overlay.className = 'cv-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Birth certificate viewer');
  overlay.tabIndex = -1;
  overlay.innerHTML = `
    <div class="cv-viewer">
      <div class="cv-head">
        <img data-cv-photo class="cv-photo" src="${CV_DEFAULT_PHOTO}" alt="">
        <div style="min-width:0;flex-shrink:1">
          <div data-cv-title style="font-size:.95rem;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Birth Certificate</div>
          <div style="display:flex;align-items:center;gap:.4rem;margin-top:.1rem">
            <span style="font-size:.67rem;color:rgba(255,255,255,.55)">Birth Certificate</span>
            <span style="font-size:.67rem;color:rgba(255,255,255,.3)">·</span>
            <span data-cv-grade style="font-size:.67rem;font-weight:700;color:var(--gold,#d4af37)"></span>
          </div>
        </div>
        <div style="width:1px;height:28px;background:rgba(255,255,255,.12);flex-shrink:0"></div>
        <select data-cv-nav-grade aria-label="Filter certificate navigation by grade"><option value="">All grades</option></select>
        <button type="button" data-cv-nav-prev title="Previous student" aria-label="Previous student">‹</button>
        <span data-cv-nav-counter style="font-size:.72rem;font-weight:700;color:rgba(255,255,255,.7);white-space:nowrap;min-width:38px;text-align:center">—/—</span>
        <button type="button" data-cv-nav-next title="Next student" aria-label="Next student">›</button>
        <div style="flex:1"></div>
        <button type="button" data-cv-close title="Close PDF viewer" aria-label="Close PDF viewer" style="width:32px;height:32px;border-radius:50%;background:var(--red,#c62828);color:#fff;border:0;cursor:pointer">✕</button>
      </div>
      <div class="cv-tools" aria-label="PDF controls">
        <button type="button" data-cv-page-prev title="Previous page" aria-label="Previous page">‹</button>
        <span data-cv-page-info>— / —</span>
        <button type="button" data-cv-page-next title="Next page" aria-label="Next page">›</button>
        <span style="width:1px;height:22px;background:var(--border,#d8dee8);min-width:0"></span>
        <button type="button" data-cv-rotate-ccw title="Rotate counter-clockwise" aria-label="Rotate counter-clockwise">↶</button>
        <button type="button" data-cv-rotate-cw title="Rotate clockwise" aria-label="Rotate clockwise">↷</button>
        <span data-cv-rotation>0°</span>
        <a data-cv-download download title="Download PDF" aria-label="Download PDF">⬇</a>
        <span class="cv-spinner" data-cv-spinner aria-label="Loading PDF">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83-2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
        </span>
        <span style="width:1px;height:22px;background:var(--border,#d8dee8);min-width:0"></span>
        <button type="button" data-cv-zoom-out title="Zoom out (-)" aria-label="Zoom out">−</button>
        <span data-cv-zoom-level>100%</span>
        <button type="button" data-cv-zoom-in title="Zoom in (+)" aria-label="Zoom in">+</button>
        <button type="button" data-cv-zoom-reset title="Fit page (0)" aria-label="Fit page">FIT</button>
      </div>
      <div class="cv-content" data-cv-content>
        <canvas data-cv-canvas aria-label="PDF page"></canvas>
        <div class="cv-error" data-cv-error role="alert"></div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const $ = sel => overlay.querySelector(sel);
  const photo = $('[data-cv-photo]'), title = $('[data-cv-title]'), gradeLabel = $('[data-cv-grade]');
  const navGrade = $('[data-cv-nav-grade]'), navPrev = $('[data-cv-nav-prev]'), navNext = $('[data-cv-nav-next]'), navCounter = $('[data-cv-nav-counter]');
  const pagePrev = $('[data-cv-page-prev]'), pageNext = $('[data-cv-page-next]'), pageInfo = $('[data-cv-page-info]');
  const rotateCcw = $('[data-cv-rotate-ccw]'), rotateCw = $('[data-cv-rotate-cw]'), rotationLabel = $('[data-cv-rotation]');
  const zoomOut = $('[data-cv-zoom-out]'), zoomIn = $('[data-cv-zoom-in]'), zoomReset = $('[data-cv-zoom-reset]'), zoomLevel = $('[data-cv-zoom-level]');
  const canvas = $('[data-cv-canvas]'), content = $('[data-cv-content]'), errorBox = $('[data-cv-error]'), spinner = $('[data-cv-spinner]');
  const download = $('[data-cv-download]');

  let pdfDoc = null, renderTask = null, currentPage = 1, rotation = 0, rendering = false, blobUrl = null, zoom = 1, loadToken = 0, current = null;
  const ZOOM_STEP = 0.2, ZOOM_MIN = 0.3, ZOOM_MAX = 4;

  const entries = () => (typeof getEntries === 'function' ? getEntries() : []).filter(entry => entry && entry.url);
  const sortedEntries = () => {
    const grade = navGrade.value;
    return entries().filter(entry => !grade || entry.grade === grade).sort((a, b) =>
      String(a.grade).localeCompare(String(b.grade), undefined, {numeric: true}) || String(a.name).localeCompare(String(b.name)));
  };

  function updateZoomBadge(){ zoomLevel.textContent = `${Math.round(zoom * 100)}%`; }
  function updateControls(){
    pageInfo.textContent = pdfDoc ? `${currentPage} / ${pdfDoc.numPages}` : '— / —';
    pagePrev.disabled = !pdfDoc || currentPage <= 1 || rendering;
    pageNext.disabled = !pdfDoc || currentPage >= pdfDoc.numPages || rendering;
    pagePrev.style.opacity = pagePrev.disabled ? '.35' : '1';
    pageNext.style.opacity = pageNext.disabled ? '.35' : '1';
    [rotateCcw, rotateCw, zoomOut, zoomIn, zoomReset].forEach(button => {
      button.disabled = !pdfDoc || rendering;
      button.style.opacity = button.disabled ? '.45' : '1';
    });
  }
  function computeScale(viewport){
    const padding = 32;
    const w = Math.max(content.clientWidth - padding, 100), h = Math.max(content.clientHeight - padding, 100);
    return Math.min(w / viewport.width, h / viewport.height, 3) * zoom;
  }

  async function renderPage(pageNumber){
    if(!pdfDoc || rendering) return;
    rendering = true;
    const token = loadToken;
    spinner.style.display = 'inline-flex';
    errorBox.style.display = 'none';
    canvas.style.display = 'none';
    updateControls();
    try{
      const page = await pdfDoc.getPage(pageNumber);
      if(token !== loadToken) return;
      const raw = page.getViewport({scale: 1, rotation});
      const viewport = page.getViewport({scale: computeScale(raw), rotation});
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      renderTask = page.render({canvasContext: ctx, viewport});
      await renderTask.promise;
      if(token !== loadToken) return;
      currentPage = pageNumber;
      canvas.style.display = 'block';
    }catch(error){
      if(token === loadToken && error.name !== 'RenderingCancelledException'){
        errorBox.textContent = `Could not render PDF page: ${error.message || error}`;
        errorBox.style.display = 'block';
      }
    }finally{
      if(token === loadToken){
        renderTask = null;
        rendering = false;
        spinner.style.display = 'none';
        updateControls();
      }
    }
  }

  function showLoadError(url, error){
    errorBox.replaceChildren();
    const message = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = 'Could not load PDF';
    message.append(strong, document.createElement('br'), document.createTextNode(error.message || String(error)));
    const link = document.createElement('a');
    link.href = url; link.target = '_blank'; link.rel = 'noopener';
    link.textContent = 'Try opening directly ↗';
    link.style.display = 'inline-block'; link.style.marginTop = '16px';
    errorBox.append(message, link);
    errorBox.style.display = 'block';
  }

  function resetDocument(){
    loadToken++;
    if(renderTask){ try{ renderTask.cancel(); }catch(e){} renderTask = null; }
    if(blobUrl){ URL.revokeObjectURL(blobUrl); blobUrl = null; }
    pdfDoc = null; rendering = false; currentPage = 1; rotation = 0; zoom = 1;
    rotationLabel.textContent = '0°';
    updateZoomBadge();
  }

  async function loadPdf(url, entry){
    resetDocument();
    const token = loadToken;
    updateControls();
    canvas.style.display = 'none';
    errorBox.style.display = 'none';
    spinner.style.display = 'inline-flex';
    download.href = url;
    download.download = `${entry.name || 'birth_certificate'}.pdf`;
    try{
      if(!window.pdfjsLib) throw new Error('PDF.js library is not available');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const response = await fetch(url, {cache: 'force-cache'});
      if(!response.ok) throw new Error(`HTTP ${response.status} — file not found`);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      if(token !== loadToken){ URL.revokeObjectURL(objectUrl); return; }
      blobUrl = objectUrl;
      download.href = objectUrl;
      const doc = await window.pdfjsLib.getDocument({url: objectUrl}).promise;
      if(token !== loadToken) return;
      pdfDoc = doc;
      requestAnimationFrame(() => renderPage(1));
    }catch(error){
      if(token === loadToken) showLoadError(url, error);
    }finally{
      if(token === loadToken) spinner.style.display = 'none';
    }
  }

  function refreshNavigation(){
    const all = entries();
    const grades = [...new Set(all.map(entry => entry.grade))].sort((a, b) => String(a).localeCompare(String(b), undefined, {numeric: true}));
    const chosen = navGrade.value;
    navGrade.innerHTML = '<option value="">All grades</option>' + grades.map(g => `<option value="${cvEsc(g)}">${cvEsc(g)}</option>`).join('');
    if(grades.includes(chosen)) navGrade.value = chosen;
    const list = sortedEntries();
    const index = list.findIndex(entry => current && entry.key === current.key);
    navCounter.textContent = index >= 0 ? `${index + 1} / ${list.length}` : '— / —';
    navPrev.disabled = index <= 0;
    navNext.disabled = index < 0 || index >= list.length - 1;
    navPrev.style.opacity = navPrev.disabled ? '.35' : '1';
    navNext.style.opacity = navNext.disabled ? '.35' : '1';
  }

  function setPhoto(entry){
    const candidates = [...((typeof photoCandidates === 'function' && photoCandidates(entry)) || []), CV_DEFAULT_PHOTO];
    let i = 0;
    photo.alt = `${entry.name} photo`;
    photo.onerror = () => {
      i++;
      if(i < candidates.length) photo.src = candidates[i];
      else photo.onerror = null;
    };
    photo.src = candidates[0];
  }

  function open(entry){
    if(!entry || !entry.url) return;
    current = entry;
    if(navGrade.value && navGrade.value !== entry.grade) navGrade.value = '';
    title.textContent = entry.name;
    gradeLabel.textContent = entry.grade;
    setPhoto(entry);
    refreshNavigation();
    overlay.classList.add('open');
    overlay.focus();
    requestAnimationFrame(() => loadPdf(entry.url, entry));
  }

  function close(){
    overlay.classList.remove('open');
    resetDocument();
    current = null;
    canvas.style.display = 'none';
    errorBox.style.display = 'none';
    spinner.style.display = 'none';
    download.removeAttribute('href');
    updateControls();
  }

  function move(direction){
    const list = sortedEntries();
    const index = list.findIndex(entry => current && entry.key === current.key);
    const next = list[index + direction];
    if(next) open(next);
  }

  const zoomTo = value => { if(!pdfDoc || rendering) return; zoom = Math.min(Math.max(value, ZOOM_MIN), ZOOM_MAX); updateZoomBadge(); renderPage(currentPage); };

  $('[data-cv-close]').addEventListener('click', close);
  overlay.addEventListener('click', event => { if(event.target === overlay) close(); });
  navGrade.addEventListener('change', () => {
    const list = sortedEntries();
    const index = list.findIndex(entry => current && entry.key === current.key);
    if(index < 0 && list.length) open(list[0]); else refreshNavigation();
  });
  navPrev.addEventListener('click', () => move(-1));
  navNext.addEventListener('click', () => move(1));
  pagePrev.addEventListener('click', () => { if(pdfDoc && !rendering && currentPage > 1) renderPage(currentPage - 1); });
  pageNext.addEventListener('click', () => { if(pdfDoc && !rendering && currentPage < pdfDoc.numPages) renderPage(currentPage + 1); });
  rotateCcw.addEventListener('click', () => { if(!pdfDoc || rendering) return; rotation = (rotation + 270) % 360; rotationLabel.textContent = `${rotation}°`; renderPage(currentPage); });
  rotateCw.addEventListener('click', () => { if(!pdfDoc || rendering) return; rotation = (rotation + 90) % 360; rotationLabel.textContent = `${rotation}°`; renderPage(currentPage); });
  zoomIn.addEventListener('click', () => zoomTo(zoom + ZOOM_STEP));
  zoomOut.addEventListener('click', () => zoomTo(zoom - ZOOM_STEP));
  zoomReset.addEventListener('click', () => zoomTo(1));
  content.addEventListener('wheel', event => {
    if((!event.ctrlKey && !event.metaKey) || !pdfDoc || rendering) return;
    event.preventDefault();
    zoomTo(zoom + (event.deltaY < 0 ? ZOOM_STEP * .5 : -ZOOM_STEP * .5));
  }, {passive: false});
  canvas.addEventListener('dblclick', event => {
    if(!pdfDoc || rendering) return;
    const levels = [1, 1.5, 2, 3];
    const oldRect = canvas.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    if(!oldRect.width || !oldRect.height) return;
    const fx = (event.clientX - oldRect.left) / oldRect.width, fy = (event.clientY - oldRect.top) / oldRect.height;
    zoom = levels.find(level => level > zoom + .05) || 1;
    updateZoomBadge();
    renderPage(currentPage).then(() => {
      const rect = canvas.getBoundingClientRect();
      content.scrollTo({
        left: Math.max(0, rect.width * fx - content.clientWidth / 2 + content.scrollLeft + (rect.left - contentRect.left)),
        top: Math.max(0, rect.height * fy - content.clientHeight / 2),
        behavior: 'smooth'
      });
    });
  });
  document.addEventListener('keydown', event => {
    if(!overlay.classList.contains('open')) return;
    if(['INPUT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName)) return;
    if(event.key === 'Escape'){ event.preventDefault(); event.stopPropagation(); close(); return; }
    if(document.activeElement && document.activeElement.tagName === 'SELECT') return;
    if(event.key === 'ArrowLeft'){ event.preventDefault(); move(-1); }
    else if(event.key === 'ArrowRight'){ event.preventDefault(); move(1); }
    else if(event.key === '+' || (event.key === '=' && event.shiftKey)) zoomTo(zoom + ZOOM_STEP);
    else if(event.key === '-') zoomTo(zoom - ZOOM_STEP);
    else if(event.key === '0') zoomTo(1);
  }, true);
  if(typeof ResizeObserver === 'function'){
    new ResizeObserver(() => { if(pdfDoc && !rendering && overlay.classList.contains('open')) renderPage(currentPage); }).observe(content);
  }
  updateControls();

  return { open, close, isOpen: () => overlay.classList.contains('open') };
}
