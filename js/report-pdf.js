/**
 * report-pdf.js — ONE PDF layout for every filtered list in the admin portal.
 *
 * It is the Home Contacts report layout (landscape A4: navy/teal/gold edge decor, school header,
 * grey "REPORT INFORMATION" panel, navy table header with grey stripes, summary panel, notes,
 * signature + QR block, page footer), made generic so Enrollment, Students, Teachers, Results … can
 * all download the list they are CURRENTLY showing, filters included.
 *
 *   import { downloadReportPdf, collectFilterInfo } from './js/report-pdf.js';
 *   await downloadReportPdf({
 *     title: 'STUDENT ENROLLMENT REPORT', listHeading: 'ENROLLED LEARNERS', countNoun: 'LEARNER',
 *     fileName: 'enrollment', columns: [{ header: 'Student', width: 60 }, { header: 'Grade' }],
 *     body: [['A B', 'Grade 4'], …], info: [['Grade', 'All grades'], …],
 *     summary: [['Active', 40], …], preparedBy: 'name'
 *   });
 *
 * jsPDF + jspdf-autotable are loaded on demand if the page has not already loaded them.
 */

const SCHOOL_NAME = 'Kanyadet Primary & Junior School';
const SCHOOL_HEADER = 'KANYADET PRI & JUNIOR SCHOOL';
const SCHOOL_ADDRESS = 'P O BOX 45 40139 AKALA, KENYA';
const NAVY = [14, 63, 95], TEAL = [14, 154, 135], GOLD = [244, 180, 26], ORANGE = [237, 125, 36];
const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const AUTOTABLE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js';
const QR_URL = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';

const scriptPromises = new Map();
function loadScript(url){
  if(scriptPromises.has(url)) return scriptPromises.get(url);
  const pending = new Promise(resolve => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  scriptPromises.set(url, pending);
  return pending;
}

export async function ensurePdfLibs(){
  if(!(window.jspdf && window.jspdf.jsPDF)) await loadScript(JSPDF_URL);
  if(!(window.jspdf && window.jspdf.jsPDF)) return false;
  const probe = new window.jspdf.jsPDF();
  if(typeof probe.autoTable !== 'function') await loadScript(AUTOTABLE_URL);
  return typeof new window.jspdf.jsPDF().autoTable === 'function';
}

let logoPromise = null;
function schoolLogoDataUrl(){
  if(logoPromise) return logoPromise;
  logoPromise = new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try{
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if(!context){ resolve(null); return; }
        context.drawImage(image, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      }catch(error){ resolve(null); }
    };
    image.onerror = () => resolve(null);
    image.src = './images/logo.png';
  });
  return logoPromise;
}

async function loadQr(){
  if(typeof window.qrcode === 'function') return true;
  await loadScript(QR_URL);
  return typeof window.qrcode === 'function';
}
function drawQr(doc, text, x, y, size){
  if(typeof window.qrcode !== 'function') return false;
  try{
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), cell = size / n;
    doc.setFillColor(0, 0, 0);
    for(let r = 0; r < n; r++) for(let c = 0; c < n; c++){
      if(qr.isDark(r, c)) doc.rect(x + c * cell, y + r * cell, cell + 0.03, cell + 0.03, 'F');
    }
    return true;
  }catch(error){ return false; }
}

// Edge decor, kept inside the 12 mm side margins so it never touches the table (same as Home Contacts).
function drawDecor(doc, pageWidth, pageHeight, firstPage){
  const poly = (pts, style) => {
    const rel = [];
    for(let i = 1; i < pts.length; i++) rel.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    doc.lines(rel, pts[0][0], pts[0][1], [1, 1], style, style !== 'S');
  };
  const W = pageWidth, H = pageHeight;
  doc.setFillColor(232, 235, 238);
  poly([[W, 22], [W - 9, 31], [W - 9, 47], [W, 55]], 'F');
  poly([[0, H - 62], [6, H - 52], [0, H - 42]], 'F');
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 9, 9, 'F');
  poly([[W / 2 - 20, 0], [W / 2 + 30, 0], [W / 2 + 26, 3.4], [W / 2 - 16, 3.4]], 'F');
  poly([[0, 62], [4, 62], [7, 73], [4, 84], [0, 84]], 'F');
  doc.rect(W - 8, 60, 8, 7, 'F');
  doc.rect(W - 8, H - 52, 8, 8, 'F');
  doc.setFillColor(...TEAL);
  poly([[0, H - 18], [9, H - 9], [0, H]], 'F');
  poly([[W - 16, H], [W, H - 7], [W, H]], 'F');
  doc.setFillColor(...GOLD);
  doc.rect(W - 10, 70, 10, 9, 'F');
  doc.rect(0, 152, 9, 9, 'F');
  doc.setFillColor(...ORANGE);
  doc.rect(W / 2 - 26, 1.2, 2.6, 2.6, 'F');
  doc.rect(W - 5, H - 26, 3, 3, 'F');
  doc.setFillColor(...GOLD); doc.circle(4, 100, 2.6, 'F'); doc.circle(W - 4, 90, 1.8, 'F');
  doc.setFillColor(...ORANGE); doc.circle(7, 108, 1.2, 'F');
  doc.setFillColor(...NAVY);
  for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++) doc.circle(2.5 + i * 2.2, 14 + j * 2.2, 0.28, 'F');
  for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++) doc.circle(W - 11 + i * 2.2, 100 + j * 2.2, 0.28, 'F');
  doc.setDrawColor(...TEAL); doc.setLineWidth(0.3);
  if(firstPage) poly([[W - 47, 16], [W - 42, 9], [W - 32, 9], [W - 27, 16], [W - 32, 23], [W - 42, 23], [W - 47, 16]], 'S');
  doc.setDrawColor(...GOLD); doc.setLineWidth(0.25);
  doc.line(1.5, 40, 9, 32); doc.line(W - 8, 118, W - 1, 110);
  doc.rect(10, H - 9, 11, 5, 'S');
  doc.setFillColor(0, 0, 0);
  [7, 5, 6.5, 3.6, 6, 2.8, 5.5, 7, 4.2, 6, 2.4, 6.5, 5, 7, 3.2, 6, 4.6, 7, 2.8, 5.5, 6.5, 3.6, 7, 5]
    .forEach((w, i) => doc.rect(2.5, 92 + i * 2.2, w, 1.3, 'F'));
}

const slug = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Describes the filters currently applied inside `root` (a view/card element): every <select> becomes
 * "Label: chosen option" and every search/text input with text becomes "Search: text".
 * Hidden controls and controls that are not filters (marked data-pdf-ignore) are skipped.
 */
export function collectFilterInfo(root){
  const info = [];
  if(!root) return info;
  const visible = element => !element.hidden && element.offsetParent !== null && !element.closest('[hidden]');
  root.querySelectorAll('select').forEach(select => {
    if(select.hasAttribute('data-pdf-ignore') || !visible(select)) return;
    const selected = select.options[select.selectedIndex];
    if(!selected) return;
    const label = select.getAttribute('aria-label') || select.getAttribute('title') ||
      (select.options[0] && select.options[0].value === '' ? String(select.options[0].text).replace(/^all\s+/i, '') : '') ||
      select.id || 'Filter';
    info.push([label.replace(/^Filter by\s+/i, '').replace(/^./, c => c.toUpperCase()), selected.text.trim() || 'All']);
  });
  root.querySelectorAll('input[type="search"], input[type="text"]').forEach(input => {
    if(input.hasAttribute('data-pdf-ignore') || !visible(input)) return;
    const value = String(input.value || '').trim().replace(/\s+/g, ' ');
    if(value) info.push(['Search', value]);
  });
  // de-duplicate identical pairs (e.g. a control rendered twice)
  const seen = new Set();
  return info.filter(([k, v]) => { const key = k + '|' + v; if(seen.has(key)) return false; seen.add(key); return true; });
}

/**
 * Builds and downloads the report. Returns { pages, rows } or throws with a readable message.
 *   columns : [{ header, width?, halign? }]      ('#' is added automatically)
 *   body    : array of arrays (cell text; '\n' allowed), one per row, matching `columns`
 *   info    : [[label, value], …] shown in the REPORT INFORMATION panel (three per row)
 *   summary : [[label, value], …] up to 5 figures for the summary panel (optional)
 */
export async function downloadReportPdf(options){
  const {
    title = 'REPORT', listHeading = 'RECORDS', countNoun = 'RECORD', fileName = 'report',
    columns = [], body = [], info = [], summary = [], summaryTitle = 'SUMMARY',
    notes = 'This report lists the records shown under the filters above. It is confidential and for authorised school use only; please do not share or post it publicly. Downloads of this report are recorded in the school audit log.',
    pill = 'CONFIDENTIAL', preparedBy = '', refPrefix = 'RP', qrPrefix = 'KANYADET-REPORT',
    fontSize = 7.5, onDownloaded
  } = options || {};
  if(!body.length) throw new Error('There are no rows to put in the PDF for the current filters.');
  if(!(await ensurePdfLibs())) throw new Error('The PDF library could not be loaded. Check your connection and try again.');
  const schoolLogo = await schoolLogoDataUrl();
  await loadQr();

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const now = new Date();
  const dmy = now.toLocaleDateString('en-GB');
  const stamp = now.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const reportRef = `${refPrefix}-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}-${body.length}`;

  const pairs = [[`${countNoun.charAt(0)}${countNoun.slice(1).toLowerCase()}s listed`.replace(/^(.)/, c => c), String(body.length)], ['Generated', stamp]];
  info.forEach(pair => pairs.push(pair));
  if(preparedBy) pairs.push(['Prepared by', preparedBy]);
  const infoRowCount = Math.ceil(pairs.length / 3);
  const infoTop = 40, infoHeight = Math.max(20, 11.2 + infoRowCount * 5.6);
  const firstTableY = infoTop + infoHeight + 14;
  const compactTop = 22;

  const drawChrome = pageNo => {
    drawDecor(doc, pageWidth, pageHeight, pageNo === 1);
    if(pageNo === 1){
      if(schoolLogo) doc.addImage(schoolLogo, 'PNG', 14, 5, 25, 25);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(18);
      doc.text(SCHOOL_HEADER, pageWidth / 2, 13, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setTextColor(90, 90, 90); doc.setFontSize(9);
      doc.text(SCHOOL_ADDRESS, pageWidth / 2, 19.5, { align: 'center' });
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...TEAL); doc.setFontSize(12.5);
      doc.text(title, pageWidth / 2, 27, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setTextColor(110, 110, 110); doc.setFontSize(8);
      doc.text('| Generated: ' + dmy, pageWidth / 2, 32, { align: 'center' });
      doc.setFillColor(...TEAL); doc.rect(14, 35, pageWidth - 28, 0.5, 'F');
      doc.setFillColor(...NAVY); doc.rect(14, 34.8, 40, 1, 'F');

      doc.setFillColor(239, 239, 239); doc.rect(14, infoTop, pageWidth - 28, infoHeight, 'F');
      doc.setFont('helvetica', 'bold'); doc.setTextColor(30, 30, 30); doc.setFontSize(9.5);
      doc.text('REPORT INFORMATION', 19, infoTop + 6.5);
      doc.setFontSize(8.5); doc.setTextColor(40, 40, 40);
      pairs.forEach(([k, v], index) => {
        const r = Math.floor(index / 3), c = index % 3;
        const x = c === 0 ? 19 : (c === 1 ? 118 : 205), y = infoTop + 13 + r * 5.6;
        doc.setFont('helvetica', 'normal'); doc.text(k + ': ', x, y);
        const w = doc.getTextWidth(k + ': ');
        doc.setFont('helvetica', 'bold');
        const room = (c === 0 ? 92 : (c === 1 ? 84 : 70)) - w;
        doc.text(doc.splitTextToSize(String(v), Math.max(10, room))[0], x + w, y);
      });

      doc.setFont('helvetica', 'bold'); doc.setTextColor(30, 30, 30); doc.setFontSize(11);
      doc.text(listHeading, 14, infoTop + infoHeight + 8);
      doc.setFontSize(8.5); doc.setTextColor(...TEAL);
      doc.text(`${body.length} ${countNoun}${body.length === 1 ? '' : 'S'}`, pageWidth - 14, infoTop + infoHeight + 8, { align: 'right' });
    }else{
      if(schoolLogo) doc.addImage(schoolLogo, 'PNG', 14, 4, 12, 12);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(11);
      doc.text(SCHOOL_HEADER, pageWidth / 2, 10, { align: 'center' });
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...TEAL); doc.setFontSize(8.5);
      doc.text(`${title}  (continued)`, pageWidth / 2, 15, { align: 'center' });
      doc.setFillColor(...TEAL); doc.rect(14, 18, pageWidth - 28, 0.4, 'F');
      doc.setFillColor(...NAVY); doc.rect(14, 17.8, 30, 0.8, 'F');
    }
  };

  const columnStyles = { 0: { cellWidth: 8 } };
  columns.forEach((column, index) => {
    columnStyles[index + 1] = {};
    if(column.width) columnStyles[index + 1].cellWidth = column.width;
    if(column.halign) columnStyles[index + 1].halign = column.halign;
  });

  doc.autoTable({
    head: [['#', ...columns.map(c => c.header)]],
    body: body.map((row, index) => [index + 1, ...row.map(cell => cell == null ? '' : String(cell))]),
    theme: 'plain',
    startY: firstTableY,
    rowPageBreak: 'avoid',
    margin: { left: 14, right: 14, top: compactTop, bottom: 16 },
    styles: { fontSize, cellPadding: 2.2, overflow: 'linebreak', valign: 'top', textColor: [80, 80, 80] },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5, cellPadding: { top: 3, bottom: 3, left: 2.2, right: 2.2 } },
    alternateRowStyles: { fillColor: [239, 239, 239] },
    columnStyles,
    didDrawPage: data => drawChrome(data.pageNumber)
  });

  // Closing block: summary panel, notes, signature + QR (own page if it will not fit)
  let y = doc.lastAutoTable.finalY + 8;
  if(y + 66 > pageHeight - 14){
    doc.addPage();
    drawChrome(doc.getNumberOfPages());
    y = compactTop + 6;
  }
  const sx = 14, sw = pageWidth - 28;
  if(summary.length){
    const sh = 24;
    doc.setFillColor(240, 246, 253); doc.setDrawColor(...NAVY); doc.setLineWidth(0.35);
    doc.rect(sx, y, sw, sh, 'FD');
    doc.setFillColor(...TEAL); doc.rect(sx - 0.2, y, 1.6, sh, 'F');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(10);
    doc.text(summaryTitle, sx + 6, y + 7);
    if(pill){
      doc.setFontSize(8.5);
      const pw = doc.getTextWidth(pill) + 8;
      doc.setFillColor(...ORANGE); doc.roundedRect(sx + sw - pw - 6, y + 3.2, pw, 6.4, 3.2, 3.2, 'F');
      doc.setTextColor(255, 255, 255); doc.text(pill, sx + sw - pw / 2 - 6, y + 7.6, { align: 'center' });
    }
    const figures = summary.slice(0, 5);
    figures.forEach(([label, value], k) => {
      const x = sx + 6 + k * ((sw - 12) / Math.max(figures.length, 1));
      doc.setFont('helvetica', 'bold'); doc.setTextColor(20, 20, 20); doc.setFontSize(14);
      doc.text(String(value), x, y + 17);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(70, 70, 70); doc.setFontSize(7.5);
      doc.text(String(label), x, y + 21.5);
    });
    y += sh + 8;
  }

  doc.setFont('helvetica', 'bold'); doc.setTextColor(30, 30, 30); doc.setFontSize(10);
  doc.text('IMPORTANT NOTES', sx, y);
  doc.setFont('helvetica', 'italic'); doc.setTextColor(52, 73, 150); doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(notes, sw), sx, y + 5);
  y += 17;

  doc.setFont('helvetica', 'bold'); doc.setTextColor(0, 0, 0); doc.setFontSize(9);
  doc.text('Prepared by:', 14, y); doc.text('School Office:', 150, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(2.6); doc.setTextColor(120, 120, 120);
  const micro = ('KANYADET PRIMARY ' + reportRef + ' ').repeat(3);
  doc.text(micro, 14, y + 3); doc.text(micro, 150, y + 3);
  doc.setFontSize(7.5); doc.setTextColor(0, 0, 0);
  doc.text('Signature & Date: ' + dmy, 14, y + 8);
  doc.text('Signature & Stamp', 150, y + 8);
  const qrSize = 22, qrX = pageWidth - 14 - qrSize - 4;
  drawQr(doc, qrPrefix + '|' + reportRef, qrX, y - 6, qrSize);
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY); doc.setFontSize(6.5);
  doc.text(reportRef, qrX + qrSize / 2, y + qrSize - 3, { align: 'center' });

  const totalPages = doc.getNumberOfPages();
  for(let page = 1; page <= totalPages; page++){
    doc.setPage(page);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(140, 140, 140);
    doc.text(`${SCHOOL_NAME}  |  CONFIDENTIAL — FOR AUTHORISED SCHOOL USE  |  Generated: ${dmy}`, pageWidth / 2, pageHeight - 5, { align: 'center' });
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - 14, pageHeight - 5, { align: 'right' });
  }

  const filterSlug = info.map(([, v]) => slug(v)).filter(Boolean).join('-').slice(0, 60);
  doc.save(`${slug(fileName) || 'report'}${filterSlug ? '-' + filterSlug : ''}-${now.toISOString().slice(0, 10)}.pdf`);
  if(typeof onDownloaded === 'function'){ try{ onDownloaded({ rows: body.length, pages: totalPages, reportRef }); }catch(error){ /* audit is best-effort */ } }
  return { pages: totalPages, rows: body.length, reportRef };
}
