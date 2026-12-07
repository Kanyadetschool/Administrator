import {
  ENROLLMENT_NODE, enrollmentAssessmentNo, enrollmentKey, enrollmentMatchKey, enrollmentOnlyRecord,
  examSortKey, examGradeInfo, applyLatestExamGrade, enrollmentRows,
  canonicalAssessmentNo, reconcileReport, cleanResultsPlan, planPromotion, promotionUpdates,
  promotionYears, planUndoPromotion, undoPromotionUpdates, cleanClass
} from './enrollment-core.js';
import { downloadReportPdf, collectFilterInfo } from './report-pdf.js';
import { createCertificateViewer } from './certificate-viewer.js';
const ENROLLMENT_PRIVATE_PATH = 'enrollmentPrivate';
const PARENT_REQUEST_PATH = 'enrollmentRequests';      // admin writes  → parents read   (keyed by child)
const PARENT_SUBMISSION_PATH = 'enrollmentSubmissions'; // parents write → admin reviews (keyed by parent uid / child)
const phoneOk = value => /^\+?\d{9,13}$/.test(value);
// Fields a parent may supply. `legacy` = key used in the older studentContacts record.
// Home Contacts (home-contacts-view.js) is the single owner of these profile fields. A parent's Enrollment reply must never
// write them, otherwise two parent forms could leave two different values for the same learner.
const HOME_CONTACTS_OWNED = new Set(['dateOfBirth', 'guardianName', 'guardianPhone']);
const PARENT_FIELDS = [
  { key: 'officialName', label: 'Official name', group: 'Learner', max: 120 },
  { key: 'preferredName', label: 'Preferred name', group: 'Learner', max: 80 },
  { key: 'dateOfBirth', label: 'Date of birth', group: 'Learner', max: 10, legacy: 'dob', valid: enrollmentValidDob },
  { key: 'gender', label: 'Sex / gender', group: 'Learner', max: 40 },
  { key: 'nationality', label: 'Nationality', group: 'Learner', max: 80 },
  { key: 'homeLanguage', label: 'Home language(s)', group: 'Learner', max: 100 },
  { key: 'previousSchool', label: 'Previous school', group: 'Schooling', max: 160 },
  { key: 'lastGradeCompleted', label: 'Last grade completed', group: 'Schooling', max: 80 },
  { key: 'guardianName', label: 'Guardian name', group: 'Parent / guardian', max: 120, legacy: 'gn' },
  { key: 'guardianRelationship', label: 'Relationship', group: 'Parent / guardian', max: 60, legacy: 'gr' },
  { key: 'guardianPhone', label: 'Guardian phone', group: 'Parent / guardian', max: 40, legacy: 'gp', valid: phoneOk },
  { key: 'guardianEmail', label: 'Guardian email', group: 'Parent / guardian', max: 120, legacy: 'ge', valid: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
  { key: 'homeAddress', label: 'Home address', group: 'Parent / guardian', max: 300, legacy: 'address' },
  { key: 'emergencyContactName', label: 'Emergency contact', group: 'Emergency', max: 120, legacy: 'en' },
  { key: 'emergencyContactRelationship', label: 'Emergency relationship', group: 'Emergency', max: 60, legacy: 'er' },
  { key: 'emergencyContactPhone', label: 'Emergency phone', group: 'Emergency', max: 40, legacy: 'ep', valid: phoneOk },
  { key: 'emergencyAlert', label: 'Medical emergency alert', group: 'Health (admin-only)', max: 500, medical: true }

].filter(def => !HOME_CONTACTS_OWNED.has(def.key));


function enrollmentGrade(grade){
  const match = String(grade || '').match(/\bGrade\s*\d+\b/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}





// Assessment Nos are stored without "/" or "-" (so keys never need encoding).
function enrollmentCleanNo(value){
  const text = String(value || '').trim();
  return text.replace(/[\/\-]/g, '') || text;
}


function enrollmentProfileKey(value){
  return String(value || '').trim().replace(/[.#$\/\[\]]/g, '_');
}

function enrollmentContactKey(value){
  return String(value || '').trim().replace(/[.#$\/\[\]\s]/g, '_');
}

function enrollmentEscape(value){
  return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[char]));
}

function enrollmentPhotoPath(value){
  const path = String(value || '').trim();
  if(!path) return '';
  if(path.startsWith('//')) return '';
  if(/^https:\/\/[^\r\n"'<>]+$/i.test(path)) return path;
  return /^(?:\.\/|\/|Report-Cards\/|student_images\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\r\n"'<>]*$/i.test(path)
    ? path
    : '';
}

function enrollmentValidDob(value){
  const dob = String(value || '').trim();
  if(!dob) return true;
  const match = dob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match || dob > new Date().toISOString().slice(0, 10)) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) &&
    date.getMonth() === Number(match[2]) - 1 &&
    date.getDate() === Number(match[3]);
}

function enrollmentAgeText(value){
  const dob = String(value || '').trim();
  let y, m, d, match;
  if((match = dob.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))){ y = +match[1]; m = +match[2]; d = +match[3]; }
  else if((match = dob.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))){ d = +match[1]; m = +match[2]; y = +match[3]; }
  else return '';
  const born = new Date(y, m - 1, d);
  if(born.getFullYear() !== y || born.getMonth() !== m - 1 || born.getDate() !== d) return '';
  const now = new Date();
  let years = now.getFullYear() - y, months = now.getMonth() - (m - 1);
  if(now.getDate() < d) months--;
  if(months < 0){ years--; months += 12; }
  if(years < 0) return '';
  return `${years} yrs${months ? ` ${months} mths` : ''}`;
}

function enrollmentPhotoCandidates(row){
  const explicit = enrollmentPhotoPath(row.photoPath || row.photoUrl);
  const name = String(row['Official Student Name'] || row.Name || '').trim();
  const grade = enrollmentGrade(row.Grade || row.Class) || String(row.Grade || row.Class || '').trim();
  const candidates = [];
  if(explicit) candidates.push(explicit);
  [grade, row._gradeBase, enrollmentGrade(row._storedGrade)].filter(Boolean).forEach(folder => {
    if(!name) return;
    const encodedGrade = encodeURIComponent(folder);
    const encodedName = encodeURIComponent(name);
    candidates.push(
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.jpg`,
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.png`,
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.JPG`
    );
  });
  if(name){
    const encodedName = encodeURIComponent(name);
    candidates.push(
      `./Report-Cards/student_images/${encodedName}.jpg`,
      `./Report-Cards/student_images/${encodedName}.png`
    );
  }
  candidates.push('./Report-Cards/student_images/default.jpg');
  return [...new Set(candidates)];
}

function enrollmentInitials(name){
  return String(name || 'Student').trim().split(/\s+/).slice(0, 2)
    .map(part => part.charAt(0)).join('').toUpperCase() || 'ST';
}

let enrollmentModalSequence = 0;
let enrollmentModalLibraryReady = false;

function enrollmentDialogStyles(){
  if(document.getElementById('enrollment-dialog-styles')) return;
  const style = document.createElement('style');
  style.id = 'enrollment-dialog-styles';
  style.textContent = `
    .enrollment-modal{display:none}
    .enrollment-modal.is-open{display:block}
    .enrollment-modal__overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;overflow-y:auto;padding:20px;background:rgba(8,18,32,.62)}
    .enrollment-modal__overlay{backdrop-filter:blur(3px)}
    .enrollment-modal__container{width:100%;max-height:calc(100vh - 40px);overflow:auto;border:1px solid var(--border,#d8dee8);border-radius:18px;background:var(--surface,#fff);color:var(--text,#1d2733);box-shadow:0 28px 80px rgba(0,0,0,.4)}
    .enrollment-modal__header,.enrollment-modal__footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 22px}
    .enrollment-modal__header{position:sticky;top:0;z-index:2;background:var(--surface,#fff);border-bottom:1px solid var(--border,#d8dee8)}
    .enrollment-modal__footer{position:sticky;bottom:0;background:var(--surface,#fff);justify-content:flex-end;border-top:1px solid var(--border,#d8dee8)}
    .enrollment-modal__header h2{margin:0;font-size:1.1rem;font-weight:800;letter-spacing:-.01em}
    .enrollment-modal__content{padding:20px 22px}
    .enrollment-modal__content label{display:block;margin-bottom:12px;font-size:.72rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--text2,#5a6676)}
    .enrollment-modal__content input:not([type=checkbox]),.enrollment-modal__content select,.enrollment-modal__content textarea{display:block;width:100%;box-sizing:border-box;margin:6px 0 0;padding:10px 12px;border:1px solid var(--border,#ccd3dc);border-radius:10px;background:var(--input-bg,var(--surface,#fff));color:var(--text,inherit);font:inherit;font-size:.9rem;letter-spacing:0;text-transform:none;font-weight:500}
    .enrollment-modal__content input:focus,.enrollment-modal__content select:focus,.enrollment-modal__content textarea:focus{outline:none;border-color:var(--blue-lt,#5dade2);box-shadow:0 0 0 3px rgba(93,173,226,.25)}
    .enrollment-modal__close{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border:0;border-radius:8px;background:transparent;color:inherit;font-size:1.35rem;cursor:pointer}
    .enrollment-modal__close:hover{background:var(--surface2,#eef2f7)}
    .enrollment-modal__error{margin:0 22px 14px;padding:10px 12px;border-radius:10px;background:rgba(231,76,60,.12);color:var(--red,#b42318);font-size:.86rem}
    .enrollment-modal__footer button{height:38px;padding:0 18px;border:1px solid var(--border,#ccd3dc);border-radius:10px;background:var(--surface,#fff);color:inherit;cursor:pointer;font:inherit;font-size:.86rem;font-weight:600}
    .enrollment-modal__footer button:hover{background:var(--surface2,#eef2f7)}
    .enrollment-modal__footer button[type=submit]{border-color:transparent;background:linear-gradient(135deg,var(--green,#27ae60),var(--green-dk,#1d8a4e));color:#fff;font-weight:700}
    .enrollment-modal__footer button:focus-visible,.enrollment-modal__close:focus-visible{outline:3px solid #65a9df;outline-offset:2px}
    @media(max-width:600px){.enrollment-modal__overlay{padding:10px}.enrollment-modal__container{max-height:calc(100vh - 20px)}.enrollment-modal__content{padding:14px}}
  `;
  document.head.appendChild(style);
}

function enrollmentDialog(MicroModal, options){
  return new Promise((resolve, reject) => {
    if(!MicroModal || typeof MicroModal.show !== 'function' || typeof MicroModal.close !== 'function'){
      reject(new Error('The enrollment dialog library did not load. Refresh the page and retry.'));
      return;
    }
    enrollmentDialogStyles();
    if(!enrollmentModalLibraryReady){
      MicroModal.init({ disableScroll: true });
      enrollmentModalLibraryReady = true;
    }
    const id = `enrollment-dialog-${++enrollmentModalSequence}`;
    const width = Math.max(320, Math.min(Number(options.width) || 680, 960));
    const modal = document.createElement('div');
    modal.id = id;
    modal.className = 'enrollment-modal';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
      <div class="enrollment-modal__overlay" tabindex="-1" data-micromodal-close>
        <section class="enrollment-modal__container" role="dialog" aria-modal="true" aria-labelledby="${id}-title" style="max-width:${width}px">
          <header class="enrollment-modal__header">
            <h2 id="${id}-title">${enrollmentEscape(options.title || '')}</h2>
            <button type="button" class="enrollment-modal__close" aria-label="Close dialog" data-micromodal-close>×</button>
          </header>
          <form data-enrollment-dialog-form>
            <main class="enrollment-modal__content">${options.html || ''}</main>
            <p class="enrollment-modal__error" data-enrollment-dialog-error role="alert" aria-live="assertive" hidden></p>
            <footer class="enrollment-modal__footer">
              ${options.cancelText === false ? '' : `<button type="button" data-micromodal-close>${enrollmentEscape(options.cancelText || 'Cancel')}</button>`}
              <button type="submit">${enrollmentEscape(options.confirmText || 'Continue')}</button>
            </footer>
          </form>
        </section>
      </div>`;
    document.body.appendChild(modal);
    const form = modal.querySelector('[data-enrollment-dialog-form]');
    const errorBox = modal.querySelector('[data-enrollment-dialog-error]');
    let resultValue = null;
    let settled = false;
    const close = value => {
      resultValue = value;
      MicroModal.close(id);
    };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      errorBox.hidden = true;
      errorBox.textContent = '';
      try{
        const value = options.onConfirm ? await options.onConfirm(form, errorBox) : true;
        if(value === false) return;
        close(value === undefined ? true : value);
      }catch(error){
        errorBox.textContent = error && error.message || String(error);
        errorBox.hidden = false;
      }
    });
    try{
      MicroModal.show(id, {
        onClose: () => {
          if(!settled){
            settled = true;
            resolve(resultValue);
          }
          modal.remove();
        }
      });
      if(typeof options.onOpen === 'function') options.onOpen(modal);
    }catch(error){
      modal.remove();
      reject(error);
    }
  });
}

function enrollmentPageStyles(){
  if(document.getElementById('enrollment-page-styles')) return;
  const style = document.createElement('style');
  style.id = 'enrollment-page-styles';
  style.textContent = `
    .em{--em-r:14px;--em-ok:var(--green,#27ae60);--em-warn:var(--orange,#e67e22);--em-off:var(--text3,#8a97a6);display:flex;flex-direction:column;gap:16px}
    .em *{box-sizing:border-box}
    .em-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
    .em-title{margin:0;font-size:1.35rem;font-weight:800;letter-spacing:-.01em;color:var(--text)}
    .em-sub{margin-top:4px;font-size:.84rem;color:var(--text2);max-width:560px;line-height:1.45}
    .em-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .em-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--text);font:inherit;font-size:.82rem;font-weight:600;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,transform .1s,box-shadow .15s}
    .em-btn:hover:not(:disabled){border-color:var(--blue-lt,#5dade2);background:var(--surface2)}
    .em-btn:active:not(:disabled){transform:translateY(1px)}
    .em-btn:disabled{opacity:.5;cursor:not-allowed}
    .em-btn:focus-visible,.em-chip:focus-visible,.em-stat:focus-visible,.em-menu summary:focus-visible{outline:3px solid var(--blue-lt,#65a9df);outline-offset:2px}
    .em-btn--primary{border-color:transparent;background:linear-gradient(135deg,var(--green,#27ae60),var(--green-dk,#1d8a4e));color:#fff;box-shadow:0 4px 12px rgba(39,174,96,.28)}
    .em-btn--primary:hover:not(:disabled){background:linear-gradient(135deg,var(--green,#27ae60),var(--green-dk,#1d8a4e));filter:brightness(1.06);border-color:transparent}
    .em-btn--icon{width:36px;padding:0;font-size:1rem}
    .em-btn--sm{height:30px;padding:0 11px;font-size:.76rem;border-radius:8px}
    .em-btn--ok{border-color:transparent;background:var(--em-ok);color:#fff}
    .em-btn--ok:hover:not(:disabled){background:var(--green-dk,#1d8a4e);border-color:transparent}
    .em-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
    .em-stat{position:relative;display:flex;flex-direction:column;gap:6px;padding:14px 16px;border:1px solid var(--border);border-radius:var(--em-r);background:var(--surface);color:var(--text);text-align:left;font:inherit;cursor:pointer;overflow:hidden;transition:border-color .15s,transform .15s,box-shadow .15s}
    .em-stat::before{content:"";position:absolute;inset:0 auto 0 0;width:4px;background:var(--em-accent,var(--blue))}
    .em-stat:hover{transform:translateY(-2px);border-color:var(--em-accent,var(--blue))}
    .em-stat.is-on{border-color:var(--em-accent,var(--blue));box-shadow:0 0 0 1px var(--em-accent,var(--blue)) inset}
    .em-stat-label{font-size:.72rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text2)}
    .em-stat-value{font-size:1.75rem;font-weight:800;line-height:1;font-variant-numeric:tabular-nums}
    .em-stat--all{--em-accent:var(--blue,#2980b9)}.em-stat--active{--em-accent:var(--em-ok)}.em-stat--review{--em-accent:var(--em-warn)}.em-stat--inactive{--em-accent:var(--em-off)}
    .em-note{border:1px solid var(--border);border-left:4px solid var(--blue,#2980b9);border-radius:var(--em-r);background:var(--surface);padding:12px 16px;font-size:.82rem;color:var(--text2)}
    .em-note summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;color:var(--text);font-weight:700}
    .em-note summary::-webkit-details-marker{display:none}
    .em-note summary::after{content:"Show details";margin-left:auto;font-size:.72rem;font-weight:600;color:var(--blue-lt,#5dade2)}
    .em-note[open] summary::after{content:"Hide details"}
    .em-note p{margin:8px 0 0;line-height:1.5}
    .em-note-extra{margin-top:8px;font-size:.78rem;color:var(--text2)}
    .em-note-extra:empty{display:none}
    .em-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    .em-search{position:relative;flex:1 1 260px;max-width:420px}
    .em-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--text3);pointer-events:none}
    .em-search input{width:100%;height:38px;padding:0 12px 0 36px;border:1px solid var(--border);border-radius:10px;background:var(--input-bg,var(--surface));color:var(--text);font:inherit;font-size:.86rem}
    .em-search input:focus{outline:none;border-color:var(--blue-lt,#5dade2);box-shadow:0 0 0 3px rgba(93,173,226,.25)}
    .em-chips{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--border);border-radius:12px;background:var(--surface2)}
    .em-chip{height:30px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--text2);font:inherit;font-size:.78rem;font-weight:600;cursor:pointer;white-space:nowrap}
    .em-chip:hover{color:var(--text)}
    .em-chip.is-on{background:var(--surface);color:var(--text);box-shadow:0 1px 4px rgba(0,0,0,.14)}
    .em-chip b{margin-left:5px;font-weight:700;color:var(--text3);font-variant-numeric:tabular-nums}
    .em-count{margin-left:auto;font-size:.78rem;color:var(--text2)}
    .em-card{border:1px solid var(--border);border-radius:var(--em-r);background:var(--surface)}
    .em-table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed}
    .em-table th:nth-child(1){width:24%}.em-table th:nth-child(2){width:13%}.em-table th:nth-child(3){width:19%}.em-table th:nth-child(4){width:13%}.em-table th:nth-child(5){width:11%}.em-table th:nth-child(6){width:120px}.em-table th:nth-child(7){width:200px}
    .em-table tbody tr.em-row-click{cursor:pointer}
    .em-table th{position:sticky;top:0;z-index:1;padding:11px 14px;background:var(--surface2);border-bottom:1px solid var(--border);color:var(--text2);font-size:.7rem;font-weight:700;letter-spacing:.07em;text-align:left;text-transform:uppercase;white-space:nowrap}
    .em-table th:first-child{border-top-left-radius:var(--em-r)}.em-table th:last-child{border-top-right-radius:var(--em-r);text-align:right}
    .em-table td{padding:12px 14px;border-bottom:1px solid var(--border);vertical-align:middle;font-size:.86rem;color:var(--text)}
    .em-table tbody tr:last-child td{border-bottom:0}
    .em-table tbody tr:hover td{background:var(--surface2)}
    .em-table td.em-td-actions{text-align:right;white-space:nowrap}
    .em-person{display:flex;align-items:center;gap:12px;min-width:0}
    .em-avatar{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;overflow:hidden;background:var(--surface3,#e8eef5);color:var(--text2);font-size:.78rem;font-weight:800;box-shadow:0 0 0 2px var(--surface),0 0 0 4px var(--em-ring,var(--border))}
    .em-avatar img{width:100%;height:100%;object-fit:cover}
    .em-avatar[data-row]{cursor:zoom-in;transition:transform .15s ease}
    .em-avatar[data-row]:hover,.em-avatar[data-row]:focus-visible{transform:scale(1.08);outline:2px solid var(--blue,#2980b9);outline-offset:2px}
    .em-photo-box{position:fixed;inset:0;z-index:9500;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.82)}
    .em-photo-box.open{display:flex}
    .em-photo-card{position:relative;max-width:min(92vw,460px);width:100%;background:var(--surface,#fff);color:var(--text,#17324d);border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.5)}
    .em-photo-card img{display:block;width:100%;max-height:68vh;object-fit:contain;background:#111}
    .em-photo-info{padding:14px 18px 18px;display:grid;gap:6px}
    .em-photo-name{font-size:17px;font-weight:800}
    .em-photo-meta{display:flex;flex-wrap:wrap;gap:8px}
    .em-photo-meta span{padding:4px 10px;border-radius:999px;background:var(--surface2,#f4f6f8);border:1px solid var(--border,#d8dee8);font-size:12px;font-weight:700}
    .em-photo-close{position:absolute;top:8px;right:8px;width:34px;height:34px;border:0;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:20px;line-height:1;cursor:pointer}
    .em-person-text{min-width:0}
    .em-table td:hover .em-name,.em-table td:hover .em-uli,.em-table td:hover .em-grade{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere}
    .em-name{font-weight:700;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .em-meta{margin-top:2px;font-size:.74rem;color:var(--text2);font-variant-numeric:tabular-nums}
    .em-mono{font-variant-numeric:tabular-nums;font-weight:600}
    .em-uli{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.78rem;font-weight:600;letter-spacing:.01em}
    .em-grade{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle;padding:3px 10px;border-radius:8px;background:var(--surface3,#eef2f7);color:var(--text);font-size:.78rem;font-weight:700}
    .em-grade--warn{background:rgba(230,126,34,.14);color:var(--em-warn)}
    .em-pill{display:inline-flex;align-items:center;white-space:nowrap;gap:6px;padding:4px 10px;border-radius:999px;font-size:.74rem;font-weight:700;background:color-mix(in srgb,var(--em-pill) 15%,transparent);color:var(--em-pill)}
    .em-pill::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--em-pill)}
    button.em-pill{border:0;cursor:pointer;font-family:inherit}button.em-pill:hover{filter:brightness(.95);text-decoration:underline}
    .em-pill--active{--em-pill:var(--em-ok)}.em-pill--needs_review{--em-pill:var(--em-warn)}.em-pill--inactive{--em-pill:var(--em-off)}
    .em-muted{color:var(--text3)}
    .em-act{display:inline-flex;align-items:center;gap:6px;justify-content:flex-end}
    .em-menu{position:relative}
    .em-menu summary{list-style:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text2);cursor:pointer;font-size:1rem;line-height:1}
    .em-menu summary::-webkit-details-marker{display:none}
    .em-menu summary:hover,.em-menu[open] summary{background:var(--surface2);color:var(--text)}
    .em-menu-list{position:absolute;right:0;top:calc(100% + 6px);z-index:20;min-width:170px;padding:6px;border:1px solid var(--border-strong,var(--border));border-radius:12px;background:var(--surface);box-shadow:0 14px 36px rgba(0,0,0,.28);text-align:left}
    .em-menu-list button{display:block;width:100%;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:var(--text);font:inherit;font-size:.82rem;text-align:left;cursor:pointer}
    .em-menu-list button:hover{background:var(--surface2)}
    .em-menu-list button.is-warn{color:var(--em-warn)}
    .em-menu-list button.is-danger{margin-top:4px;border-top:1px solid var(--border);border-radius:0 0 8px 8px;color:var(--red,#e74c3c);font-weight:600}
    .em-menu-list button.is-danger:hover{background:rgba(231,76,60,.12)}
    .em-empty{padding:44px 16px;text-align:center;color:var(--text2)}
    .em-empty strong{display:block;margin-bottom:4px;color:var(--text);font-size:.95rem}
    .em-empty--err strong{color:var(--red,#e74c3c)}
    .em-skel{display:inline-block;height:12px;width:120px;border-radius:6px;background:linear-gradient(90deg,var(--surface2),var(--surface3,#dde5ee),var(--surface2));background-size:200% 100%;animation:em-sh 1.2s linear infinite}
    @keyframes em-sh{to{background-position:-200% 0}}
    .em-th{display:inline-flex;align-items:center;gap:5px;padding:0;border:0;background:none;color:inherit;font:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer}
    .em-th:hover{color:var(--text)}
    .em-th::after{content:"↕";font-size:.78rem;opacity:.35}
    th[aria-sort=ascending] .em-th::after{content:"↑";opacity:1;color:var(--blue-lt,#5dade2)}
    th[aria-sort=descending] .em-th::after{content:"↓";opacity:1;color:var(--blue-lt,#5dade2)}
    .em-select{height:38px;padding:0 10px;border:1px solid var(--border);border-radius:10px;background:var(--input-bg,var(--surface));color:var(--text);font:inherit;font-size:.82rem}
    .em-select:focus{outline:none;border-color:var(--blue-lt,#5dade2);box-shadow:0 0 0 3px rgba(93,173,226,.25)}
    .em-pager{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--border);font-size:.78rem;color:var(--text2)}
    .em-pager-l,.em-pager-r{display:flex;align-items:center;gap:8px}
    .em-pager .em-select{height:30px;font-size:.76rem}
    .em-pager:empty{display:none}
    .em-flag{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:999px;background:rgba(41,128,185,.14);color:var(--blue-lt,#5dade2);font-size:.66rem;font-weight:700;white-space:nowrap}
    .em-flag--reply{background:rgba(230,126,34,.16);color:var(--orange,#e67e22)}
    .em-btn .em-badge{min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--orange,#e67e22);color:#fff;font-size:.68rem;font-weight:800;display:inline-flex;align-items:center;justify-content:center}
    .em-ib{display:flex;flex-direction:column;gap:8px}
    .em-ib-row{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:var(--surface2)}
    .em-ib-main{flex:1;min-width:0}.em-ib-name{font-weight:800;color:var(--text)}
    .em-ib-meta{margin-top:2px;font-size:.76rem;color:var(--text2)}
    .em-dec{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
    .enrollment-modal__content .em-dec label{display:flex;align-items:center;gap:8px;margin:0;padding:9px 14px;border:1px solid var(--border);border-radius:10px;cursor:pointer;font-size:.82rem;font-weight:700;letter-spacing:0;text-transform:none;color:var(--text)}
    .enrollment-modal__content .em-dec input[type=radio]{display:inline-block;width:auto;margin:0}
    .em-diff{width:100%;border-collapse:collapse;font-size:.82rem}
    .em-diff th{padding:6px 8px;text-align:left;font-size:.66rem;letter-spacing:.06em;text-transform:uppercase;color:var(--text3);border-bottom:1px solid var(--border)}
    .em-diff td{padding:9px 8px;border-bottom:1px solid var(--border);vertical-align:top;word-break:break-word}
    .em-diff .em-old{color:var(--text3);text-decoration:line-through}.em-diff .em-new{color:var(--text);font-weight:700}
    .em-diff tr.is-same td{opacity:.55}.em-diff tr.is-bad .em-new{color:var(--red,#e74c3c)}
    .em-diff-grp td{padding-top:14px;font-size:.66rem;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--blue-lt,#5dade2);border-bottom:0}
    @media(max-width:1000px){.em-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:820px){
      .em-table{table-layout:auto}
      .em-th::after{display:none}
      .em-table thead{display:none}
      .em-table,.em-table tbody{display:block}
      .em-table tr{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;padding:14px;border-bottom:1px solid var(--border)}
      .em-table tbody tr:last-child{border-bottom:0}
      .em-table td{display:block;padding:0;border:0}
      .em-table tbody tr:hover td{background:transparent}
      .em-table td:first-child{grid-column:1/-1}
      .em-table td[data-label]::before{content:attr(data-label);display:block;margin-bottom:3px;font-size:.66rem;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--text3)}
      .em-table td.em-td-actions{grid-column:1/-1;text-align:left}
      .em-act{justify-content:flex-start}
      .em-menu-list{right:auto;left:0}
    }
    @media(max-width:520px){.em-actions{width:100%}.em-actions .em-btn{flex:1 1 auto}.em-chips{width:100%;overflow-x:auto}.em-count{display:none}.em-stat-value{font-size:1.45rem}}
    .enrollment-modal__content .ep{display:flex;flex-direction:column;gap:14px;text-align:left}
    .ep-hero{display:flex;align-items:center;gap:14px;padding:14px 16px;border:1px solid var(--border);border-radius:14px;background:linear-gradient(135deg,var(--surface2),var(--surface))}
    .ep-avatar{position:relative;overflow:hidden;flex:none;display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,var(--blue,#2980b9),var(--blue-dk,#1a5276));color:#fff;font-size:1.05rem;font-weight:800;letter-spacing:.02em;box-shadow:0 6px 16px rgba(41,128,185,.35)}
    .ep-avatar img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    .ep-hero-text{min-width:0;flex:1}
    .ep-hero-name{font-size:1.05rem;font-weight:800;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ep-hero-meta{margin-top:3px;font-size:.78rem;color:var(--text2);font-variant-numeric:tabular-nums}
    .ep-tags{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
    .ep-tag{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--surface3,#eef2f7);color:var(--text);font-size:.72rem;font-weight:700;white-space:nowrap}
    .ep-tag--active{background:rgba(39,174,96,.15);color:var(--green,#27ae60)}.ep-tag--needs_review{background:rgba(230,126,34,.15);color:var(--orange,#e67e22)}.ep-tag--inactive{background:rgba(138,151,166,.18);color:var(--text2)}
    .ep-nav{display:flex;gap:4px;padding:4px;border:1px solid var(--border);border-radius:12px;background:var(--surface2);overflow-x:auto}
    .ep-nav button{flex:1 1 auto;height:32px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--text2);font:inherit;font-size:.78rem;font-weight:600;cursor:pointer;white-space:nowrap}
    .ep-nav button:hover{color:var(--text)}
    .ep-nav button.is-on{background:var(--surface);color:var(--text);box-shadow:0 1px 4px rgba(0,0,0,.16)}
    .ep-body{position:relative;max-height:min(56vh,520px);overflow-y:auto;padding:2px 6px 2px 2px;scroll-behavior:smooth}
    .ep-sec{margin-bottom:26px}.ep-sec:last-child{margin-bottom:6px}
    .ep-sec-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}
    .ep-sec-icon{flex:none;display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9px;background:var(--surface3,#eef2f7);font-size:.95rem}
    .ep-sec-head h3{margin:0;font-size:.95rem;font-weight:800;color:var(--text)}
    .ep-sec-head p{margin:2px 0 0;font-size:.76rem;color:var(--text2)}
    .ep-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}
    .enrollment-modal__content .ep .ep-field{display:block;margin:0;font-size:.82rem;font-weight:600;letter-spacing:0;text-transform:none;color:var(--text)}
    .ep-span2{grid-column:1/-1}
    .ep-label{display:flex;align-items:center;gap:6px;min-height:18px}
    .ep-label em{margin-left:auto;padding:1px 7px;border-radius:999px;background:var(--surface3,#eef2f7);color:var(--text3);font-size:.64rem;font-style:normal;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
    .ep-req{color:var(--red,#e74c3c);font-style:normal;font-weight:800}
    .enrollment-modal__content .ep .ep-field input,.enrollment-modal__content .ep .ep-field textarea{margin:6px 0 0;padding:10px 12px;font-size:.88rem;font-weight:500;letter-spacing:0;text-transform:none;transition:border-color .15s,box-shadow .15s}
    .enrollment-modal__content .ep .ep-field textarea{min-height:76px;resize:vertical}
    .enrollment-modal__content .ep .ep-field input[aria-invalid=true],.enrollment-modal__content .ep .ep-field textarea[aria-invalid=true]{border-color:var(--red,#e74c3c);box-shadow:0 0 0 3px rgba(231,76,60,.18)}
    .ep-hint{display:flex;justify-content:space-between;gap:8px;margin-top:5px;font-size:.72rem;font-weight:400;color:var(--text3);line-height:1.4}
    .ep-callout{display:flex;gap:10px;padding:11px 13px;margin-bottom:14px;border:1px solid rgba(41,128,185,.28);border-radius:11px;background:rgba(41,128,185,.09);color:var(--text2);font-size:.78rem;line-height:1.5}
    .ep-medical{border:1px solid rgba(230,126,34,.35);border-left:4px solid var(--orange,#e67e22);border-radius:12px;background:rgba(230,126,34,.07);padding:12px 14px;margin-top:14px}
    .ep-medical summary{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none;font-size:.86rem;font-weight:800;color:var(--text)}
    .ep-medical summary::-webkit-details-marker{display:none}
    .ep-medical summary::after{content:"Show";margin-left:auto;font-size:.72rem;font-weight:700;color:var(--orange,#e67e22)}
    .ep-medical[open] summary::after{content:"Hide"}
    .ep-medical p{margin:8px 0 10px;font-size:.76rem;color:var(--text2);line-height:1.5}
    .ep-lock{padding:2px 8px;border-radius:999px;background:rgba(230,126,34,.18);color:var(--orange,#e67e22);font-size:.64rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase}
    @media(max-width:640px){.ep-grid{grid-template-columns:1fr}.ep-hero{flex-wrap:wrap}.ep-tags{justify-content:flex-start;width:100%}.ep-body{max-height:50vh}}
    @media(prefers-reduced-motion:reduce){.em-btn,.em-stat,.em-skel{transition:none;animation:none}.ep-body{scroll-behavior:auto}}
  `;
  document.head.appendChild(style);
}



// Birth certificate PDFs live at Report-Cards/student_pdf/<Grade>/<Name>.pdf (same lookup Home Contacts uses).
const enrollmentCertCache = new Map();   // cacheKey -> {url} | {url:'', error}
const enrollmentCertPending = new Map(); // cacheKey -> Promise
function enrollmentCertShortGrade(value){
  const match = String(value || '').match(/Grade\s*\d+/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}
function enrollmentCertCandidates(row){
  const name = String(row['Official Student Name'] || row.Name || '').trim();
  const grade = enrollmentCertShortGrade(row.Grade || row.Class);
  if(!name || !grade) return [];
  const base = `./Report-Cards/student_pdf/${encodeURIComponent(grade)}/${encodeURIComponent(name)}`;
  return [`${base}.pdf`, `${base}.PDF`];
}
function enrollmentCertKey(row){
  return enrollmentCertCandidates(row)[0] || '';
}
function enrollmentCertState(row){
  const key = enrollmentCertKey(row);
  if(!key) return 'none';
  const hit = enrollmentCertCache.get(key);
  if(!hit) return 'checking';
  if(hit.error) return 'error';
  return hit.url ? 'found' : 'missing';
}
function checkEnrollmentCert(row){
  const key = enrollmentCertKey(row);
  if(!key) return Promise.resolve({url:''});
  if(enrollmentCertCache.has(key)) return Promise.resolve(enrollmentCertCache.get(key));
  if(enrollmentCertPending.has(key)) return enrollmentCertPending.get(key);
  const request = (async () => {
    let lastError = null;
    for(const url of enrollmentCertCandidates(row)){
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try{
        const response = await fetch(url, {method:'HEAD', cache:'no-store', signal:controller.signal});
        if(response.ok) return {url};
      }catch(error){ lastError = error; }
      finally{ clearTimeout(timer); }
    }
    return lastError ? {url:'', error:lastError.message || String(lastError)} : {url:''};
  })().then(result => { enrollmentCertCache.set(key, result); return result; })
    .finally(() => enrollmentCertPending.delete(key));
  enrollmentCertPending.set(key, request);
  return request;
}

export async function renderEnrollmentManager(container, options){
  const {
    db, ref, get, remove, update, push, runTransaction, resultsPath,
    isAdmin: adminOption, canManageGrade, user, toast, MicroModal, XLSX, onReportDownloaded
  } = options;
  const isAdmin = typeof adminOption === 'function' ? adminOption : () => !!adminOption;
  const canManage = grade => isAdmin() || !!(canManageGrade && canManageGrade(grade));
  const notify = typeof toast === 'function' ? toast : () => {};
  let data = { rows: [], missingAssessmentNo: 0 };
  let root = {};

  enrollmentPageStyles();
  container.innerHTML = `
    <div class="em">
      <div class="em-head">
        <div>
          <h2 class="em-title">Student Enrollment</h2>
          <div class="em-sub">Student identity, current placement, and enrollment history—not exam results.</div>
        </div>
        <div class="em-actions">
          <button type="button" class="em-btn em-btn--icon" data-enrollment-refresh title="Refresh" aria-label="Refresh">↻</button>
          <button type="button" class="em-btn" data-em-export title="Export the filtered list">⬇ Export</button>
          <button type="button" class="em-btn" data-em-pdf title="Download the filtered list as a PDF report">📄 PDF</button>
          <button type="button" class="em-btn" data-enrollment-template style="display:none">⬇ Template</button>
          <button type="button" class="em-btn" data-enrollment-bulk style="display:none">⇪ Bulk add</button>
          <button type="button" class="em-btn" data-enrollment-backfill>Import learners for review</button>
          <button type="button" class="em-btn" data-enrollment-dedupe style="display:none">Remove duplicates</button>
          <button type="button" class="em-btn" data-enrollment-align style="display:none" title="Make Assessment Nos match the Results portal">Align with Results</button>
          <button type="button" class="em-btn" data-enrollment-sync style="display:none" title="Check every learner's records across all paths and synchronize them in one update">Sync all data</button>
          <button type="button" class="em-btn" data-enrollment-clean style="display:none" title="Remove “/” and “-” from Assessment Nos on exam records">🧹 Clean Results numbers</button>
          <button type="button" class="em-btn" data-enrollment-reconcile style="display:none" title="Find learners that do not match between Enrollment and Results">🔍 Reconcile</button>
          <button type="button" class="em-btn" data-enrollment-promote style="display:none" title="Move every active learner up one grade (year end)">⬆️ Year-end promotion</button>
          <button type="button" class="em-btn" data-enrollment-undo-promo style="display:none" title="Roll a year-end promotion back">↩ Undo promotion</button>
          <button type="button" class="em-btn em-btn--ok" data-enrollment-reinstate-all style="display:none" title="Reinstate every inactive learner in the current filter">↺ Reinstate all</button>
          <button type="button" class="em-btn em-btn--ok" data-enrollment-confirm-all style="display:none" title="Confirm every learner needing review in the current filter as actively enrolled">✔ Confirm all</button>
          <button type="button" class="em-btn" data-enrollment-leave-all style="display:none" title="Record a departure for every active learner in the current filter">🚪 Mark all as left</button>
          <button type="button" class="em-btn" data-em-inbox style="display:none">📥 Parent responses <span class="em-badge" data-em-inbox-n hidden></span></button>
          <button type="button" class="em-btn" data-em-request style="display:none" title="Ask parents to fill in their child’s details">📨 Request from parents</button>
          <button type="button" class="em-btn em-btn--primary" data-enrollment-add style="display:none">＋ Add student</button>
          <input type="file" data-enrollment-file accept=".csv,.xlsx,.xls" hidden>
        </div>
      </div>

      <div class="em-stats">
        <button type="button" class="em-stat em-stat--all" data-em-stat=""><span class="em-stat-label">Total learners</span><span class="em-stat-value" data-em-count="all">—</span></button>
        <button type="button" class="em-stat em-stat--active" data-em-stat="active"><span class="em-stat-label">Active</span><span class="em-stat-value" data-em-count="active">—</span></button>
        <button type="button" class="em-stat em-stat--review" data-em-stat="needs_review"><span class="em-stat-label">Needs review</span><span class="em-stat-value" data-em-count="needs_review">—</span></button>
        <button type="button" class="em-stat em-stat--inactive" data-em-stat="inactive"><span class="em-stat-label">Inactive</span><span class="em-stat-value" data-em-count="inactive">—</span></button>
      </div>

      <details class="em-note">
        <summary>ⓘ Imported learners need an administrator to confirm their current grade</summary>
        <p>Exam terms and grades are not used as enrollment data. Optional family details are stored separately from score records; medical alerts are administrator-only.</p>
        <p>For bulk additions, use the template; include name, Assessment No, current grade, and dates as YYYY-MM-DD. Photo URL/Path points to an image already hosted by the school.</p>
      </details>
      <div data-enrollment-summary class="em-note-extra"></div>

      <div class="em-bar">
        <label class="em-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" data-enrollment-search placeholder="Search name, Assessment No or ULI…  ( / )" aria-label="Search students">
        </label>
        <div class="em-chips" role="group" aria-label="Filter by status">
          <button type="button" class="em-chip" data-em-chip="">All</button>
          <button type="button" class="em-chip" data-em-chip="active">Active<b data-em-chipn="active"></b></button>
          <button type="button" class="em-chip" data-em-chip="needs_review">Needs review<b data-em-chipn="needs_review"></b></button>
          <button type="button" class="em-chip" data-em-chip="inactive">Inactive<b data-em-chipn="inactive"></b></button>
        </div>
        <select class="em-select" data-em-grade aria-label="Filter by grade"><option value="">All grades</option></select>
        <select class="em-select" data-em-age aria-label="Filter by age"><option value="">All ages</option></select>
        <select class="em-select" data-em-gradyear aria-label="Filter by graduation year"><option value="">All graduation years</option></select>
        <select class="em-select" data-em-uli aria-label="Filter by ULI"><option value="">All ULI</option><option value="has">Has ULI</option><option value="missing">Missing ULI</option><option value="std">Standard format (KEN…-#)</option><option value="nonstd">Not standard format</option></select>
        <select class="em-select" data-em-asm aria-label="Filter by Assessment No"><option value="">All Assessment Nos</option><option value="has">Has Assessment No</option><option value="missing">Missing Assessment No</option><option value="kan">KAN format (KAN…)</option><option value="notkan">Not KAN format</option><option value="mismatch">Differs from Results</option></select>
        <select class="em-select" data-em-cert aria-label="Filter by birth certificate"><option value="">All birth certs</option><option value="has">Has birth cert PDF</option><option value="missing">Missing birth cert PDF</option></select>
        <button type="button" class="em-btn em-btn--sm" data-em-clear hidden>✕ Clear filters</button>
        <select data-enrollment-status hidden>
          <option value="">All statuses</option><option value="active">Active</option><option value="needs_review">Needs review</option><option value="inactive">Inactive</option>
        </select>
        <span class="em-count" data-em-shown></span>
      </div>

      <div class="em-card">
        <table class="em-table">
          <thead><tr>
            <th data-em-th="name"><button type="button" class="em-th" data-em-sort="name">Student</button></th>
            <th data-em-th="assessment"><button type="button" class="em-th" data-em-sort="assessment">Assessment No</button></th>
            <th data-em-th="uli"><button type="button" class="em-th" data-em-sort="uli">ULI</button></th>
            <th data-em-th="grade"><button type="button" class="em-th" data-em-sort="grade">Grade</button></th>
            <th data-em-th="status"><button type="button" class="em-th" data-em-sort="status">Status</button></th>
            <th data-em-th="cert"><button type="button" class="em-th" data-em-sort="cert">Birth cert</button></th>
            <th>Actions</th>
          </tr></thead>
          <tbody data-enrollment-body><tr><td colspan="7" class="em-empty"><span class="em-skel"></span></td></tr></tbody>
        </table>
        <div class="em-pager" data-em-pager></div>
      </div>
    </div>`;

  const body = container.querySelector('[data-enrollment-body]');
  const photoBox = document.createElement('div');
  photoBox.className = 'em-photo-box';
  photoBox.setAttribute('role', 'dialog');
  photoBox.setAttribute('aria-modal', 'true');
  photoBox.innerHTML = `<div class="em-photo-card">
    <button type="button" class="em-photo-close" aria-label="Close photo">×</button>
    <img data-em-photo-img alt="">
    <div class="em-photo-info"><div class="em-photo-name" data-em-photo-name></div><div class="em-photo-meta" data-em-photo-meta></div></div>
  </div>`;
  container.appendChild(photoBox);
  const photoBoxImg = photoBox.querySelector('[data-em-photo-img]');
  const photoDobCache = new Map();
  let photoBoxToken = 0;
  const closePhotoBox = () => { photoBoxToken++; photoBox.classList.remove('open'); photoBoxImg.removeAttribute('src'); };
  photoBox.addEventListener('click', event => {
    if(event.target === photoBox || event.target.closest('.em-photo-close')) closePhotoBox();
  });
  document.addEventListener('keydown', event => {
    if(event.key === 'Escape' && photoBox.classList.contains('open')) closePhotoBox();
  });
  async function openPhotoBox(row, src){
    const token = ++photoBoxToken;
    const name = row['Official Student Name'] || row.Name || 'Unnamed student';
    const meta = photoBox.querySelector('[data-em-photo-meta]');
    const classText = row.Grade || row.Class || 'Class not set';
    const paint = ageText => { meta.innerHTML = `<span>🎓 ${enrollmentEscape(classText)}</span><span>🎂 ${enrollmentEscape(ageText)}</span>`; };
    photoBoxImg.src = src || './Report-Cards/student_images/default.jpg';
    photoBoxImg.alt = `${name} photo`;
    photoBoxImg.onerror = () => { photoBoxImg.onerror = null; photoBoxImg.src = './Report-Cards/student_images/default.jpg'; };
    photoBox.querySelector('[data-em-photo-name]').textContent = name;
    const asm = row['Assessment No'];
    if(photoDobCache.has(asm)) paint(photoDobCache.get(asm));
    else paint('Loading age…');
    photoBox.classList.add('open');
    photoBox.querySelector('.em-photo-close').focus();
    if(photoDobCache.has(asm)) return;
    let ageText = 'Age not recorded';
    try{
      const [profileSnap, contactSnap] = await Promise.all([
        get(ref(db, `enrollmentProfiles/${enrollmentProfileKey(asm)}`)),
        get(ref(db, `studentContacts/${enrollmentContactKey(asm)}`))
      ]);
      const profile = profileSnap.exists() ? profileSnap.val() || {} : {};
      const legacy = contactSnap.exists() ? contactSnap.val() || {} : {};
      ageText = enrollmentAgeText(Object.prototype.hasOwnProperty.call(profile, 'dateOfBirth') ? profile.dateOfBirth : legacy.dob) || ageText;
    }catch(error){
      console.warn('Could not load date of birth for photo view:', error);
    }
    photoDobCache.set(asm, ageText);
    if(token === photoBoxToken) paint(ageText);
  }
  const backfillButton = container.querySelector('[data-enrollment-backfill]');
  const alignState = { blocked: false };
  const dedupeButton = container.querySelector('[data-enrollment-dedupe]');
  const alignButton = container.querySelector('[data-enrollment-align]');
  const syncButton = container.querySelector('[data-enrollment-sync]');
  const cleanButton = container.querySelector('[data-enrollment-clean]');
  const reconcileButton = container.querySelector('[data-enrollment-reconcile]');
  const promoteButton = container.querySelector('[data-enrollment-promote]');
  const undoPromoButton = container.querySelector('[data-enrollment-undo-promo]');
  const reinstateAllButton = container.querySelector('[data-enrollment-reinstate-all]');
  const confirmAllButton = container.querySelector('[data-enrollment-confirm-all]');
  const leaveAllButton = container.querySelector('[data-enrollment-leave-all]');
  const addButton = container.querySelector('[data-enrollment-add]');
  const bulkButton = container.querySelector('[data-enrollment-bulk]');
  const templateButton = container.querySelector('[data-enrollment-template]');
  const bulkFile = container.querySelector('[data-enrollment-file]');
  const searchInput = container.querySelector('[data-enrollment-search]');
  const statusFilter = container.querySelector('[data-enrollment-status]');
  const summary = container.querySelector('[data-enrollment-summary]');
  const shownLabel = container.querySelector('[data-em-shown]');
  const gradeSelect = container.querySelector('[data-em-grade]');
  const clearButton = container.querySelector('[data-em-clear]');
  const exportButton = container.querySelector('[data-em-export]');
  const pdfButton = container.querySelector('[data-em-pdf]');
  const ageSelect = container.querySelector('[data-em-age]');
  const gradYearSelect = container.querySelector('[data-em-gradyear]');
  const uliSelect = container.querySelector('[data-em-uli]');
  const asmSelect = container.querySelector('[data-em-asm]');
  const certSelect = container.querySelector('[data-em-cert]');
  const ageState = { status: 'idle', profile: {}, contact: {} };   // idle | loading | ready | failed
  const ageOf = row => {
    const asm = row['Assessment No'];
    if(!asm || ageState.status !== 'ready') return null;
    const pKey = enrollmentProfileKey(asm);
    const text = enrollmentAgeText(pKey in ageState.profile ? ageState.profile[pKey] : ageState.contact[enrollmentContactKey(asm)]);
    return text ? parseInt(text, 10) : null;
  };
  const uliStandard = row => /^KEN\d{6}[A-Z0-9]{6,10}-\d$/i.test(String(row.ULI || '').trim());
  const uliMissing = row => !String(row.ULI || '').replace(/[\s\-–—]/g, '');
  const asmMissing = row => { const v = String(row['Assessment No'] || '').trim(); return !v || /^-+$/.test(v) || /^pending/i.test(v); };
  const asmIsKan = row => /^KAN/i.test(String(row['Assessment No'] || '').trim());
  const asmDiffers = row => !!row._resultsNo && enrollmentKey(row._resultsNo) !== enrollmentKey(row['Assessment No']);
  async function loadAges(){
    ageState.status = 'loading';
    try{
      const [profiles, contacts] = await Promise.all([get(ref(db, 'enrollmentProfiles')), get(ref(db, 'studentContacts'))]);
      const pick = (snapshot, field) => {
        const out = {};
        if(snapshot.exists()) Object.entries(snapshot.val() || {}).forEach(([key, value]) => {
          if(value && Object.prototype.hasOwnProperty.call(value, field)) out[key] = value[field];
        });
        return out;
      };
      ageState.profile = pick(profiles, 'dateOfBirth');
      ageState.contact = pick(contacts, 'dob');
      ageState.status = 'ready';
    }catch(error){
      console.warn('Could not load dates of birth for the age filter', error);
      ageState.status = 'failed';
    }
    renderRows();
  }
  const pager = container.querySelector('[data-em-pager]');
  const view = { sortKey: 'name', sortDir: 'asc', page: 1, pageSize: 100 };
  let filteredRows = [];
  const statusOrder = { needs_review: 0, active: 1, inactive: 2 };
  // "Graduated 2026" for an inactive learner who left through the year-end promotion (graduatedYear = the year they finished).
  // Year a learner graduated (0 = not a graduate). Saved graduatedYear first; older records fall back to "left Grade 9 in a
  // year-end promotion for year Y" => graduated Y-1.
  const graduationYearOf = row => {
    if(rowStatus(row) !== 'inactive') return 0;
    if(Number(row.graduatedYear) > 0) return Number(row.graduatedYear);
    if(Number(row.promotedForYear) > 0 && /^Grade\s*9$/i.test(String(row.promotedFrom || '').trim())) return Number(row.promotedForYear) - 1;
    return 0;
  };
  const graduatedLabel = row => graduationYearOf(row) ? `Graduated ${graduationYearOf(row)}` : '';
  // Graduation stamp that survives reinstatement: a repeater who was reinstated is Active again but stays stamped.
  const stampedGradYear = row => {
    if(Number(row.graduatedYear) > 0 && row.graduatedAt) return Number(row.graduatedYear);
    return graduationYearOf(row);
  };
  const repeaterNote = row => (rowStatus(row) !== 'inactive' && stampedGradYear(row)) ? `Graduated ${stampedGradYear(row)} · repeating` : '';
  const gradeOf = row => cleanClass(row.Grade || row.Class || '');
  // A grade is "known" (no confirmation needed) when the profile is confirmed, it comes from an exam, or the learner was promoted.
  const gradeKnown = row => row.enrollmentProfileConfirmed === true || row._gradeSource === 'exam' || Number(row.promotedForYear) > 0;
  const nameOf = row => String(row['Official Student Name'] || row.Name || '');
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const sortValue = {
    name: row => nameOf(row),
    assessment: row => String(row['Assessment No'] || ''),
    uli: row => String(row.ULI || ''),
    grade: row => gradeOf(row),
    status: row => statusOrder[rowStatus(row)] ?? 9,
    cert: row => ({found:'1', missing:'2', error:'3', checking:'4', none:'5'}[enrollmentCertState(row)] || '9')
  };
  function compareRows(a, b){
    const get = sortValue[view.sortKey] || sortValue.name;
    const x = get(a), y = get(b);
    const missingX = x === '' || x === 0, missingY = y === '' || y === 0;
    if(missingX !== missingY) return missingX ? 1 : -1;   // blanks always last
    const result = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return (view.sortDir === 'desc' ? -result : result) || collator.compare(nameOf(a), nameOf(b));
  }
  const resetPage = () => { view.page = 1; };
  const requestKey = row => enrollmentContactKey(row['Assessment No']);
  let requests = {};     // enrollmentRequests/{childKey}
  let submissions = [];  // flattened enrollmentSubmissions/{uid}/{childKey}
  let trafficOk = true;
  const inboxButton = container.querySelector('[data-em-inbox]');
  const requestButton = container.querySelector('[data-em-request]');
  const rowStatus = row => row.enrollmentStatus || (row._pendingBackfill ? 'needs_review' : 'active');
  const syncFilterUi = () => {
    container.querySelectorAll('[data-em-chip]').forEach(chip => chip.classList.toggle('is-on', chip.dataset.emChip === statusFilter.value));
    container.querySelectorAll('[data-em-stat]').forEach(card => card.classList.toggle('is-on', card.dataset.emStat === statusFilter.value && statusFilter.value !== ''));
  };
  const setStatusFilter = value => { statusFilter.value = value; syncFilterUi(); resetPage(); renderRows(); };
  container.querySelectorAll('[data-em-chip],[data-em-stat]').forEach(el =>
    el.addEventListener('click', () => setStatusFilter(el.dataset.emChip ?? el.dataset.emStat ?? '')));
  container.querySelectorAll('[data-em-sort]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.emSort;
    if(view.sortKey === key) view.sortDir = view.sortDir === 'asc' ? 'desc' : 'asc';
    else { view.sortKey = key; view.sortDir = 'asc'; }
    resetPage(); renderRows();
  }));
  gradeSelect.addEventListener('change', () => { resetPage(); renderRows(); });
  [ageSelect, uliSelect, asmSelect, gradYearSelect, certSelect].forEach(select => select.addEventListener('change', () => { resetPage(); renderRows(); }));
  clearButton.addEventListener('click', () => {
    searchInput.value = ''; gradeSelect.value = ''; statusFilter.value = '';
    ageSelect.value = ''; uliSelect.value = ''; asmSelect.value = ''; gradYearSelect.value = ''; certSelect.value = '';
    syncFilterUi(); resetPage(); renderRows(); searchInput.focus();
  });
  searchInput.addEventListener('keydown', event => {
    if(event.key === 'Escape' && searchInput.value){ searchInput.value = ''; resetPage(); renderRows(); }
  });
  if(!container._emKeys){
    container._emKeys = true;
    document.addEventListener('keydown', event => {
      if(event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if(!container.isConnected || container.offsetParent === null) return;
      if(/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable) return;
      event.preventDefault();
      searchInput.focus();
    });
  }
  if(!container._emMenuClose){
    container._emMenuClose = true;
    document.addEventListener('click', event => {
      container.querySelectorAll('.em-menu[open]').forEach(menu => { if(!menu.contains(event.target)) menu.removeAttribute('open'); });
    });
  }

  function formatDate(value){
    if(!value) return '—';
    const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }

  function parentFlag(row){
    const key = requestKey(row);
    if(submissions.some(sub => sub._key === key && sub.status === 'pending')) return '<span class="em-flag em-flag--reply">📥 Parent replied</span>';
    if(requests[key] && requests[key].status === 'open') return '<span class="em-flag">📨 Requested</span>';
    return '';
  }
  function requestItems(row){
    const open = requests[requestKey(row)]?.status === 'open';
    return [{ action: 'request', label: open ? 'Resend parent request' : 'Request parent update' }]
      .concat(open ? [{ action: 'cancelrequest', label: 'Cancel parent request' }] : []);
  }

  async function loadParentTraffic(){
    try{
      const [requestSnap, submissionSnap] = await Promise.all([
        get(ref(db, PARENT_REQUEST_PATH)), get(ref(db, PARENT_SUBMISSION_PATH))
      ]);
      requests = requestSnap.exists() ? requestSnap.val() || {} : {};
      const byParent = submissionSnap.exists() ? submissionSnap.val() || {} : {};
      submissions = Object.entries(byParent).flatMap(([uid, kids]) =>
        Object.entries(kids || {}).filter(([, value]) => value && typeof value === 'object')
          .map(([key, value]) => ({ ...value, _uid: uid, _key: key })));
      trafficOk = true;
    }catch(error){
      requests = {}; submissions = []; trafficOk = false;   // database rules not added yet
    }
  }

  async function requestFromParents(targetRows, scopeLabel){
    if(!isAdmin()) return;
    const list = targetRows.filter(row => !row._pendingBackfill && rowStatus(row) !== 'inactive' && requestKey(row));
    if(!list.length){ notify('No active learners to send a request for.', 'warning'); return; }
    const alreadyOpen = list.filter(row => requests[requestKey(row)]?.status === 'open').length;
    let message = '', dueDate = '';
    const ok = await enrollmentDialog(MicroModal, {
      title: 'Request details from parents',
      width: 560,
      html: `
        <div style="padding:12px 14px;margin-bottom:14px;border-radius:10px;background:rgba(41,128,185,.1);font-size:.86rem;line-height:1.5">
          This asks the parents of <strong>${list.length} learner${list.length === 1 ? '' : 's'}</strong>${scopeLabel ? ` (${enrollmentEscape(scopeLabel)})` : ''}
          to fill in their child’s details in the Parent Portal. Nothing is saved to the enrollment record until you review and approve each reply.
          ${alreadyOpen ? `<br>${alreadyOpen} already ha${alreadyOpen === 1 ? 's' : 've'} an open request; sending again starts a fresh round.` : ''}
        </div>
        <label for="enrollment-req-message">Message to parents (optional)<textarea id="enrollment-req-message" maxlength="300" placeholder="e.g. Please update your child’s details before the start of Term 1."></textarea></label>
        <label for="enrollment-req-due">Reply by (optional)<input id="enrollment-req-due" type="date" min="${new Date().toISOString().slice(0, 10)}"></label>`,
      confirmText: `Send to ${list.length} parent${list.length === 1 ? '' : 's'}`,
      onConfirm: form => {
        message = String(form.querySelector('#enrollment-req-message')?.value || '').trim();
        dueDate = String(form.querySelector('#enrollment-req-due')?.value || '').trim();
        return true;
      }
    });
    if(!ok) return;
    const now = Date.now();
    const currentUser = user() || {};
    const actor = currentUser.name || currentUser.displayName || currentUser.email || 'Admin';
    const requestId = `rq${now}`;
    try{
      for(let start = 0; start < list.length; start += 200){
        const updates = {};
        list.slice(start, start + 200).forEach(row => {
          updates[`${PARENT_REQUEST_PATH}/${requestKey(row)}`] = {
            id: requestId, status: 'open', asm: String(row['Assessment No'] || '').trim(),
            childName: nameOf(row), grade: gradeOf(row), message, dueDate,
            requestedAt: now, requestedBy: actor, requestedByUid: currentUser.uid || ''
          };
        });
        await update(ref(db), updates);
      }
      notify(`Request sent for ${list.length} learner${list.length === 1 ? '' : 's'}. Parents will see it in the Parent Portal.`, 'success');
      await load();
    }catch(error){
      notify('Could not send the request: ' + error.message + ' (check the enrollmentRequests database rules).', 'error');
    }
  }

  async function cancelParentRequest(row){
    const confirmed = await enrollmentDialog(MicroModal, {
      title: 'Cancel parent request?',
      html: `<p>Parents of <strong>${enrollmentEscape(nameOf(row))}</strong> will no longer see the request. Replies already sent stay in Parent responses.</p>`,
      confirmText: 'Cancel request', cancelText: 'Keep',
      onConfirm: () => true
    });
    if(!confirmed) return;
    await update(ref(db), { [`${PARENT_REQUEST_PATH}/${requestKey(row)}`]: null });
    notify('Parent request cancelled.', 'success');
    await load();
  }

  async function openInbox(){
    while(true){
      const pending = submissions.filter(sub => sub.status === 'pending')
        .sort((a, b) => Number(b.submittedAt || 0) - Number(a.submittedAt || 0));
      let picked = null;
      await enrollmentDialog(MicroModal, {
        title: `Parent responses${pending.length ? ` (${pending.length})` : ''}`,
        width: 700, cancelText: false, confirmText: 'Close',
        html: pending.length ? `<div class="em-ib">${pending.map((sub, i) => `
          <div class="em-ib-row">
            <div class="em-ib-main">
              <div class="em-ib-name">${enrollmentEscape(sub.childName || sub.asm || sub._key)}</div>
              <div class="em-ib-meta">${enrollmentEscape(sub.grade || '')} · ${enrollmentEscape(sub.parentName || sub.parentEmail || 'Parent')}${sub.submittedAs ? ` (${enrollmentEscape(sub.submittedAs)})` : ''} · ${enrollmentEscape(formatDate(sub.submittedAt))}${requests[sub._key]?.id === sub.requestId ? '' : ' · <span style="color:var(--orange,#e67e22)">no matching request</span>'}</div>
            </div>
            <button type="button" class="em-btn em-btn--sm" data-em-review="${i}">Review</button>
          </div>`).join('')}</div>`
          : '<div class="em-empty"><strong>No replies waiting</strong>Parent replies appear here for you to review.</div>',
        onOpen: modal => modal.querySelectorAll('[data-em-review]').forEach(button =>
          button.addEventListener('click', () => { picked = pending[Number(button.dataset.emReview)]; MicroModal.close(modal.id); })),
        onConfirm: () => true
      });
      if(!picked) return;
      await reviewSubmission(picked);
    }
  }

  async function reviewSubmission(sub){
    const asm = String(sub.asm || '').trim() || sub._key;
    const profileKey = enrollmentProfileKey(asm);
    const contactKey = enrollmentContactKey(asm);
    const row = data.rows.find(item => requestKey(item) === sub._key);
    const [profileSnap, medicalSnap, contactSnap] = await Promise.all([
      get(ref(db, `enrollmentProfiles/${profileKey}`)),
      get(ref(db, `enrollmentMedical/${profileKey}`)),
      get(ref(db, `studentContacts/${contactKey}`))
    ]);
    const existing = profileSnap.exists() ? profileSnap.val() || {} : {};
    const medical = medicalSnap.exists() ? medicalSnap.val() || {} : {};
    const legacy = contactSnap.exists() ? contactSnap.val() || {} : {};
    const currentOf = def => {
      if(def.medical) return medical.emergencyAlert || '';
      if(def.key === 'officialName') return existing.officialName || (row ? nameOf(row) : '') || '';
      return Object.prototype.hasOwnProperty.call(existing, def.key) ? existing[def.key] : (def.legacy ? legacy[def.legacy] : '') || '';
    };
    const submitted = sub.data && typeof sub.data === 'object' ? sub.data : {};
    const items = PARENT_FIELDS.map(def => {
      const raw = String(submitted[def.key] ?? '').trim().slice(0, def.max);
      if(!raw) return null;
      const bad = def.valid ? !def.valid(raw) : false;
      const old = String(currentOf(def) || '').trim();
      return { def, value: raw, old, bad, changed: raw !== old };
    }).filter(Boolean);
    const changed = items.filter(item => item.changed && !item.bad);
    let lastGroup = '';
    const tableRows = items.map(item => {
      const head = item.def.group !== lastGroup ? `<tr class="em-diff-grp"><td colspan="3">${enrollmentEscape(lastGroup = item.def.group)}</td></tr>` : '';
      const box = item.bad ? '<span title="Invalid format">⚠</span>'
        : item.changed ? `<input type="checkbox" data-em-field="${item.def.key}" checked aria-label="Apply ${enrollmentEscape(item.def.label)}">` : '<span class="em-muted">=</span>';
      return `${head}<tr class="${item.bad ? 'is-bad' : item.changed ? '' : 'is-same'}">
        <td style="width:34px">${box}</td>
        <td style="width:34%"><strong>${enrollmentEscape(item.def.label)}</strong>${item.bad ? '<div style="font-size:.72rem">Invalid format — cannot be applied</div>' : ''}</td>
        <td>${item.old && item.changed ? `<div class="em-old">${enrollmentEscape(item.old)}</div>` : ''}<div class="em-new">${enrollmentEscape(item.value)}</div>${item.changed ? '' : '<div class="em-muted" style="font-size:.72rem">Same as on file</div>'}</td>
      </tr>`;
    }).join('');
    const RETURNABLE = ['preferredName','nationality','homeLanguage','previousSchool','lastGradeCompleted','gender','homeAddress'];
    const returnBoxes = PARENT_FIELDS.filter(def => RETURNABLE.includes(def.key)).map(def => {
      const item = items.find(entry => entry.def.key === def.key);
      return `<label style="display:flex;gap:8px;align-items:center;font-size:.82rem;margin:3px 0"><input type="checkbox" data-em-return-field="${def.key}"${item && item.bad ? ' checked' : ''}> ${enrollmentEscape(def.label)}${item ? '' : ' <span class="em-muted">(left blank)</span>'}</label>`;
    }).join('');
    const decision = await enrollmentDialog(MicroModal, {
      title: `Review: ${sub.childName || asm}`,
      width: 760,
      html: `
        <div style="margin-bottom:12px;font-size:.84rem;color:var(--text2)">
          Sent by <strong style="color:var(--text)">${enrollmentEscape(sub.parentName || 'Parent')}</strong>${sub.submittedAs ? ` (${enrollmentEscape(sub.submittedAs)})` : ''} · ${enrollmentEscape(sub.parentEmail || '')} · ${enrollmentEscape(formatDate(sub.submittedAt))}.
          Check that this person is the learner’s parent or guardian before applying.
        </div>
        <div class="em-dec">
          <label><input type="radio" name="em-decision" value="apply" checked> Apply selected changes</label>
          <label><input type="radio" name="em-decision" value="return"> Ask parent to correct</label>
        </div>
        <div data-em-apply>${items.length ? `<table class="em-diff"><thead><tr><th></th><th>Field</th><th>Parent’s answer</th></tr></thead><tbody>${tableRows}</tbody></table>` : '<p>The parent did not enter any details.</p>'}
          ${items.length && !changed.length ? '<p class="em-muted" style="margin-top:10px">Nothing differs from what is already on file. Applying marks this reply as reviewed.</p>' : ''}</div>
        <div data-em-return hidden><div style="margin-bottom:10px"><strong style="font-size:.84rem">Which fields should the parent correct?</strong>${returnBoxes}</div><label for="em-return-reason">What should the parent correct?<textarea id="em-return-reason" maxlength="300" placeholder="e.g. The guardian phone number is missing a digit."></textarea></label></div>`,
      confirmText: 'Save decision',
      onOpen: modal => {
        const apply = modal.querySelector('[data-em-apply]'), back = modal.querySelector('[data-em-return]');
        modal.querySelectorAll('input[name="em-decision"]').forEach(radio => radio.addEventListener('change', () => {
          const returning = modal.querySelector('input[name="em-decision"]:checked').value === 'return';
          apply.hidden = returning; back.hidden = !returning;
        }));
      },
      onConfirm: (form, errorBox) => {
        const mode = form.querySelector('input[name="em-decision"]:checked').value;
        const reason = String(form.querySelector('#em-return-reason')?.value || '').trim();
        const returnKeys = [...form.querySelectorAll('[data-em-return-field]:checked')].map(box => box.dataset.emReturnField);
        if(mode === 'return' && !reason && !returnKeys.length){ errorBox.textContent = 'Pick the fields to correct or write a note for the parent.'; errorBox.hidden = false; return false; }
        const keys = [...form.querySelectorAll('[data-em-field]:checked')].map(box => box.dataset.emField);
        return { mode, reason: reason || 'Please correct the highlighted fields.', keys, returnKeys };
      }
    });
    if(!decision) return;
    const now = Date.now();
    const currentUser = user() || {};
    const actor = currentUser.name || currentUser.displayName || currentUser.email || 'Admin';
    const subPath = `${PARENT_SUBMISSION_PATH}/${sub._uid}/${sub._key}`;
    const updates = {
      [`${subPath}/status`]: decision.mode === 'apply' ? 'approved' : 'rejected',
      [`${subPath}/reviewedAt`]: now,
      [`${subPath}/reviewedBy`]: actor,
      [`${subPath}/rejectReason`]: decision.mode === 'return' ? decision.reason : null,
      [`${subPath}/returnFields`]: decision.mode === 'return' && decision.returnKeys.length ? decision.returnKeys.join(',') : null
    };
    const privateKey = enrollmentKey(asm);
    const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
    const applied = items.filter(item => decision.keys.includes(item.def.key) && item.changed && !item.bad);
    if(decision.mode === 'apply'){
      const profileBase = `enrollmentProfiles/${profileKey}`;
      applied.forEach(item => {
        updates[item.def.medical ? `enrollmentMedical/${profileKey}/${item.def.key}` : `${profileBase}/${item.def.key}`] = item.value;
        if(item.def.key === 'officialName' && row){
          const storageKey = String(row._storageKey || row.key || '').trim();
          if(storageKey){
            const registryPath = row._storage === 'legacy' ? `${resultsPath}/${storageKey}` : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
            updates[`${registryPath}/Official Student Name`] = item.value;
          }
        }
      });
      if(applied.some(item => !item.def.medical)){
        updates[`${profileBase}/updatedAt`] = now; updates[`${profileBase}/updatedBy`] = actor; updates[`${profileBase}/updatedByUid`] = currentUser.uid || '';
        if(!existing.createdAt) updates[`${profileBase}/createdAt`] = now;
      }
      if(applied.some(item => item.def.medical)){
        updates[`enrollmentMedical/${profileKey}/updatedAt`] = now; updates[`enrollmentMedical/${profileKey}/updatedBy`] = actor; updates[`enrollmentMedical/${profileKey}/updatedByUid`] = currentUser.uid || '';
      }
      updates[`${subPath}/appliedFields`] = applied.map(item => item.def.key).join(',');
    }
    updates[`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`] = {
      action: decision.mode === 'apply' ? 'parent_update_applied' : 'parent_update_returned',
      category: 'parent_submission',
      details: decision.mode === 'apply'
        ? (applied.length ? `Applied from parent reply: ${applied.map(item => item.def.label).join(', ')}.` : 'Parent reply reviewed; no changes applied.')
        : `Returned to parent: ${decision.reason}`,
      recordedAt: now, recordedBy: actor, recordedByUid: currentUser.uid || '',
      grade: row ? gradeOf(row) : '', assessmentNo: privateKey
    };
    try{
      await update(ref(db), updates);
      notify(decision.mode === 'apply' ? `Applied ${applied.length} change${applied.length === 1 ? '' : 's'} to the enrollment profile.` : 'Sent back to the parent for correction.', 'success');
      await load();
    }catch(error){
      notify('Could not save the decision: ' + error.message, 'error');
    }
  }

  function renderPager(total, from, shown, pages){
    if(total <= 10){ pager.innerHTML = ''; return; }
    pager.innerHTML = `
      <div class="em-pager-l"><span>Rows per page</span>
        <select class="em-select" data-em-size data-pdf-ignore aria-label="Rows per page">${[10, 25, 50, 100].map(n => `<option value="${n}"${n === view.pageSize ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="em-pager-r"><span>${from + 1}–${from + shown} of ${total}</span>
        <button type="button" class="em-btn em-btn--sm" data-em-page="-1" ${view.page <= 1 ? 'disabled' : ''} aria-label="Previous page">‹ Prev</button>
        <span>Page ${view.page} / ${pages}</span>
        <button type="button" class="em-btn em-btn--sm" data-em-page="1" ${view.page >= pages ? 'disabled' : ''} aria-label="Next page">Next ›</button></div>`;
    pager.querySelector('[data-em-size]').addEventListener('change', event => {
      view.pageSize = Number(event.target.value) || 25; resetPage(); renderRows();
    });
    pager.querySelectorAll('[data-em-page]').forEach(button => button.addEventListener('click', () => {
      view.page += Number(button.dataset.emPage); renderRows();
      container.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }));
  }

  async function exportPdf(){
    if(!filteredRows.length){ notify('Nothing to export for the current filters.', 'warning'); return; }
    const statusName = status => status === 'needs_review' ? 'Needs review' : status === 'inactive' ? 'Inactive' : 'Active';
    const counts = { active: 0, needs_review: 0, inactive: 0 };
    const rows = [...filteredRows];
    rows.forEach(row => { counts[rowStatus(row)] = (counts[rowStatus(row)] || 0) + 1; });
    const exitText = row => {
      const date = row.exitAt ? new Date(typeof row.exitAt === 'number' ? row.exitAt : String(row.exitAt)) : null;
      return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
    };
    const person = (user && user()) || {};
    pdfButton.disabled = true;
    try{
      await downloadReportPdf({
        title: 'STUDENT ENROLLMENT REPORT',
        listHeading: 'ENROLLED LEARNERS',
        countNoun: 'LEARNER',
        fileName: 'enrollment',
        columns: [
          { header: 'Student', width: 70 }, { header: 'Assessment No', width: 38 }, { header: 'ULI', width: 38 },
          { header: 'Grade', width: 36 }, ...(ageState.status === 'ready' ? [{ header: 'Age', width: 18 }] : []),
          { header: 'Status', width: 30 }, { header: 'Departure' }
        ],
        body: rows.map(row => [
          nameOf(row), row['Assessment No'] || '—', row.ULI || '—',
          gradeKnown(row) ? gradeOf(row) || '—' : 'Needs confirmation',
          ...(ageState.status === 'ready' ? [ageOf(row) ?? '—'] : []),
          graduatedLabel(row) || (repeaterNote(row) ? 'Active · ' + repeaterNote(row) : statusName(rowStatus(row))), exitText(row) || graduatedLabel(row) || '—'
        ]),
        info: [['Status', statusFilter.value ? statusName(statusFilter.value) : 'All statuses'], ...collectFilterInfo(container)],
        summary: [['Learners listed', rows.length], ['Active', counts.active], ['Needs review', counts.needs_review], ['Inactive', counts.inactive]],
        preparedBy: person.name || person.displayName || person.email || '',
        refPrefix: 'EN', qrPrefix: 'KANYADET-ENROLLMENT',
        onDownloaded: info => { if(typeof onReportDownloaded === 'function') onReportDownloaded({ report: 'Enrollment', ...info }); }
      });
      notify(`PDF downloaded for ${rows.length} learner${rows.length === 1 ? '' : 's'}.`, 'success');
    }catch(error){
      notify('Could not create the PDF: ' + error.message, 'error');
    }finally{
      pdfButton.disabled = !filteredRows.length;
    }
  }

  function exportList(){
    if(!filteredRows.length){ notify('Nothing to export for the current filters.', 'warning'); return; }
    const safe = value => { const t = String(value ?? ''); return /^[=+\-@\t\r]/.test(t) ? "'" + t : t; };
    const records = filteredRows.map(row => {
      const status = rowStatus(row);
      const exit = row.exitAt ? new Date(typeof row.exitAt === 'number' ? row.exitAt : String(row.exitAt)) : null;
      return {
        'Student': safe(nameOf(row)),
        'ULI': safe(row.ULI || ''),
        'Assessment No': safe(row['Assessment No'] || ''),
        'Grade': gradeKnown(row) ? safe(gradeOf(row)) : 'Needs confirmation',
        ...(ageState.status === 'ready' ? { 'Age': ageOf(row) ?? '' } : {}),
        'Status': status === 'needs_review' ? 'Needs review' : status === 'inactive' ? (graduatedLabel(row) || 'Inactive') : (repeaterNote(row) ? 'Active · ' + repeaterNote(row) : 'Active'),
        'Departure date': exit && !Number.isNaN(exit.getTime()) ? exit.toISOString().slice(0, 10) : ''
      };
    });
    const stamp = new Date().toISOString().slice(0, 10);
    if(XLSX && XLSX.utils && typeof XLSX.writeFile === 'function'){
      const sheet = XLSX.utils.json_to_sheet(records);
      sheet['!cols'] = [{ wch: 30 }, { wch: 18 }, { wch: 16 }, { wch: 20 }, { wch: 14 }, { wch: 14 }];
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Enrollment');
      XLSX.writeFile(book, `enrollment-${stamp}.xlsx`);
    }else{
      const keys = Object.keys(records[0]);
      const csv = [keys, ...records.map(r => keys.map(k => r[k]))]
        .map(line => line.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `enrollment-${stamp}.csv` });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    notify(`Exported ${records.length} student${records.length === 1 ? '' : 's'}.`, 'success');
  }

  // Same full-screen PDF viewer Home Contacts uses (zoom, rotate, pages, previous/next learner).
  let certViewer = null;
  const certEntry = row => {
    const hit = enrollmentCertCache.get(enrollmentCertKey(row));
    if(!hit || !hit.url) return null;
    return { key: row.key, name: nameOf(row), grade: enrollmentCertShortGrade(row.Grade || row.Class), url: hit.url, row };
  };
  const getCertViewer = () => certViewer || (certViewer = createCertificateViewer({
    getEntries: () => data.rows.filter(row => !row._pendingBackfill).map(certEntry).filter(Boolean),
    photoCandidates: entry => enrollmentPhotoCandidates(entry.row)
  }));
  container.addEventListener('click', event => {
    const button = event.target.closest('[data-em-cert-open]');
    if(!button) return;
    event.stopPropagation();
    const row = data.rows.find(r => r.key === button.dataset.emCertOpen);
    const entry = row && certEntry(row);
    if(entry) getCertViewer().open(entry);
  });

  function certCell(row){
    const st = enrollmentCertState(row);
    if(st === 'found'){
      return `<button type="button" class="em-pill em-pill--active" data-em-cert-open="${enrollmentEscape(row.key)}" title="Open birth certificate PDF">✓ PDF</button>`;
    }
    if(st === 'missing') return '<span class="em-muted">No PDF</span>';
    if(st === 'error') return '<span class="em-muted" title="The check failed. Reload to retry.">Check failed</span>';
    if(st === 'none') return '<span class="em-muted">—</span>';
    return '<span class="em-muted">Checking…</span>';
  }
  let certScanRunning = false;
  function scheduleCertScan(rows){
    if(certScanRunning) return;
    const todo = rows.filter(row => !row._pendingBackfill && enrollmentCertState(row) === 'checking');
    if(!todo.length) return;
    certScanRunning = true;
    (async () => {
      const batch = 20;
      for(let i = 0; i < todo.length; i += batch){
        await Promise.all(todo.slice(i, i + batch).map(row => checkEnrollmentCert(row)));
        if(!container.isConnected) break;
        renderRows();
      }
    })().finally(() => { certScanRunning = false; });
  }

  function renderRows(){
    const scopedRows = data.rows.filter(row => canManage(row.Grade || row.Class));
    const counts = { active: 0, needs_review: 0, inactive: 0 };
    scopedRows.forEach(row => { const k = rowStatus(row); if(k in counts) counts[k]++; });
    container.querySelector('[data-em-count="all"]').textContent = scopedRows.length;
    Object.keys(counts).forEach(k => {
      container.querySelector(`[data-em-count="${k}"]`).textContent = counts[k];
      container.querySelector(`[data-em-chipn="${k}"]`).textContent = counts[k];
    });
    const dupeCount = data.rows.reduce((n, r) => n + (r._duplicates || []).length, 0);
    summary.textContent = [
      isAdmin() && data.missingAssessmentNo ? `${data.missingAssessmentNo} scored record(s) without an Assessment No cannot be backfilled.` : '',
      isAdmin() && dupeCount ? `${dupeCount} duplicate record(s) that differ only by “/”, “-” or spaces in the Assessment No are hidden.` : ''
    ].filter(Boolean).join(' ');
    syncFilterUi();
    const pendingReplies = submissions.filter(sub => sub.status === 'pending');
    inboxButton.style.display = isAdmin() && trafficOk ? '' : 'none';
    requestButton.style.display = isAdmin() && trafficOk ? '' : 'none';
    const badge = inboxButton.querySelector('[data-em-inbox-n]');
    badge.textContent = pendingReplies.length; badge.hidden = !pendingReplies.length;
    backfillButton.style.display = isAdmin() ? '' : 'none';
    addButton.style.display = isAdmin() ? '' : 'none';
    bulkButton.style.display = isAdmin() ? '' : 'none';
    templateButton.style.display = isAdmin() ? '' : 'none';
    const candidates = data.rows.filter(row => row._pendingBackfill);
    backfillButton.textContent = `Import ${candidates.length} learner${candidates.length === 1 ? '' : 's'} for review`;
    backfillButton.disabled = !candidates.length;
    const removable = removableDuplicates();
    dedupeButton.style.display = isAdmin() && removable.length ? '' : 'none';
    dedupeButton.textContent = `Remove ${removable.length} duplicate${removable.length === 1 ? '' : 's'}`;
    const misaligned = misalignedRows();
    alignButton.style.display = isAdmin() && misaligned.length ? '' : 'none';
    alignButton.textContent = `Align ${misaligned.length} with Results`;
    syncButton.style.display = isAdmin() ? '' : 'none';
    cleanButton.style.display = isAdmin() && cleanResultsPlan(root).changes.length ? '' : 'none';
    reconcileButton.style.display = isAdmin() ? '' : 'none';
    promoteButton.style.display = isAdmin() ? '' : 'none';
    undoPromoButton.style.display = isAdmin() && promotionYears(root).length ? '' : 'none';

    const queryText = String(searchInput.value || '').trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const grades = [...new Set(scopedRows.map(gradeOf).filter(Boolean))].sort((a, b) => collator.compare(a, b));
    const chosenGrade = grades.includes(gradeSelect.value) ? gradeSelect.value : '';
    gradeSelect.innerHTML = '<option value="">All grades</option>' +
      grades.map(g => `<option value="${enrollmentEscape(g)}"${g === chosenGrade ? ' selected' : ''}>${enrollmentEscape(g)}</option>`).join('');
    gradeSelect.value = chosenGrade;
    const ageValues = [...new Set(scopedRows.map(ageOf).filter(a => a !== null))].sort((a, b) => a - b);
    const ageCounts = new Map();
    scopedRows.forEach(row => { const a = ageOf(row); ageCounts.set(a, (ageCounts.get(a) || 0) + 1); });
    const chosenAge = ageSelect.value === 'none' || ageValues.map(String).includes(ageSelect.value) ? ageSelect.value : '';
    ageSelect.disabled = ageState.status !== 'ready';
    ageSelect.title = ageState.status === 'failed' ? 'Dates of birth could not be loaded' : ageState.status === 'ready' ? '' : 'Loading dates of birth…';
    ageSelect.innerHTML = '<option value="">' + (ageState.status === 'loading' ? 'Loading ages…' : ageState.status === 'failed' ? 'Age unavailable' : 'All ages') + '</option>' +
      ageValues.map(a => `<option value="${a}"${String(a) === chosenAge ? ' selected' : ''}>Age ${a} (${ageCounts.get(a)})</option>`).join('') +
      (ageState.status === 'ready' && ageCounts.get(null) ? `<option value="none"${chosenAge === 'none' ? ' selected' : ''}>Age not recorded (${ageCounts.get(null)})</option>` : '');
    ageSelect.value = chosenAge;
    // Graduation year filter: years come from graduates (inactive + graduatedYear), newest first; 'none' = not graduated.
    const gradYearOf = stampedGradYear; // repeaters keep their earlier graduation year
    const gradYearCounts = new Map();
    scopedRows.forEach(row => { const y = gradYearOf(row); if(y) gradYearCounts.set(y, (gradYearCounts.get(y) || 0) + 1); });
    const gradYears = [...gradYearCounts.keys()].sort((a, b) => b - a);
    const chosenGradYear = gradYearSelect.value === 'none' || gradYears.map(String).includes(gradYearSelect.value) ? gradYearSelect.value : '';
    gradYearSelect.title = gradYears.length ? '' : 'No graduates yet: run the year-end promotion to record graduation years';
    gradYearSelect.innerHTML = '<option value="">' + (gradYears.length ? 'All graduation years' : 'Graduation year (none yet)') + '</option>' +
      gradYears.map(y => `<option value="${y}"${String(y) === chosenGradYear ? ' selected' : ''}>Graduated ${y} (${gradYearCounts.get(y)})</option>`).join('') +
      (gradYears.length ? `<option value="none"${chosenGradYear === 'none' ? ' selected' : ''}>Not graduated</option>` : '');
    gradYearSelect.value = chosenGradYear;
    const chosenUli = uliSelect.value, chosenAsm = asmSelect.value, chosenCert = certSelect.value;
    clearButton.hidden = !(queryText || selectedStatus || chosenGrade || chosenAge || chosenGradYear || chosenUli || chosenAsm || chosenCert);
    container.querySelectorAll('[data-em-th]').forEach(th => {
      th.setAttribute('aria-sort', th.dataset.emTh === view.sortKey ? (view.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    const filtered = scopedRows.filter(row => {
      const status = rowStatus(row);
      const name = String(row['Official Student Name'] || row.Name || '').toLowerCase();
      const assessmentNo = String(row['Assessment No'] || '').toLowerCase();
      return (!selectedStatus || selectedStatus === status) &&
        (!chosenGrade || gradeOf(row) === chosenGrade) &&
        (!chosenGradYear || (chosenGradYear === 'none' ? !gradYearOf(row) : gradYearOf(row) === Number(chosenGradYear))) &&
        (!chosenAge || (chosenAge === 'none' ? ageOf(row) === null : ageOf(row) === Number(chosenAge))) &&
        (!chosenUli || (chosenUli === 'missing' ? uliMissing(row) : chosenUli === 'std' ? uliStandard(row) : chosenUli === 'nonstd' ? !uliMissing(row) && !uliStandard(row) : !uliMissing(row))) &&
        (!chosenAsm || (chosenAsm === 'missing' ? asmMissing(row) : chosenAsm === 'mismatch' ? asmDiffers(row) : chosenAsm === 'kan' ? asmIsKan(row) : chosenAsm === 'notkan' ? !asmMissing(row) && !asmIsKan(row) : !asmMissing(row))) &&
        (!chosenCert || (chosenCert === 'has' ? enrollmentCertState(row) === 'found' : enrollmentCertState(row) === 'missing')) &&
        (!queryText || name.includes(queryText) || assessmentNo.includes(queryText) || String(row.ULI || '').toLowerCase().includes(queryText));
    }).sort(compareRows);
    filteredRows = filtered;
    {
      const certCounts = {found:0, missing:0, pending:0};
      scopedRows.forEach(row => { const st = enrollmentCertState(row); if(st === 'found') certCounts.found++; else if(st === 'missing') certCounts.missing++; else if(st === 'checking') certCounts.pending++; });
      const keep = certSelect.value;
      certSelect.innerHTML = `<option value="">All birth certs${certCounts.pending ? ' (checking…)' : ''}</option><option value="has">Has birth cert PDF (${certCounts.found})</option><option value="missing">Missing birth cert PDF (${certCounts.missing})</option>`;
      certSelect.value = keep;
      scheduleCertScan(scopedRows);
    }
    const reinstatable = filtered.filter(row => !row._pendingBackfill && rowStatus(row) === 'inactive');
    reinstateAllButton.style.display = isAdmin() && reinstatable.length ? '' : 'none';
    reinstateAllButton.textContent = `↺ Reinstate ${reinstatable.length} inactive (this filter)`;
    const confirmable = filtered.filter(row => !row._pendingBackfill && rowStatus(row) === 'needs_review');
    confirmAllButton.style.display = isAdmin() && confirmable.length ? '' : 'none';
    confirmAllButton.textContent = `✔ Confirm ${confirmable.length} needing review (this filter)`;
    // "Mark as left" only appears once a filter narrows the list, so one click can never retire the whole school.
    const leavable = filtered.filter(row => !row._pendingBackfill && rowStatus(row) === 'active');
    leaveAllButton.style.display = isAdmin() && leavable.length && filtered.length !== data.rows.length ? '' : 'none';
    leaveAllButton.textContent = `🚪 Mark ${leavable.length} active as left (this filter)`;
    const pages = Math.max(1, Math.ceil(filtered.length / view.pageSize));
    view.page = Math.min(Math.max(1, view.page), pages);
    const from = (view.page - 1) * view.pageSize;
    const visible = filtered.slice(from, from + view.pageSize);
    exportButton.disabled = !filtered.length;
    pdfButton.disabled = !filtered.length;
    renderPager(filtered.length, from, visible.length, pages);

    if(!visible.length){
      shownLabel.textContent = '0 shown';
      body.innerHTML = '<tr><td colspan="7" class="em-empty"><strong>No students found</strong>Try a different search or clear the status filter.</td></tr>';
      return;
    }
    shownLabel.textContent = `${filtered.length} of ${scopedRows.length} shown`;
    const photoCandidates = visible.map(enrollmentPhotoCandidates);
    const act = (index, action, label, extra = '') => `<button type="button" class="${extra}" data-enrollment-action="${action}" data-row="${index}">${label}</button>`;
    body.innerHTML = visible.map((row, index) => {
      const status = rowStatus(row);
      const label = status === 'needs_review' ? 'Needs review' : status === 'inactive' ? (graduatedLabel(row) || 'Inactive') : (repeaterNote(row) ? 'Active · ' + repeaterNote(row) : 'Active');
      const confirmed = row.enrollmentProfileConfirmed === true;
      const fromExam = row._gradeSource === 'exam';
      const gradeLabel = gradeKnown(row) ? (row.Grade || row.Class || '—') : 'Needs confirmation';
      const gradeTip = fromExam ? `From latest exam: ${row._gradeExam}` : '';
      const ring = status === 'active' ? 'var(--green,#27ae60)' : status === 'needs_review' ? 'var(--orange,#e67e22)' : 'var(--border)';
      const personName = row['Official Student Name'] || row.Name || 'Unnamed student';
      let actions = '<span class="em-muted">Backfill required</span>';
      if(!row._pendingBackfill){
        const items = [];
        if(status === 'needs_review'){
          items.push({ action: 'activate', label: 'Confirm active', primary: 'em-btn em-btn--sm em-btn--ok' });
          if(isAdmin()) items.push({ action: 'profile', label: 'Edit profile' }, { action: 'photo', label: 'Set photo' });
          items.push({ action: 'history', label: 'View history' });
          if(isAdmin()) items.push(...requestItems(row));
          if(isAdmin()) items.push({ action: 'delete', label: 'Delete permanently', danger: true });
        }else if(status === 'active'){
          if(isAdmin()) items.push({ action: 'profile', label: 'Edit profile', primary: 'em-btn em-btn--sm' }, { action: 'photo', label: 'Set photo' });
          items.push({ action: 'history', label: 'View history', primary: isAdmin() ? '' : 'em-btn em-btn--sm' });
          if(isAdmin()) items.push(...requestItems(row));
          items.push({ action: 'leave', label: 'Record departure', warn: true });
        }else{
          if(isAdmin()) items.push({ action: 'reinstate', label: 'Reinstate', primary: 'em-btn em-btn--sm em-btn--ok' }, { action: 'profile', label: 'Edit profile' }, { action: 'photo', label: 'Set photo' });
          items.push({ action: 'history', label: 'View history', primary: isAdmin() ? '' : 'em-btn em-btn--sm' });
          if(isAdmin()) items.push({ action: 'delete', label: 'Delete permanently', danger: true });
        }
        const lead = items.find(item => item.primary);
        const rest = items.filter(item => item !== lead);
        actions = `<div class="em-act">${lead ? act(index, lead.action, lead.label, lead.primary) : ''}` +
          (rest.length ? `<details class="em-menu"><summary aria-label="More actions for ${enrollmentEscape(personName)}">⋯</summary><div class="em-menu-list">${rest.map(item => act(index, item.action, item.label, item.danger ? 'is-danger' : item.warn ? 'is-warn' : '')).join('')}</div></details>` : '') +
          '</div>';
      }
      const rowClickable = isAdmin() && !row._pendingBackfill;
      return `<tr${rowClickable ? ` class="em-row-click" data-row-open="${index}" title="Open edit profile"` : ''}>
        <td><div class="em-person">
          <span class="em-avatar" data-enrollment-photo-wrap data-row="${index}" role="button" tabindex="0" aria-label="View ${enrollmentEscape(personName)} photo" style="--em-ring:${ring}">
            <img data-enrollment-photo alt="" loading="lazy" referrerpolicy="no-referrer">
            <span data-enrollment-initials hidden>${enrollmentEscape(enrollmentInitials(personName))}</span>
          </span>
          <div class="em-person-text">
            <div class="em-name">${enrollmentEscape(personName)}</div>
            <div class="em-meta">${parentFlag(row)}</div>
          </div>
        </div></td>
        <td data-label="Assessment No"><span class="em-mono">${enrollmentEscape(row['Assessment No'] || '—')}</span>${row._resultsNo && enrollmentKey(row._resultsNo) !== enrollmentKey(row['Assessment No']) ? `<div style="font-size:.68rem;color:var(--orange,#e67e22);font-weight:700" title="The Results portal uses a different spelling">Results: ${enrollmentEscape(row._resultsNo)}</div>` : ''}</td>
        <td data-label="ULI"><span class="em-uli" title="${enrollmentEscape(row.ULI || '')}">${enrollmentEscape(row.ULI || '—')}</span></td>
        <td data-label="Grade"><span class="em-grade${(confirmed || fromExam) ? '' : ' em-grade--warn'}" title="${enrollmentEscape(gradeTip)}">${enrollmentEscape(gradeLabel)}</span></td>
        <td data-label="Status"><span class="em-pill em-pill--${status}">${label}</span></td>
        <td data-label="Birth cert">${certCell(row)}</td>
        <td class="em-td-actions">${actions}</td>
      </tr>`;
    }).join('');
    body.querySelectorAll('[data-enrollment-photo]').forEach((image, index) => {
      let candidateIndex = 0;
      image.addEventListener('load', () => {
        const initials = image.parentElement.querySelector('[data-enrollment-initials]');
        if(initials) initials.hidden = true;
      }, { once: true });
      image.addEventListener('error', () => {
        candidateIndex++;
        if(candidateIndex < photoCandidates[index].length){
          image.src = photoCandidates[index][candidateIndex];
          return;
        }
        image.hidden = true;
        const initials = image.parentElement.querySelector('[data-enrollment-initials]');
        if(initials) initials.hidden = false;
      });
      image.src = photoCandidates[index][0];
    });
    body.querySelectorAll('tr[data-row-open]').forEach(tr => tr.addEventListener('click', event => {
      if(event.target.closest('button, a, summary, details, input, select, textarea, [data-enrollment-photo-wrap]')) return;
      handleAction(visible[Number(tr.dataset.rowOpen)], 'profile').catch(error =>
        notify('Could not open the profile: ' + error.message, 'error')
      );
    }));
    body.querySelectorAll('[data-enrollment-photo-wrap]').forEach(wrap => {
      const show = () => {
        const img = wrap.querySelector('[data-enrollment-photo]');
        openPhotoBox(visible[Number(wrap.dataset.row)], img && !img.hidden && img.complete && img.naturalWidth ? img.currentSrc || img.src : '');
      };
      wrap.addEventListener('click', show);
      wrap.addEventListener('keydown', event => {
        if(event.key === 'Enter' || event.key === ' '){ event.preventDefault(); show(); }
      });
    });
    body.querySelectorAll('[data-enrollment-action]').forEach(button => {
      const row = visible[Number(button.dataset.row)];
      button.addEventListener('click', () => {
        button.closest('.em-menu')?.removeAttribute('open');
        handleAction(row, button.dataset.enrollmentAction).catch(error =>
          notify('Could not complete the enrollment action: ' + error.message, 'error')
        );
      });
    });
  }

  /* The database rules decide who may read a learner by the grade STORED on the
     enrollment record (enrollmentGrade / Grade), not by the grade shown here from
     the latest exam. When a learner moves up (Grade 4 -> Grade 5) the stored grade
     goes stale and the new class teacher is denied. An admin load keeps the stored
     grade in step with the latest exam so access follows the learner. */
  function staleGradeUpdates(rows, skip = () => false){
    const updates = {};
    let count = 0;
    rows.forEach(row => {
      if(skip(row)) return;
      if(row._gradeSource !== 'exam' && Number(row.promotedForYear) > 0 && row.Grade && (row._storage === 'registry' || row._storage === 'legacy')){
        // Promoted learner whose stored Grade/Class carries an exam label (e.g. "Grade 9-2026-C1-...") -> store the clean values.
        const cg = cleanClass(row.Grade), cc = cleanClass(row.Class || row.Grade);
        if(cg !== (row._graduated ? row._storedGrade : row.Grade) || cc !== (row._graduated ? row._storedClass || row._storedGrade : (row.Class || row.Grade))){
          const sk = String(row._storageKey || row.key || '').trim();
          if(sk){
            const hp = row._storage === 'legacy' ? `${resultsPath}/${sk}` : `${resultsPath}/${ENROLLMENT_NODE}/${sk}`;
            updates[`${hp}/Grade`] = cg; updates[`${hp}/Class`] = cc; updates[`${hp}/enrollmentGrade`] = cg; count += 1;
          }
        }
        return;
      }
      if(row._gradeSource !== 'exam' || !row.Grade) return;
      if(row._storage !== 'registry' && row._storage !== 'legacy') return;
      const storageKey = String(row._storageKey || row.key || '').trim();
      if(!storageKey) return;
      const stale = enrollmentGrade(row.enrollmentGrade) !== row.Grade || enrollmentGrade(row._storedGrade) !== row.Grade;
      if(!stale) return;
      const path = row._storage === 'legacy' ? `${resultsPath}/${storageKey}` : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
      updates[`${path}/Grade`] = row.Grade;
      updates[`${path}/Class`] = row.Class || row.Grade;
      updates[`${path}/enrollmentGrade`] = row.Grade;
      count += 1;
    });
    return { updates, count };
  }

  async function syncStoredGrades(rows){
    const { updates, count } = staleGradeUpdates(rows);
    const paths = Object.keys(updates);
    for(let i = 0; i < paths.length; i += 300){
      const chunk = {};
      paths.slice(i, i + 300).forEach(path => { chunk[path] = updates[path]; });
      await update(ref(db), chunk);
    }
    return count;
  }

  async function load(){
    body.innerHTML = '<tr><td colspan="7" class="em-empty"><span class="em-skel"></span><div style="margin-top:8px">Loading enrollment records…</div></td></tr>';
    try{
      const snapshot = await get(ref(db, resultsPath));
      root = snapshot.exists() ? snapshot.val() || {} : {};
      data = enrollmentRows(root);
      if(isAdmin()){
        // The Results portal's Assessment No always wins: realign every differing learner in ONE bulk update.
        const mismatched = alignState.blocked ? [] : misalignedRows();
        const dupDeletes = alignState.blocked ? {} : duplicateDeletes();
        if(mismatched.length || Object.keys(dupDeletes).length){
          try{
            const { aligned, failures, removed } = await alignRowsToResults(mismatched, dupDeletes);
            if(aligned || removed){
              const fresh = await get(ref(db, resultsPath));
              root = fresh.exists() ? fresh.val() || {} : {};
              data = enrollmentRows(root);
            }
            if(aligned) notify(`${aligned} Assessment No${aligned === 1 ? '' : 's'} updated to match the Results portal.`, 'success');
            if(removed) notify(`${removed} duplicate record${removed === 1 ? '' : 's'} deleted.`, 'success');
            if(failures.length){
              notify(`${failures.length} Assessment No${failures.length === 1 ? '' : 's'} could not be matched to Results. First: ${failures[0]}`, 'error');
            }
          }catch(error){
            alignState.blocked = true;
            console.warn('Assessment No alignment failed', error);
            notify('Could not match Assessment Nos to the Results portal: ' + error.message, 'error');
          }
        }
        try{
          const synced = await syncStoredGrades(data.rows);
          if(synced) notify(`${synced} learner(s) moved to the grade on their latest exam record, so their class teacher can now open them.`, 'success');
        }catch(error){
          console.warn('Grade sync failed', error);
          notify(`Could not update stored grades from the latest exam records: ${error.message}`, 'error');
        }
      }
      await loadParentTraffic();
      renderRows();
      if(ageState.status !== 'loading') loadAges();
    }catch(error){
      body.innerHTML = `<tr><td colspan="7" class="em-empty em-empty--err"><strong>Could not load enrollment records</strong>${enrollmentEscape(error.message)}</td></tr>`;
    }
  }

  function existingAssessmentNumbers(){
    const numbers = new Set();
    data.rows.forEach(row => [row, ...(row._duplicates || [])].forEach(r => {
      const k = enrollmentMatchKey(r['Assessment No']);
      if(k) numbers.add(k);
    }));
    return numbers;
  }

  async function createEnrollment(student){
    if(!isAdmin()) throw new Error('Only an Advanced Admin can add students.');
    if(typeof remove !== 'function'){
      throw new Error('Enrollment writes are not configured. Refresh the Admin Portal and try again.');
    }
    const now = Date.now();
    const currentUser = user() || {};
    const actor = currentUser.name || currentUser.displayName || currentUser.email || 'Admin';
    const profileKey = enrollmentProfileKey(student.assessmentNo);
    const registryKey = profileKey;
    const profilePath = `enrollmentProfiles/${profileKey}`;
    const registryPath = `${resultsPath}/${ENROLLMENT_NODE}/${registryKey}`;
    const gradeKey = enrollmentGrade(student.grade) || student.grade;
    const profile = {
      officialName: student.name,
      preferredName: '',
      uli: student.uli,
      currentGrade: student.grade,
      classStream: student.grade,
      admissionDate: student.admissionDate || new Date(now).toISOString().slice(0, 10),
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      homeContacts: {},
      createdAt: now,
      updatedAt: now,
      updatedBy: actor,
      updatedByUid: currentUser.uid || ''
    };
    if(student.dob) profile.dateOfBirth = student.dob;
    if(student.guardianName) profile.guardianName = student.guardianName;
    if(student.guardianPhone) profile.guardianPhone = student.guardianPhone;
    const registryRecord = {
      recordType: 'enrollment',
      'Assessment No': student.assessmentNo,
      'Official Student Name': student.name,
      ULI: student.uli,
      Grade: student.grade,
      Class: student.grade,
      enrollmentGrade: gradeKey,
      enrollmentStatus: 'active',
      enrollmentProfileConfirmed: true,
      enrollmentDate: profile.admissionDate,
      enrolledAt: now,
      enrolledBy: actor,
      photoPath: student.photoPath
    };

    const profileResult = await runTransaction(ref(db, profilePath), current => {
      if(current !== null) return;
      return profile;
    }, { applyLocally: false });
    if(!profileResult.committed){
      throw new Error(`An enrollment profile already exists for Assessment No ${student.assessmentNo}. Open that learner’s profile instead.`);
    }
    try{
      const registryResult = await runTransaction(ref(db, registryPath), current => {
        if(current !== null) return;
        return registryRecord;
      }, { applyLocally: false });
      if(!registryResult.committed){
        throw new Error(`An enrollment record already exists for Assessment No ${student.assessmentNo}.`);
      }
    }catch(error){
      try{
        await remove(ref(db, profilePath));
      }catch(rollbackError){
        throw new Error(`${error.message} The profile was created but could not be rolled back: ${rollbackError.message}`);
      }
      throw error;
    }
  }

  async function addStudent(){
    if(!isAdmin()){
      notify('Only an Advanced Admin can add students.', 'error');
      return;
    }
    const result = await enrollmentDialog(MicroModal, {
      title: 'Add student to enrollment',
      html: `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0 12px;text-align:left">
        <label>Official student name<input id="enrollment-add-name" maxlength="120" required></label>
        <label>Assessment No<input id="enrollment-add-assessment" maxlength="80" required></label>
        <label>Current grade<input id="enrollment-add-grade" maxlength="80" placeholder="e.g. Grade 3" required></label>
        <label>ULI (optional)<input id="enrollment-add-uli" maxlength="80"></label>
        <label>Date of birth (optional)<input id="enrollment-add-dob" type="date"></label>
        <label>Parent / guardian name (optional)<input id="enrollment-add-guardian" maxlength="120"></label>
        <label>Parent / guardian phone (optional)<input id="enrollment-add-phone" maxlength="40" type="tel"></label>
        <label>Photo URL or hosted path (optional)<input id="enrollment-add-photo" maxlength="500" placeholder="./Report-Cards/student_images/Grade 3/NAME.jpg"></label>
      </div>
      <p style="font-size:12px;color:#666;text-align:left">Photo files remain in the existing hosted image folders; enter their URL/path here. This adds an enrollment profile only and does not create exam results.</p>`,
      width: 760,
      confirmText: 'Add student',
      onConfirm: (form, errorBox) => {
        const value = id => String(form.querySelector(`#${id}`)?.value || '').trim();
        const invalid = message => {
          errorBox.textContent = message;
          errorBox.hidden = false;
          form.querySelector('[required]:invalid')?.focus();
          return false;
        };
        const student = {
          name: value('enrollment-add-name'),
          assessmentNo: enrollmentCleanNo(value('enrollment-add-assessment')),
          grade: value('enrollment-add-grade'),
          uli: value('enrollment-add-uli'),
          dob: value('enrollment-add-dob'),
          guardianName: value('enrollment-add-guardian'),
          guardianPhone: value('enrollment-add-phone').replace(/[\s\-()]/g, ''),
          photoPath: enrollmentPhotoPath(value('enrollment-add-photo'))
        };
        if(!student.name || !student.assessmentNo || !student.grade){
          return invalid('Official name, Assessment No, and current grade are required.');
        }
        const duplicate = data.rows.find(row =>
          enrollmentMatchKey(row['Assessment No']) === enrollmentMatchKey(student.assessmentNo)
        );
        if(duplicate){
          return invalid(duplicate._pendingBackfill
            ? 'A Results record already uses this Assessment No. Use “Import learners for review” first to avoid creating a duplicate.'
            : 'A learner with this Assessment No is already enrolled. Refresh and edit the existing learner instead.');
        }
        if(value('enrollment-add-photo') && !student.photoPath){
          return invalid('Photo must be an HTTPS URL or a hosted relative path such as ./Report-Cards/student_images/Grade 3/name.jpg.');
        }
        if(student.guardianPhone && !/^\+?\d{9,13}$/.test(student.guardianPhone)){
          return invalid('Enter a guardian phone using 9–13 digits, optionally prefixed by +.');
        }
        if(!enrollmentValidDob(student.dob)){
          return invalid('Enter a valid date of birth that is not in the future.');
        }
        return student;
      }
    });
    if(!result) return;
    try{
      await createEnrollment(result);
      notify('Student added to enrollment. No exam-result records were created.', 'success');
      await load();
    }catch(error){
      notify('Could not add student: ' + error.message, 'error');
    }
  }

  function importField(row, aliases){
    const keys = Object.keys(row || {});
    const match = keys.find(key => aliases.includes(String(key).toLowerCase().replace(/[^a-z0-9]/g, '')));
    return match ? String(row[match] == null ? '' : row[match]).trim() : '';
  }

  async function readImportFile(file){
    if(!XLSX || typeof XLSX.read !== 'function'){
      throw new Error('Spreadsheet support did not load. Refresh the page and retry.');
    }
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    const firstSheet = workbook.SheetNames && workbook.SheetNames[0];
    if(!firstSheet) throw new Error('The selected file has no worksheet.');
    return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '', raw: false })
      .filter(row => Object.values(row).some(value => String(value || '').trim()));
  }

  async function importStudents(file){
    if(!isAdmin()){
      notify('Only an Advanced Admin can bulk add students.', 'error');
      return;
    }
    const rows = await readImportFile(file);
    if(!rows.length) throw new Error('The selected sheet contains no student rows.');
    if(rows.length > 500) throw new Error('Import up to 500 students per spreadsheet to review each batch safely.');

    const existing = existingAssessmentNumbers();
    const seen = new Set();
    const accepted = [];
    const skipped = [];
    rows.forEach((row, index) => {
      const student = {
        name: importField(row, ['officialstudentname','studentname','name','officialname']),
        assessmentNo: enrollmentCleanNo(importField(row, ['assessmentno','assessmentnumber','assno'])),
        grade: importField(row, ['currentgrade','enrollmentgrade','grade','class']),
        uli: importField(row, ['uli','learneridentifier']),
        dob: importField(row, ['dateofbirth','dob']),
        guardianName: importField(row, ['guardianname','parentguardianname','parentname']),
        guardianPhone: importField(row, ['guardianphone','parentguardianphone','parentphone','phone']),
        photoPath: enrollmentPhotoPath(importField(row, ['photopath','photourl','photourlpath','photo','image']))
      };
      let problem = '';
      const normalizedAssessmentNo = enrollmentMatchKey(student.assessmentNo);
      if(!student.name || !student.assessmentNo || !student.grade){
        problem = 'name, Assessment No, and current grade are required';
      }else if(existing.has(normalizedAssessmentNo) || seen.has(normalizedAssessmentNo)){
        problem = 'Assessment No already exists or repeats in this file';
      }else if(!enrollmentValidDob(student.dob)){
        problem = 'date of birth must be YYYY-MM-DD and not in the future';
      }else if(student.guardianPhone && !/^\+?\d{9,13}$/.test(student.guardianPhone.replace(/[\s\-()]/g, ''))){
        problem = 'guardian phone must contain 9–13 digits';
      }else{
        const rawPhoto = importField(row, ['photopath','photourl','photourlpath','photo','image']);
        if(rawPhoto && !student.photoPath) problem = 'photo must be an HTTPS URL or hosted relative path';
      }
      if(problem){
        skipped.push(`Row ${index + 2}: ${problem}`);
        return;
      }
      student.guardianPhone = student.guardianPhone.replace(/[\s\-()]/g, '');
      seen.add(normalizedAssessmentNo);
      accepted.push(student);
    });

    if(!accepted.length){
      notify(`No students ready to import. ${skipped.length} row(s) were skipped; check the template and duplicate Assessment Nos.`, 'error');
      return;
    }
    const skippedHtml = skipped.length
      ? `<p style="text-align:left;color:#a33;font-size:12px"><strong>${skipped.length} row(s) will be skipped:</strong><br>${skipped.slice(0, 8).map(enrollmentEscape).join('<br>')}${skipped.length > 8 ? '<br>…' : ''}</p>`
      : '';
    const confirmation = await enrollmentDialog(MicroModal, {
      title: 'Review bulk enrollment import',
      html: `<p>${accepted.length} new learner(s) will be added to enrollment. Existing profiles and exam-result rows will not be overwritten. Photos must already be hosted; the Photo URL/Path column only links them.</p>${skippedHtml}`,
      confirmText: `Add ${accepted.length} student${accepted.length === 1 ? '' : 's'}`,
      width: 650,
      onConfirm: () => true
    });
    if(!confirmation) return;

    notify(`Adding ${accepted.length} students to enrollment…`, 'info');
    let added = 0;
    const failures = [];
    for(let index = 0; index < accepted.length; index++){
      const student = accepted[index];
      try{
        await createEnrollment(student);
        added++;
      }catch(error){
        failures.push(`${student.assessmentNo}: ${error.message}`);
      }
      if((index + 1) % 10 === 0 || index + 1 === accepted.length){
        notify(`Enrollment import progress: ${index + 1} of ${accepted.length} rows processed.`, 'info');
      }
    }
    await load();
    if(failures.length){
      notify(`${added} student(s) added; ${failures.length} failed. First error: ${failures[0]}`, 'error');
    }else{
      notify(`${added} student(s) added to enrollment. No exam-result rows were created.${skipped.length ? ` ${skipped.length} invalid or duplicate row(s) were skipped.` : ''}`, 'success');
    }
  }

  function downloadTemplate(){
    if(!isAdmin()) return;
    if(!XLSX || typeof XLSX.writeFile !== 'function'){
      notify('Spreadsheet support did not load, so the template could not be created. Refresh and retry.', 'error');
      return;
    }
    const headers = [
      'Official Student Name','Assessment No','Current Grade','ULI','Date of Birth',
      'Guardian Name','Guardian Phone','Photo URL/Path'
    ];
    try{
      const sheet = XLSX.utils.aoa_to_sheet([headers]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, 'Enrollment');
      XLSX.writeFile(workbook, 'student-enrollment-template.xlsx');
    }catch(error){
      notify('Could not create the enrollment template: ' + error.message, 'error');
    }
  }

  // Results portal's number wins; otherwise the number without "/" and "-".
  function targetNo(row){
    return row._resultsNo || enrollmentCleanNo(row['Assessment No']);
  }

  function misalignedRows(){
    return data.rows.filter(row => !row._pendingBackfill &&
      enrollmentKey(targetNo(row)) !== enrollmentKey(row['Assessment No']));
  }

  // Builds (without writing) the multi-path changes that move one learner to newNo (the Results spelling).
  async function prepareResultsMove(row, newNo, conflicts = null){
    const oldNo = String(row['Assessment No'] || '').trim();
    const storageKey = String(row._storageKey || row.key || '').trim();
    const isLegacy = row._storage === 'legacy';
    const registry = (root && root[ENROLLMENT_NODE]) || {};
    const oldPath = isLegacy ? `${resultsPath}/${storageKey}` : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
    const updates = {};
    const mergedProfileKeys = new Set();
    const mergedPaths = new Set();
    (row._duplicates || []).forEach(dup => {
      if(enrollmentKey(dup['Assessment No']) !== enrollmentKey(newNo)) return;
      if((dup.enrollmentStatus || 'active') !== 'needs_review') throw new Error(`${newNo} is already used by a ${dup.enrollmentStatus || 'active'} record`);
      const dupPath = dup._storage === 'legacy' ? `${resultsPath}/${dup._storageKey}` : `${resultsPath}/${ENROLLMENT_NODE}/${dup._storageKey}`;
      mergedPaths.add(dupPath);
      mergedProfileKeys.add(enrollmentProfileKey(dup['Assessment No']));
      updates[dupPath] = null;
    });
    if(isLegacy){
      updates[`${oldPath}/Assessment No`] = newNo;
    }else{
      const newStorageKey = storageKey === enrollmentKey(oldNo) ? enrollmentKey(newNo) : enrollmentProfileKey(newNo);
      const newPath = `${resultsPath}/${ENROLLMENT_NODE}/${newStorageKey}`;
      if(newPath !== oldPath){
        if(registry[newStorageKey] && !mergedPaths.has(newPath)) throw new Error('A record already uses that number');
        updates[oldPath] = null;
        updates[newPath] = { ...(registry[storageKey] || {}), 'Assessment No': newNo };
      }else{
        updates[`${oldPath}/Assessment No`] = newNo;
      }
    }
    const overwriteOk = mergedProfileKeys.has(enrollmentProfileKey(newNo));
    const moves = [
      [`enrollmentProfiles/${enrollmentProfileKey(oldNo)}`, `enrollmentProfiles/${enrollmentProfileKey(newNo)}`],
      [`enrollmentMedical/${enrollmentProfileKey(oldNo)}`, `enrollmentMedical/${enrollmentProfileKey(newNo)}`],
      [`studentContacts/${enrollmentContactKey(oldNo)}`, `studentContacts/${enrollmentContactKey(newNo)}`]
    ].filter(([from, to]) => from !== to);
    const oldPrivate = enrollmentKey(oldNo);
    const newPrivate = enrollmentKey(newNo);
    const [moveReads, events] = await Promise.all([
      Promise.all(moves.map(([from, to]) => Promise.all([get(ref(db, from)), get(ref(db, to))]))),
      oldPrivate !== newPrivate ? get(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${oldPrivate}/events`)) : Promise.resolve(null)
    ]);
    moves.forEach(([from, to], i) => {
      const [src, dst] = moveReads[i];
      if(!src.exists()) return;
      if(dst.exists() && !overwriteOk){
        if(conflicts){
          conflicts.push({ node: from.split('/')[0], fromPath: from, toPath: to, fromVal: src.val(), toVal: dst.val(), variant: oldNo, target: newNo });
          return;
        }
        throw new Error('Existing profile data already uses that number');
      }
      updates[to] = src.val();
      updates[from] = null;
    });
    if(events){
      Object.entries(events.val() || {}).forEach(([id, event]) => {
        // Rules require an event's assessmentNo to equal its parent key (the encoded number).
        updates[`${ENROLLMENT_PRIVATE_PATH}/${newPrivate}/events/${id}`] = { ...event, assessmentNo: newPrivate };
        updates[`${ENROLLMENT_PRIVATE_PATH}/${oldPrivate}/events/${id}`] = null;
      });
    }
    return updates;
  }

  // ONE bulk write for every misaligned learner (instead of one write per learner).
  async function alignRowsToResults(list, extra = {}){
    const failures = [];
    const merged = { ...extra };
    let aligned = 0;
    const prepared = await Promise.all(list.map(async row => {
      try{
        return await prepareResultsMove(row, targetNo(row));
      }catch(error){
        failures.push(`${row['Assessment No']}: ${error.message}`);
        return null;
      }
    }));
    prepared.forEach(changes => {
      if(!changes) return;
      Object.assign(merged, changes);
      aligned++;
    });
    if(aligned || Object.keys(extra).length) await update(ref(db), merged);
    return { aligned, failures, removed: Object.keys(extra).length };
  }

  async function alignAssessmentNos(){
    if(!isAdmin()) return;
    const list = misalignedRows();
    if(!list.length) return;
    const items = list.map(row =>
      `<li>${enrollmentEscape(row['Official Student Name'] || row.Name || 'Unnamed')}: <strong>${enrollmentEscape(row['Assessment No'])}</strong> → <strong>${enrollmentEscape(targetNo(row))}</strong></li>`).join('');
    const confirmed = await enrollmentDialog(MicroModal, {
      title: 'Align Assessment Nos with Results?',
      html: `<p>These learners’ numbers differ from the Results portal, or contain “/” or “-”. Their enrollment record, profile, contacts and history will move to the Results number. Exam results are not changed.</p><ul style="text-align:left;max-height:40vh;overflow:auto">${items}</ul>`,
      confirmText: `Align ${list.length}`,
      width: 620,
      onConfirm: () => true
    });
    if(!confirmed) return;
    const { aligned, failures } = await alignRowsToResults(list);
    notify(failures.length
      ? `${aligned} aligned; ${failures.length} skipped. First: ${failures[0]}`
      : `${aligned} Assessment No${aligned === 1 ? '' : 's'} now match the Results portal.`, failures.length ? 'error' : 'success');
    await load();
  }

  // Checks every learner against every path that stores their data and returns ONE set of changes
  // so the same learner has the same Assessment No / grade everywhere.
  async function buildSyncPlan(){
    const updates = {};
    const stats = { duplicates: 0, numbers: 0, exams: 0, profiles: 0, medical: 0, contacts: 0, requests: 0, history: 0, grades: 0, orphans: 0, blocked: [] };
    const conflicts = [];
    const safeRead = async path => {
      try{ return (await get(ref(db, path))).val() || {}; }catch(error){ return {}; }
    };
    const [profiles, contacts, requests] = await Promise.all([
      safeRead('enrollmentProfiles'), safeRead('studentContacts'), safeRead(PARENT_REQUEST_PATH)
    ]);
    const dupDeletes = duplicateDeletes();
    Object.assign(updates, dupDeletes);
    stats.duplicates = Object.keys(dupDeletes).length;

    const storedRows = data.rows.filter(row => !row._pendingBackfill);
    const knownProfile = new Set();
    const knownContact = new Set();
    const tasks = [];
    const renumberedRegistry = new Set();
    const targets = new Map();

    for(const row of data.rows){
      const target = targetNo(row);
      targets.set(enrollmentMatchKey(row['Assessment No']), target);
      knownProfile.add(enrollmentProfileKey(target));
      knownContact.add(enrollmentContactKey(target));
      if(row._pendingBackfill) continue;
      const oldNo = String(row['Assessment No'] || '').trim();
      const renumbered = enrollmentKey(target) !== enrollmentKey(oldNo);
      if(renumbered){
        try{
          Object.assign(updates, await prepareResultsMove(row, target, conflicts));
          stats.numbers++;
          if(row._storage !== 'legacy') renumberedRegistry.add(row);
        }catch(error){
          stats.blocked.push(`${oldNo} → ${target}: ${error.message}`);
          continue;
        }
      }
      if(renumbered){
        const reqFrom = enrollmentContactKey(oldNo);
        const reqTo = enrollmentContactKey(target);
        if(reqFrom !== reqTo && requests[reqFrom] && !requests[reqTo]){
          updates[`${PARENT_REQUEST_PATH}/${reqTo}`] = requests[reqFrom];
          updates[`${PARENT_REQUEST_PATH}/${reqFrom}`] = null;
          stats.requests++;
        }
      }
      const variants = new Set([oldNo]);
      (row._duplicates || []).forEach(dup => variants.add(String(dup['Assessment No'] || '').trim()));
      (data.resultsSpellings.get(enrollmentMatchKey(oldNo)) || new Map()).forEach((count, spelling) => variants.add(spelling));
      Array.from(variants).forEach(v => variants.add(enrollmentCleanNo(v)));
      variants.delete(''); variants.delete(target);
      if(renumbered) variants.delete(oldNo);
      variants.forEach(variant => {
        knownProfile.add(enrollmentProfileKey(variant));
        knownContact.add(enrollmentContactKey(variant));
        const move = (node, store, fromKey, toKey, counter) => {
          if(fromKey === toKey || !store[fromKey]) return;
          const from = `${node}/${fromKey}`;
          const to = `${node}/${toKey}`;
          if(store[toKey] || updates[to] !== undefined){
            conflicts.push({ node, fromPath: from, toPath: to, fromVal: store[fromKey], toVal: store[toKey] !== undefined ? store[toKey] : updates[to], variant, target });
            return;
          }
          updates[to] = store[fromKey];
          updates[from] = null;
          stats[counter]++;
        };
        move('enrollmentProfiles', profiles, enrollmentProfileKey(variant), enrollmentProfileKey(target), 'profiles');
        move('studentContacts', contacts, enrollmentContactKey(variant), enrollmentContactKey(target), 'contacts');
        move(PARENT_REQUEST_PATH, requests, enrollmentContactKey(variant), enrollmentContactKey(target), 'requests');
        tasks.push((async () => {
          const fromMed = `enrollmentMedical/${enrollmentProfileKey(variant)}`;
          const toMed = `enrollmentMedical/${enrollmentProfileKey(target)}`;
          const privFrom = enrollmentKey(variant);
          const privTo = enrollmentKey(target);
          const [medSrc, medDst, events] = await Promise.all([
            fromMed !== toMed ? get(ref(db, fromMed)) : Promise.resolve(null),
            fromMed !== toMed ? get(ref(db, toMed)) : Promise.resolve(null),
            privFrom !== privTo ? get(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privFrom}/events`)) : Promise.resolve(null)
          ]);
          if(medSrc && medSrc.exists()){
            if(medDst.exists() || updates[toMed] !== undefined){
              conflicts.push({ node: 'enrollmentMedical', fromPath: fromMed, toPath: toMed, fromVal: medSrc.val(), toVal: medDst.exists() ? medDst.val() : updates[toMed], variant, target });
            }else{
              updates[toMed] = medSrc.val();
              updates[fromMed] = null;
              stats.medical++;
            }
          }
          if(events){
            Object.entries(events.val() || {}).forEach(([id, event]) => {
              updates[`${ENROLLMENT_PRIVATE_PATH}/${privTo}/events/${id}`] = { ...event, assessmentNo: privTo };
              updates[`${ENROLLMENT_PRIVATE_PATH}/${privFrom}/events/${id}`] = null;
              stats.history++;
            });
          }
        })());
      });
    }
    await Promise.all(tasks);

    // Exam records: every record of a learner carries the same Assessment No.
    Object.entries(root || {}).forEach(([id, record]) => {
      if(id === ENROLLMENT_NODE || !record || typeof record !== 'object' || enrollmentOnlyRecord(record)) return;
      const asm = enrollmentAssessmentNo(record);
      const target = targets.get(enrollmentMatchKey(asm));
      if(target && enrollmentKey(asm) !== enrollmentKey(target) && String(record['Assessment No'] || '') !== target){
        updates[`${resultsPath}/${id}/Assessment No`] = target;
        stats.exams++;
      }
    });

    // Stored grade follows the latest exam record (skipped for rows whose registry record is moving).
    const grade = staleGradeUpdates(storedRows, row => renumberedRegistry.has(row));
    Object.assign(updates, grade.updates);
    stats.grades = grade.count;

    stats.orphans = Object.keys(profiles).filter(k => !knownProfile.has(k)).length +
      Object.keys(contacts).filter(k => !knownContact.has(k)).length;
    conflicts.forEach((conflict, index) => { conflict.id = String(index); });
    return { updates, stats, conflicts };
  }

  // Which copy of the data to keep when an old spelling and the learner's number both have data.
  function conflictStamp(value){
    const v = value && typeof value === 'object' ? value : {};
    return Math.max(0, ...['updatedAt', 'createdAt', 'sentAt', 'requestedAt', 'statusUpdatedAt'].map(k => Number(v[k]) || 0));
  }

  function applyConflictChoice(updates, conflict, choice){
    if(choice === 'skip') return;
    const resolved = choice === 'newest'
      ? (conflictStamp(conflict.fromVal) > conflictStamp(conflict.toVal) ? 'old' : 'current')
      : choice;
    if(resolved === 'old') updates[conflict.toPath] = conflict.fromVal;
    updates[conflict.fromPath] = null;
  }

  // ── Data-health tools ────────────────────────────────────────────────────────────────────────
  async function writeInChunks(updates, size = 300){
    const paths = Object.keys(updates);
    for(let i = 0; i < paths.length; i += size){
      const chunk = {};
      paths.slice(i, i + size).forEach(path => { chunk[path] = updates[path]; });
      await update(ref(db), chunk);
    }
    return paths.length;
  }

  // Results records keep the Assessment No they were typed with. Strip "/" and "-" so every screen
  // sees one spelling; the normal admin load then moves each learner's Enrollment data to match.
  async function cleanResultsNumbers(){
    if(!isAdmin()){ notify('Only an Advanced Admin can clean Results numbers.', 'error'); return; }
    // Term Lock means read-only: records in locked terms are never rewritten here.
    let locks = {};
    try{ const lockSnap = await get(ref(db, 'termLocks')); locks = lockSnap.exists() ? lockSnap.val() : {}; }
    catch(error){ notify('Could not read the term locks, so nothing was changed: ' + error.message, 'error'); return; }
    const { changes, conflicts, lockedSkipped } = cleanResultsPlan(root, locks);
    if(!changes.length && !conflicts.length){
      notify(lockedSkipped
        ? `Nothing to clean outside locked terms (${lockedSkipped} record${lockedSkipped === 1 ? '' : 's'} in locked terms were left alone).`
        : 'Every Assessment No on the Results records is already clean.', lockedSkipped ? 'info' : 'success');
      return;
    }
    const sample = changes.slice(0, 12).map(c =>
      `<li>${enrollmentEscape(c.display)}: <strong>${enrollmentEscape(c.from)}</strong> → <strong>${enrollmentEscape(c.to)}</strong></li>`).join('');
    const lockNote = lockedSkipped
      ? `<p><strong>${lockedSkipped} record${lockedSkipped === 1 ? '' : 's'} in locked terms will be left alone.</strong> To clean them, unlock the term in Settings → Term Lock, run this again, then lock it again.</p>` : '';
    const skipped = conflicts.length
      ? `<p><strong>${conflicts.length} record(s) skipped</strong>: the cleaned number would clash with a different learner’s name. Fix these by hand: ${enrollmentEscape(conflicts.slice(0, 5).map(c => `${c.display} (${c.from})`).join(', '))}${conflicts.length > 5 ? '…' : ''}</p>` : '';
    const ok = await enrollmentDialog(MicroModal, {
      title: `Clean ${changes.length} Results number${changes.length === 1 ? '' : 's'}?`,
      html: `<p>Only the Assessment No field changes (“/” and “-” removed). Scores, grades and names are untouched. Do this when nobody is typing in Quick Entry.</p>
        <ul style="text-align:left;max-height:220px;overflow:auto">${sample}${changes.length > 12 ? `<li>…and ${changes.length - 12} more</li>` : ''}</ul>${lockNote}${skipped}`,
      confirmText: `Clean ${changes.length}`,
      width: 620,
      onConfirm: () => changes.length > 0
    });
    if(!ok) return;
    const updates = {};
    changes.forEach(c => { updates[`${resultsPath}/${c.id}/Assessment No`] = c.to; });
    await writeInChunks(updates);
    notify(`${changes.length} Results number${changes.length === 1 ? '' : 's'} cleaned.`, 'success');
    await load();
  }

  // Read-only report of everything that makes Enrollment and Results disagree.
  async function openReconcile(){
    const rep = reconcileReport(root);
    const table = (rows, empty) => rows.length
      ? `<table style="width:100%;font-size:.8rem;text-align:left;border-collapse:collapse">${rows.slice(0, 60).map(r =>
          `<tr><td style="padding:3px 6px">${enrollmentEscape(r['Official Student Name'] || r.Name || 'Unnamed')}</td><td style="padding:3px 6px"><strong>${enrollmentEscape(r['Assessment No'])}</strong></td><td style="padding:3px 6px">${enrollmentEscape(r.Grade || r.Class || '')}</td></tr>`).join('')}
          ${rows.length > 60 ? `<tr><td colspan="3" style="padding:3px 6px">…and ${rows.length - 60} more</td></tr>` : ''}</table>`
      : `<p style="color:#27ae60;margin:4px 0">✓ ${empty}</p>`;
    const spelled = rep.spelled.length
      ? `<table style="width:100%;font-size:.8rem;text-align:left">${rep.spelled.slice(0, 40).map(s =>
          `<tr><td style="padding:3px 6px">${s.spellings.map(([n, c]) => `<strong>${enrollmentEscape(n)}</strong> ×${c}`).join(' · ')}</td></tr>`).join('')}</table>`
      : '<p style="color:#27ae60;margin:4px 0">✓ Every learner has one spelling across exam records.</p>';
    await enrollmentDialog(MicroModal, {
      title: 'Reconcile Enrollment and Results',
      html: `<div style="text-align:left;max-height:62vh;overflow:auto">
        <h4 style="margin:6px 0">1 · Scored in Results but not in the registry (${rep.unregistered.length})</h4>
        <p style="font-size:.78rem;margin:0 0 4px">Import them with “Import learners for review”, or the number is mistyped.</p>${table(rep.unregistered, 'Every scored learner has an enrollment record.')}
        <h4 style="margin:12px 0 6px">2 · Active in the registry but no exam scores (${rep.noScores.length})</h4>
        <p style="font-size:.78rem;margin:0 0 4px">New joiners are normal. Otherwise the number differs from their exam records, or they left.</p>${table(rep.noScores, 'Every active learner has exam records.')}
        <h4 style="margin:12px 0 6px">3 · Exam records with different spellings of one number (${rep.spelled.length})</h4>${spelled}
        <h4 style="margin:12px 0 6px">4 · Exam records with no Assessment No (${rep.missingAssessmentNo})</h4>
        <p style="font-size:.78rem;margin:0">${rep.missingAssessmentNo ? 'These cannot be matched to anyone; add the number in Results.' : '✓ None.'}</p>
        </div>`,
      confirmText: 'Close',
      cancelText: false,
      width: 760,
      onConfirm: () => true
    });
  }

  // Year-end: every active learner moves up one grade in the REGISTRY (the grade then holds until they
  // sit an exam in the new year). The top grade graduates and becomes inactive. Past exams are untouched.
  // Reinstates EVERY inactive learner in the current filter (search, grade, age, ULI, Assessment No, status) in one go.
  // Same effect per learner as the single "Reinstate": status -> active, exitAt cleared, one 'reinstated' history event.
  async function bulkReinstate(){
    if(!isAdmin()){ notify('Only an Advanced Admin can reinstate learners.', 'error'); return; }
    const targets = filteredRows.filter(row => !row._pendingBackfill && rowStatus(row) === 'inactive');
    if(!targets.length){ notify('No inactive learners in the current filter.', 'info'); return; }
    const tally = new Map();
    targets.forEach(row => { const k = gradeOf(row) || 'No grade'; tally.set(k, (tally.get(k) || 0) + 1); });
    const lines = Array.from(tally.entries()).sort((a, b) => collator.compare(a[0], b[0]))
      .map(([k, n]) => `<li>${enrollmentEscape(k)}: <strong>${n}</strong></li>`).join('');
    let details = '';
    const confirmed = await enrollmentDialog(MicroModal, {
      title: `Reinstate ${targets.length} learner${targets.length === 1 ? '' : 's'}?`,
      html: `<p style="font-size:.85rem">Every <strong>inactive</strong> learner in the current filter will become <strong>active</strong> again.</p>
        <ul style="text-align:left">${lines}</ul>
        <label for="enrollment-reason">Correction / reinstatement reason<textarea id="enrollment-reason" maxlength="500" placeholder="Required explanation"></textarea></label>`,
      confirmText: `Reinstate ${targets.length}`,
      width: 520,
      onConfirm: (form, errorBox) => {
        details = String(form.querySelector('#enrollment-reason')?.value || '').trim();
        if(!details){
          errorBox.textContent = 'Enter the reason or details.';
          errorBox.hidden = false;
          return false;
        }
        return true;
      }
    });
    if(!confirmed) return;
    const now = Date.now();
    const actor = user()?.name || user()?.displayName || user()?.email || 'Staff';
    const actorUid = user()?.uid || '';
    const updates = {};
    targets.forEach(row => {
      const profilePath = row._storage === 'legacy'
        ? `${resultsPath}/${row._storageKey}`
        : `${resultsPath}/${ENROLLMENT_NODE}/${row._storageKey || row.key}`;
      const privateKey = enrollmentKey(row['Assessment No']);
      const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
      updates[`${profilePath}/enrollmentStatus`] = 'active';
      updates[`${profilePath}/statusUpdatedAt`] = now;
      updates[`${profilePath}/exitAt`] = null;
      updates[`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`] = {
        action: 'reinstated', category: 'reinstatement', details,
        recordedAt: now, recordedBy: actor, recordedByUid: actorUid,
        grade: row.Grade || row.Class || '', assessmentNo: privateKey
      };
    });
    const n = await writeInChunks(updates);
    notify(`${targets.length} learner${targets.length === 1 ? '' : 's'} reinstated (${n} fields written).`, 'success');
    await load();
  }

  // Bulk status change for the current filter: 'activate' (needs_review -> active) or 'leave' (active -> inactive).
  // Same per-learner writes and history events as the single Confirm / Record departure actions.
  async function bulkStatus(kind){
    if(!isAdmin()){ notify('Only an Advanced Admin can do this for many learners at once.', 'error'); return; }
    const leaving = kind === 'leave';
    const fromStatus = leaving ? 'active' : 'needs_review';
    const targets = filteredRows.filter(row => !row._pendingBackfill && rowStatus(row) === fromStatus);
    if(!targets.length){ notify(`No ${leaving ? 'active' : 'needs-review'} learners in the current filter.`, 'info'); return; }
    if(leaving && targets.length === data.rows.length){ notify('Narrow the filter first (for example by grade): this would mark every learner as left.', 'warning'); return; }
    const tally = new Map();
    targets.forEach(row => { const k = gradeOf(row) || 'No grade'; tally.set(k, (tally.get(k) || 0) + 1); });
    const lines = Array.from(tally.entries()).sort((a, b) => collator.compare(a[0], b[0]))
      .map(([k, n]) => `<li>${enrollmentEscape(k)}: <strong>${n}</strong></li>`).join('');
    let category = leaving ? '' : 'enrollment_review';
    let details = leaving ? '' : 'Enrollment confirmed active by authorized staff.';
    const noun = `${targets.length} learner${targets.length === 1 ? '' : 's'}`;
    const confirmed = await enrollmentDialog(MicroModal, {
      title: leaving ? `Record departure for ${noun}?` : `Confirm ${noun} as actively enrolled?`,
      html: `<p style="font-size:.85rem">${leaving ? 'Every <strong>active</strong> learner in the current filter will be marked as <strong>left</strong>.' : 'Every learner <strong>needing review</strong> in the current filter will be confirmed as <strong>active</strong>.'}</p>
        <ul style="text-align:left">${lines}</ul>` + (leaving
        ? '<label for="enrollment-category">Departure category<select id="enrollment-category"><option value="">Select a category</option><option value="transfer">Transfer</option><option value="death">Death</option><option value="withdrawal">Withdrawal</option><option value="other">Other</option></select></label><label for="enrollment-reason">Reason / details<textarea id="enrollment-reason" maxlength="500" placeholder="Required explanation"></textarea></label>'
        : ''),
      confirmText: leaving ? `Record ${targets.length} departure${targets.length === 1 ? '' : 's'}` : `Confirm ${targets.length}`,
      width: 520,
      onConfirm: (form, errorBox) => {
        if(!leaving) return true;
        category = String(form.querySelector('#enrollment-category')?.value || '');
        details = String(form.querySelector('#enrollment-reason')?.value || '').trim();
        if(!category || !details){
          errorBox.textContent = !category ? 'Choose a departure category.' : 'Enter the reason or details.';
          errorBox.hidden = false;
          return false;
        }
        return true;
      }
    });
    if(!confirmed) return;
    const now = Date.now();
    const actor = user()?.name || user()?.displayName || user()?.email || 'Staff';
    const actorUid = user()?.uid || '';
    const updates = {};
    targets.forEach(row => {
      const profilePath = row._storage === 'legacy'
        ? `${resultsPath}/${row._storageKey}`
        : `${resultsPath}/${ENROLLMENT_NODE}/${row._storageKey || row.key}`;
      const privateKey = enrollmentKey(row['Assessment No']);
      const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
      updates[`${profilePath}/enrollmentStatus`] = leaving ? 'inactive' : 'active';
      updates[`${profilePath}/statusUpdatedAt`] = now;
      if(leaving) updates[`${profilePath}/exitAt`] = now;
      else{ updates[`${profilePath}/reviewedAt`] = now; updates[`${profilePath}/reviewRequired`] = false; }
      updates[`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`] = {
        action: leaving ? 'departure' : 'review_confirmed', category, details,
        recordedAt: now, recordedBy: actor, recordedByUid: actorUid,
        grade: row.Grade || row.Class || '', assessmentNo: privateKey
      };
    });
    const n = await writeInChunks(updates);
    notify(`${noun} ${leaving ? 'marked as left' : 'confirmed active'} (${n} fields written).`, 'success');
    await load();
  }

  async function promoteGrades(){
    if(!isAdmin()){ notify('Only an Advanced Admin can run the year-end promotion.', 'error'); return; }
    const defaultYear = new Date().getFullYear() + 1;
    const preview = planPromotion(root, defaultYear);
    if(!preview.length){ notify(`Nobody to promote for ${defaultYear}: everyone is already promoted, or there are no active learners.`, 'info'); return; }
    // One row per source grade, with an EDITABLE destination: any grade, "Graduate", or "Don't promote" (repeaters).
    const counts = new Map();
    preview.forEach(it => counts.set(it.from, (counts.get(it.from) || 0) + 1));
    const defaultTo = from => { const n = parseInt(String(from).replace(/\D+/g, ''), 10); return n >= 9 ? 'graduate' : `Grade ${n + 1}`; };
    const optionsFor = from => {
      const def = defaultTo(from);
      const opts = [];
      for(let g = 1; g <= 9; g++) opts.push([`Grade ${g}`, `Grade ${g}`]);
      opts.push(['graduate', 'Graduate (inactive)'], ['skip', "Don't promote (stay)"]);
      return opts.map(([v, t]) => `<option value="${v}"${v === def ? ' selected' : ''}>${enrollmentEscape(t)}</option>`).join('');
    };
    const rowsHtml = Array.from(counts.entries()).sort((x, y) => collator.compare(x[0], y[0]))
      .map(([from, n]) => `<tr><td style="padding:.2rem .4rem">${enrollmentEscape(from)} <strong>(${n})</strong> →</td><td><select data-em-promo-map="${enrollmentEscape(from)}">${optionsFor(from)}</select></td></tr>`).join('');
    const choice = await enrollmentDialog(MicroModal, {
      title: 'Year-end promotion',
      html: `<label>Academic year they are moving INTO<input id="em-promo-year" type="number" min="2000" max="2100" value="${defaultYear}" required></label>
        <p style="font-size:.8rem;margin:.6rem 0 .2rem">Where does each class go? Change any destination below.</p>
        <table style="text-align:left">${rowsHtml}</table>
        <p style="font-size:.8rem">Run this once, after the last exam of the year. Learners already promoted for that year are skipped. Graduating learners are marked inactive. Exam records are not changed.</p>`,
      confirmText: `Promote ${preview.length} learner${preview.length === 1 ? '' : 's'}`,
      width: 560,
      onConfirm: (form, errorBox) => {
        const y = Number(form.querySelector('#em-promo-year')?.value);
        if(!Number.isInteger(y) || y < 2000 || y > 2100){
          errorBox.textContent = 'Enter a valid year, e.g. ' + defaultYear + '.';
          errorBox.hidden = false;
          return false;
        }
        const mapping = {};
        form.querySelectorAll('[data-em-promo-map]').forEach(sel => { mapping[sel.dataset.emPromoMap] = sel.value; });
        return { year: y, mapping };
      }
    });
    if(!choice) return;
    const { year, mapping } = choice;
    const items = planPromotion(root, year, 9, mapping);
    if(!items.length){ notify(`Nobody to promote for ${year}.`, 'info'); return; }
    const n = await writeInChunks(promotionUpdates(items, year, resultsPath));
    notify(`${items.length} learner${items.length === 1 ? '' : 's'} promoted for ${year} (${n} fields written).`, 'success');
    await load();
  }

  // Rolls one year's promotion back: grades return to promotedFrom, graduates become active again.
  // Learners who already sat an exam in the new year are left alone (that exam now decides their grade).
  async function undoPromotion(){
    if(!isAdmin()){ notify('Only an Advanced Admin can undo a promotion.', 'error'); return; }
    const years = promotionYears(root);
    if(!years.length){ notify('There is no promotion to undo.', 'info'); return; }
    const first = planUndoPromotion(root, years[0]);
    const tally = new Map();
    first.items.forEach(it => { const k = it.graduated ? `back from graduated → ${it.from}` : `→ ${it.from}`; tally.set(k, (tally.get(k) || 0) + 1); });
    const lines = Array.from(tally.entries()).sort((a, b) => collator.compare(a[0], b[0]))
      .map(([k, n]) => `<li>${enrollmentEscape(k)}: <strong>${n}</strong></li>`).join('');
    const year = await enrollmentDialog(MicroModal, {
      title: 'Undo year-end promotion',
      html: `<label>Promotion year to undo (the year they moved INTO)<input id="em-undo-year" type="number" min="2000" max="2100" value="${years[0]}" required></label>
        <p style="font-size:.8rem;text-align:left">Preview for ${years[0]}: ${first.items.length} learner(s) go back${first.skipped.length ? `, ${first.skipped.length} skipped (already sat an exam that year)` : ''}.</p>
        <ul style="text-align:left">${lines}</ul>
        <p style="font-size:.8rem;text-align:left">Exam records are not touched. Changing the year recalculates the list when you confirm.</p>`,
      confirmText: 'Undo promotion',
      width: 540,
      onConfirm: (form, errorBox) => {
        const y = Number(form.querySelector('#em-undo-year')?.value);
        if(!years.includes(y)){
          errorBox.textContent = 'No promotion on file for that year. Years on file: ' + years.join(', ') + '.';
          errorBox.hidden = false;
          return false;
        }
        return y;
      }
    });
    if(!year) return;
    const { items, skipped } = planUndoPromotion(root, year);
    if(!items.length){ notify(`Nothing could be undone for ${year}${skipped.length ? ` (${skipped.length} already sat an exam)` : ''}.`, 'info'); return; }
    await writeInChunks(undoPromotionUpdates(items, resultsPath));
    notify(`${items.length} learner${items.length === 1 ? '' : 's'} restored to their previous grade${skipped.length ? `; ${skipped.length} skipped because they already sat an exam in ${year}` : ''}.`, 'success');
    await load();
  }

  async function syncAllData(){
    if(!isAdmin()) return;
    syncButton.disabled = true;
    try{
      const { updates, stats, conflicts } = await buildSyncPlan();
      const lines = [
        [stats.numbers, 'learner Assessment No(s) aligned (record, profile, medical alert, contacts, history)'],
        [stats.duplicates, 'duplicate record(s) deleted'],
        [stats.exams, 'exam record(s) given the learner’s Assessment No'],
        [stats.profiles + stats.medical + stats.contacts + stats.requests + stats.history, 'profile / medical / contact / request / history item(s) moved to the right number'],
        [stats.grades, 'stored grade(s) updated from the latest exam']
      ].filter(([n]) => n > 0);
      if(!Object.keys(updates).length && !conflicts.length){
        notify(stats.blocked.length
          ? `Nothing could be changed. ${stats.blocked.length} blocked. First: ${stats.blocked[0]}`
          : 'All student data is already in sync.', stats.blocked.length ? 'error' : 'success');
        return;
      }
      const nodeNames = { enrollmentProfiles: 'Profile', enrollmentMedical: 'Medical alert', studentContacts: 'Home contacts', enrollmentRequests: 'Parent request' };
      const choiceOptions = (selected) => [
        ['newest', 'Keep the newest'], ['current', 'Keep the current number’s data'], ['old', 'Keep the old spelling’s data'], ['skip', 'Skip (leave both)']
      ].map(([value, label]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`).join('');
      const conflictHtml = conflicts.length ? `
        <p><strong>${conflicts.length} item(s) exist under both spellings.</strong> Choose which copy to keep; the other copy is deleted.</p>
        <p><label>Apply to all: <select data-conflict-all>${choiceOptions('newest')}</select></label></p>
        <div style="max-height:30vh;overflow:auto;text-align:left">${conflicts.map(c => `
          <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:4px 0;border-bottom:1px solid rgba(0,0,0,.08)">
            <span style="font-size:.85rem">${enrollmentEscape(nodeNames[c.node] || c.node)}: <strong>${enrollmentEscape(c.variant)}</strong> and <strong>${enrollmentEscape(c.target)}</strong></span>
            <select data-conflict="${c.id}">${choiceOptions('newest')}</select>
          </div>`).join('')}</div>` : '';
      const blockedHtml = stats.blocked.length
        ? `<p><strong>${stats.blocked.length} learner(s) cannot be moved automatically:</strong></p><ul style="text-align:left;max-height:15vh;overflow:auto">${stats.blocked.slice(0, 10).map(c => `<li>${enrollmentEscape(c)}</li>`).join('')}</ul>` : '';
      const orphanHtml = stats.orphans ? `<p>${stats.orphans} profile/contact entr${stats.orphans === 1 ? 'y' : 'ies'} match no learner and are left untouched.</p>` : '';
      const result = await enrollmentDialog(MicroModal, {
        title: 'Sync all student data?',
        html: `${lines.length ? `<p>This applies these changes in one update:</p><ul style="text-align:left">${lines.map(([n, t]) => `<li><strong>${n}</strong> ${enrollmentEscape(t)}</li>`).join('')}</ul>` : ''}${conflictHtml}${blockedHtml}${orphanHtml}`,
        confirmText: 'Sync now',
        width: 680,
        onOpen: modal => {
          const all = modal.querySelector('[data-conflict-all]');
          if(all) all.addEventListener('change', () => modal.querySelectorAll('[data-conflict]').forEach(sel => { sel.value = all.value; }));
        },
        onConfirm: form => {
          const choices = {};
          form.querySelectorAll('[data-conflict]').forEach(sel => { choices[sel.dataset.conflict] = sel.value; });
          return { choices };
        }
      });
      if(!result) return;
      const final = { ...updates };
      conflicts.forEach(conflict => applyConflictChoice(final, conflict, result.choices[conflict.id] || 'newest'));
      if(!Object.keys(final).length){
        notify('Nothing was changed.', 'success');
        return;
      }
      await update(ref(db), final);
      notify('Student data synchronized across all records.', 'success');
      await load();
    }finally{
      syncButton.disabled = false;
    }
  }

  // Hidden same-learner copies (differing only by "/", "-" or spaces) are deleted, not just hidden.
  function duplicateDeletes(){
    const deletes = {};
    data.rows.forEach(row => (row._duplicates || []).forEach(dup => {
      deletes[dup._storage === 'legacy'
        ? `${resultsPath}/${dup._storageKey}`
        : `${resultsPath}/${ENROLLMENT_NODE}/${dup._storageKey}`] = null;
    }));
    return deletes;
  }

  function removableDuplicates(){
    const list = [];
    data.rows.forEach(keep => (keep._duplicates || []).forEach(dup => {
      if((dup.enrollmentStatus || 'active') === 'needs_review') list.push({ keep, dup });
    }));
    return list;
  }

  async function removeDuplicates(){
    if(!isAdmin()) return;
    const list = removableDuplicates();
    if(!list.length) return;
    const items = list.map(({ keep, dup }) =>
      `<li>${enrollmentEscape(dup['Official Student Name'] || dup.Name || 'Unnamed')}: remove <strong>${enrollmentEscape(dup['Assessment No'])}</strong> (Needs review), keep <strong>${enrollmentEscape(keep['Assessment No'])}</strong></li>`).join('');
    const confirmed = await enrollmentDialog(MicroModal, {
      title: 'Remove duplicate records?',
      html: `<p>These records are the same learner as another record, spelled differently. Only the unconfirmed “Needs review” copy is removed. Exam results are not touched.</p><ul style="text-align:left;max-height:40vh;overflow:auto">${items}</ul>`,
      confirmText: `Remove ${list.length}`,
      width: 620,
      onConfirm: () => true
    });
    if(!confirmed) return;
    const updates = {};
    list.forEach(({ dup }) => {
      updates[dup._storage === 'legacy'
        ? `${resultsPath}/${dup._storageKey}`
        : `${resultsPath}/${ENROLLMENT_NODE}/${dup._storageKey}`] = null;
    });
    try{
      await update(ref(db), updates);
      notify(`${list.length} duplicate record(s) removed.`, 'success');
      await load();
    }catch(error){
      notify('Could not remove duplicates: ' + error.message, 'error');
    }
  }

  async function backfill(){
    if(!isAdmin()){
      notify('Only an Advanced Admin can import learners for review.', 'error');
      return;
    }
    const candidates = data.rows.filter(row => row._pendingBackfill);
    if(!candidates.length){
      notify('There are no unregistered learners to import.', 'info');
      return;
    }
    const confirmation = await enrollmentDialog(MicroModal, {
      title: 'Import learners for review?',
      html: `<p>${candidates.length} learner(s) found in existing Results records will be added as Needs review. Only identity fields are copied; exam terms and grades are not. An administrator must enter and confirm each learner’s current enrollment grade. Existing profiles and score rows will not be overwritten. ${data.missingAssessmentNo} record(s) without an Assessment No cannot be matched.</p>`,
      confirmText: 'Import for review',
      onConfirm: () => true
    });
    if(!confirmation) return;
    const now = Date.now();
    const added = [];
    const failed = [];
    try{
      for(const row of candidates){
        try{
          const result = await runTransaction(ref(db, `${resultsPath}/${ENROLLMENT_NODE}/${row.key}`), current => {
            if(current !== null) return;
            return {
              recordType: 'enrollment',
              'Assessment No': row['Assessment No'],
              'Official Student Name': row['Official Student Name'] || row.Name || '',
              Grade: '',
              enrollmentGrade: '',
              Class: '',
              ULI: row.ULI || '',
              enrollmentStatus: 'needs_review',
              enrollmentProfileConfirmed: false,
              reviewRequired: true,
              profileSource: 'results_discovery',
              backfilledAt: now
            };
          }, { applyLocally: false });
          if(result.committed) added.push(row.key);
        }catch(error){
          failed.push(`${row['Assessment No']}: ${error.message}`);
        }
      }
      if(failed.length){
        notify(`${added.length} learner(s) imported; ${failed.length} failed. First error: ${failed[0]}`, 'error');
      }else{
        notify(`${added.length} learner(s) imported as Needs review. Their current grades still need confirmation; Results records were left unchanged.`, 'success');
      }
      await load();
    }catch(error){
      notify('Enrollment backfill failed: ' + error.message, 'error');
    }
  }

  async function editProfile(row){
    if(!isAdmin()){
      notify('Only an Advanced Admin can edit enrollment profiles.', 'error');
      return;
    }
    const storageKey = String(row._storageKey || row.key || '').trim();
    if(!storageKey) throw new Error('This learner has no valid enrollment key.');
    const profilePath = row._storage === 'legacy'
      ? `${resultsPath}/${storageKey}`
      : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
    const profileKey = enrollmentProfileKey(row['Assessment No']);
    const contactKey = enrollmentContactKey(row['Assessment No']);
    const [profileSnapshot, medicalSnapshot, contactSnapshot] = await Promise.all([
      get(ref(db, `enrollmentProfiles/${profileKey}`)),
      get(ref(db, `enrollmentMedical/${profileKey}`)),
      get(ref(db, `studentContacts/${contactKey}`))
    ]);
    const existing = profileSnapshot.exists() ? profileSnapshot.val() || {} : {};
    const existingMedical = medicalSnapshot.exists() ? medicalSnapshot.val() || {} : {};
    const legacyContact = contactSnapshot.exists() ? contactSnapshot.val() || {} : {};
    const profileOrLegacyContact = (profileField, legacyField) =>
      Object.prototype.hasOwnProperty.call(existing, profileField)
        ? existing[profileField]
        : legacyContact[legacyField];
    const today = new Date().toISOString().slice(0, 10);
    const gradeSuggestions = [...new Set(data.rows.map(r => String(r.Grade || r.Class || '').trim()).filter(Boolean))]
      .sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const field = (id, label, value, o = {}) => `
      <label class="ep-field${o.span ? ' ep-span2' : ''}" for="enrollment-profile-${id}">
        <span class="ep-label">${label}${o.required ? '<i class="ep-req" aria-hidden="true">*</i>' : ''}${o.optional ? '<em>Optional</em>' : ''}</span>
        <input id="enrollment-profile-${id}" type="${o.type || 'text'}" maxlength="${o.max || 120}" value="${enrollmentEscape(value || '')}"
          autocomplete="off"${o.required ? ' aria-required="true"' : ''}${o.placeholder ? ` placeholder="${enrollmentEscape(o.placeholder)}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.inputmode ? ` inputmode="${o.inputmode}"` : ''}${o.maxToday ? ` max="${today}"` : ''}>
        ${o.hint ? `<span class="ep-hint">${o.hint}</span>` : ''}
      </label>`;
    const area = (id, label, value, max, o = {}) => `
      <label class="ep-field${o.span === false ? '' : ' ep-span2'}" for="enrollment-profile-${id}">
        <span class="ep-label">${label}${o.optional ? '<em>Optional</em>' : ''}</span>
        <textarea id="enrollment-profile-${id}" maxlength="${max}"${o.placeholder ? ` placeholder="${enrollmentEscape(o.placeholder)}"` : ''}>${enrollmentEscape(value || '')}</textarea>
        <span class="ep-hint"><span>${o.hint || ''}</span><span data-ep-count="enrollment-profile-${id}" data-max="${max}">0 / ${max}</span></span>
      </label>`;
    const section = (id, icon, title, desc, body) => `
      <section class="ep-sec" id="ep-sec-${id}">
        <div class="ep-sec-head"><span class="ep-sec-icon" aria-hidden="true">${icon}</span><div><h3>${title}</h3><p>${desc}</p></div></div>
        ${body}
      </section>`;
    const publicName = row['Official Student Name'] || row.Name || '';
    // Exam- or promotion-derived grades are the truth: auto-fill them (the stored profile's grade is stale after a promotion).
    const gradeAutoFilled = row._gradeSource === 'exam' || Number(row.promotedForYear) > 0;
    const currentGrade = gradeAutoFilled ? (row.Grade || row.Class || '') :
      (existing.currentGrade ||
      (gradeKnown(row) ? row.Grade || row.Class || '' : ''));
    const currentStatus = rowStatus(row);
    const statusText = currentStatus === 'needs_review' ? 'Needs review' : currentStatus === 'inactive' ? (graduatedLabel(row) || 'Inactive') : 'Active';
    const html = `
      <div class="ep">
        <div class="ep-hero">
          <div class="ep-avatar" aria-hidden="true"><span data-ep-initials>${enrollmentEscape(enrollmentInitials(publicName))}</span><img data-ep-photo alt="" hidden referrerpolicy="no-referrer"></div>
          <div class="ep-hero-text">
            <div class="ep-hero-name">${enrollmentEscape(publicName || 'Unnamed student')}</div>
            <div class="ep-hero-meta">Assessment No ${enrollmentEscape(row['Assessment No'] || '—')}${row.ULI ? ` · ULI ${enrollmentEscape(row.ULI)}` : ''}</div>
          </div>
          <div class="ep-tags">
            <span class="ep-tag">${enrollmentEscape(currentGrade || 'Grade not confirmed')}</span>
            <span class="ep-tag ep-tag--${currentStatus}">${statusText}</span>
            ${repeaterNote(row) ? `<span class="ep-tag" title="Reinstated after graduating; the earlier graduation stays on record">🎓 ${enrollmentEscape(repeaterNote(row))}</span>` : ''}
            ${row.exitAt ? `<span class="ep-tag" title="Departure date">🚪 Departed ${enrollmentEscape(formatDate(row.exitAt))}</span>` : ''}
          </div>
        </div>
        <nav class="ep-nav" aria-label="Profile sections">
          <button type="button" data-ep-jump="learner">Learner</button>
          <button type="button" data-ep-jump="placement">Placement</button>
          <button type="button" data-ep-jump="guardian">Guardian</button>
          <button type="button" data-ep-jump="emergency">Emergency</button>
        </nav>
        <div class="ep-body">
          ${section('learner', '🪪', 'Learner details', 'Identity as it appears on official records.',
            `<div class="ep-grid">
              ${field('official-name', 'Official / legal name', publicName, { required: true, span: true, placeholder: 'As on the birth certificate' })}
              ${field('assessment-no', 'Assessment No', row['Assessment No'], { required: true, max: 80, hint: 'Changing this moves the learner’s profile, contacts, history and results to the new number.' })}
              <label class="ep-field ep-span2" id="enrollment-profile-merge-wrap" for="enrollment-profile-merge" style="display:none">
                <span class="ep-label"><input type="checkbox" id="enrollment-profile-merge"> <span data-ep-merge-text>Replace the other record with this one</span></span>
              </label>
              ${field('preferred-name', 'Preferred name', existing.preferredName, { optional: true, max: 80 })}
              ${field('uli', 'ULI / learner identifier', existing.uli || row.ULI, { max: 80 })}
              ${field('date-of-birth', 'Date of birth', profileOrLegacyContact('dateOfBirth', 'dob'), { type: 'date', max: 10, maxToday: true })}
              ${field('gender', 'Sex / gender', existing.gender, { max: 40, optional: true, hint: 'Only if required' })}
              ${field('nationality', 'Nationality / citizenship', existing.nationality, { max: 80, optional: true, hint: 'Only if policy requires it' })}
              ${field('home-language', 'Home language(s)', existing.homeLanguage, { max: 100, optional: true })}
            </div>`)}
          ${section('placement', '🎓', 'Placement', 'Where the learner is enrolled now and where they came from.',
            `<div class="ep-callout"><span aria-hidden="true">ⓘ</span><span>Verify the current grade from school enrollment records. Do not copy it from exam results.</span></div>
            <div class="ep-grid">
              ${field('current-grade', 'Current enrollment grade', currentGrade, { required: true, max: 80, list: 'ep-grade-list', placeholder: 'e.g. Grade 4' })}
              ${field('class-stream', 'Class / stream', (gradeAutoFilled ? '' : existing.classStream) || (row.Class !== row.Grade ? row.Class : ''), { max: 80, optional: true, placeholder: 'e.g. Grade 4 East' })}
              ${field('admission-date', 'Admission date', existing.admissionDate, { type: 'date', max: 10 })}
              ${field('last-grade', 'Last grade completed', existing.lastGradeCompleted, { max: 80, optional: true })}
              ${field('previous-school', 'Previous school', existing.previousSchool, { max: 160, optional: true, span: true })}
            </div>
            <datalist id="ep-grade-list">${gradeSuggestions.map(g => `<option value="${enrollmentEscape(g)}"></option>`).join('')}</datalist>`)}
          ${section('guardian', '👪', 'Parent / guardian', 'Primary contact for school communication.',
            `<div class="ep-grid">
              ${field('guardian-name', 'Full name', profileOrLegacyContact('guardianName', 'gn'), { max: 120 })}
              ${field('guardian-relationship', 'Relationship to learner', profileOrLegacyContact('guardianRelationship', 'gr'), { max: 60, placeholder: 'e.g. Mother' })}
              ${field('guardian-phone', 'Phone', profileOrLegacyContact('guardianPhone', 'gp'), { type: 'tel', max: 40, inputmode: 'tel', placeholder: '+254 7XX XXX XXX' })}
              ${field('guardian-email', 'Email', profileOrLegacyContact('guardianEmail', 'ge'), { type: 'email', max: 120, inputmode: 'email', placeholder: 'name@example.com' })}
              ${area('home-address', 'Home address', profileOrLegacyContact('homeAddress', 'address'), 300, { optional: true, placeholder: 'Village / estate, town' })}
            </div>`)}
          ${section('emergency', '🚑', 'Emergency', 'Who to call if the guardian cannot be reached.',
            `<div class="ep-grid">
              ${field('emergency-name', 'Contact name', profileOrLegacyContact('emergencyContactName', 'en'), { max: 120 })}
              ${field('emergency-relationship', 'Relationship', profileOrLegacyContact('emergencyContactRelationship', 'er'), { max: 60 })}
              ${field('emergency-phone', 'Contact phone', profileOrLegacyContact('emergencyContactPhone', 'ep'), { type: 'tel', max: 40, inputmode: 'tel', placeholder: '+254 7XX XXX XXX', span: true })}
            </div>
            <details class="ep-medical"${existingMedical.emergencyAlert ? ' open' : ''}>
              <summary>🩺 Medical emergency alert <span class="ep-lock">Admin only</span></summary>
              <p>Record only concise, current information needed in an emergency. Do not enter a full medical history or unrelated diagnoses.</p>
              <div class="ep-grid">${area('medical-alert', 'Actionable emergency alert', existingMedical.emergencyAlert, 500, { optional: true, placeholder: 'e.g. Severe peanut allergy — carries an EpiPen' })}</div>
            </details>`)}
        </div>
      </div>`;
    const values = await enrollmentDialog(MicroModal, {
      title: 'Edit enrollment profile',
      html,
      width: 840,
      confirmText: 'Save profile',
      onOpen: modal => {
        const heroPhoto = modal.querySelector('[data-ep-photo]');
        if(heroPhoto){
          const heroInitials = modal.querySelector('[data-ep-initials]');
          const heroCandidates = enrollmentPhotoCandidates(row);
          let heroIndex = 0;
          heroPhoto.addEventListener('load', () => {
            heroPhoto.hidden = false;
            if(heroInitials) heroInitials.hidden = true;
          });
          heroPhoto.addEventListener('error', () => {
            heroIndex++;
            if(heroIndex < heroCandidates.length){ heroPhoto.src = heroCandidates[heroIndex]; return; }
            heroPhoto.hidden = true;
            if(heroInitials) heroInitials.hidden = false;
          });
          heroPhoto.src = heroCandidates[0];
        }
        const scroller = modal.querySelector('.ep-body');
        const tabs = [...modal.querySelectorAll('[data-ep-jump]')];
        const sections = tabs.map(tab => modal.querySelector(`#ep-sec-${tab.dataset.epJump}`));
        const mark = () => {
          let active = 0;
          sections.forEach((sec, i) => { if(sec.offsetTop <= scroller.scrollTop + 40) active = i; });
          if(scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) active = sections.length - 1;
          tabs.forEach((tab, i) => tab.classList.toggle('is-on', i === active));
        };
        tabs.forEach((tab, i) => tab.addEventListener('click', () => scroller.scrollTo({ top: Math.max(0, sections[i].offsetTop - 4) })));
        scroller.addEventListener('scroll', mark, { passive: true });
        mark();
        const updateCount = el => {
          const counter = modal.querySelector(`[data-ep-count="${el.id}"]`);
          if(counter) counter.textContent = `${el.value.length} / ${counter.dataset.max}`;
        };
        modal.querySelectorAll('textarea[id^="enrollment-profile-"]').forEach(updateCount);
        modal.addEventListener('input', event => {
          event.target.removeAttribute?.('aria-invalid');
          if(event.target.matches?.('textarea[id^="enrollment-profile-"]')) updateCount(event.target);
        });
      },
      onConfirm: (form, errorBox) => {
        const getValue = id => String(form.querySelector(`#enrollment-profile-${id}`)?.value || '').trim();
        const invalid = (message, fieldId) => {
          errorBox.textContent = message;
          errorBox.hidden = false;
          const target = fieldId && form.querySelector(`#enrollment-profile-${fieldId}`);
          if(target){
            target.setAttribute('aria-invalid', 'true');
            target.scrollIntoView?.({ block: 'center' });
            target.focus();
          }
          return false;
        };
        const profileValues = {
          officialName: getValue('official-name'),
          assessmentNo: enrollmentCleanNo(getValue('assessment-no')),
          preferredName: getValue('preferred-name'),
          uli: getValue('uli'),
          dateOfBirth: getValue('date-of-birth'),
          gender: getValue('gender'),
          currentGrade: getValue('current-grade'),
          classStream: getValue('class-stream'),
          admissionDate: getValue('admission-date'),
          previousSchool: getValue('previous-school'),
          lastGradeCompleted: getValue('last-grade'),
          nationality: getValue('nationality'),
          homeLanguage: getValue('home-language'),
          guardianName: getValue('guardian-name'),
          guardianRelationship: getValue('guardian-relationship'),
          guardianPhone: getValue('guardian-phone'),
          guardianEmail: getValue('guardian-email'),
          emergencyContactName: getValue('emergency-name'),
          emergencyContactRelationship: getValue('emergency-relationship'),
          emergencyContactPhone: getValue('emergency-phone'),
          homeAddress: getValue('home-address'),
          emergencyAlert: getValue('medical-alert')
        };
        if(!profileValues.officialName){
          return invalid('Enter the learner’s official / legal name.', 'official-name');
        }
        if(!profileValues.assessmentNo){
          return invalid('Enter the Assessment No.', 'assessment-no');
        }
        const resultsSpelling = data.resultsNumbers && data.resultsNumbers.get(enrollmentMatchKey(profileValues.assessmentNo));
        if(resultsSpelling) profileValues.assessmentNo = resultsSpelling;
        const nameOf = r => String(r['Official Student Name'] || r.Name || '').trim().toLowerCase();
        const typedMatch = enrollmentMatchKey(profileValues.assessmentNo);
        const clashes = [];
        data.rows.forEach(r => {
          if(r === row || enrollmentKey(r['Assessment No']) === enrollmentKey(row['Assessment No'])) return;
          [r, ...(r._duplicates || [])].forEach(x => {
            if(enrollmentMatchKey(x['Assessment No']) === typedMatch) clashes.push(x);
          });
        });
        (row._duplicates || []).forEach(x => {
          if(enrollmentKey(x['Assessment No']) === enrollmentKey(profileValues.assessmentNo)) clashes.push(x);
        });
        if(clashes.length){
          const otherName = clashes.find(c => nameOf(c) !== profileValues.officialName.toLowerCase());
          if(otherName){
            return invalid(`Another learner (${otherName['Official Student Name'] || otherName.Name || 'unnamed'}) already uses this Assessment No.`, 'assessment-no');
          }
          const stored = clashes.filter(c => !c._pendingBackfill);
          if(stored.length){
            if(stored.some(c => (c.enrollmentStatus || 'active') === 'active')){
              return invalid('An Active learner with the same name already has this Assessment No. Edit or keep that record instead; use “Remove duplicates” to clear this one.', 'assessment-no');
            }
            const wrap = form.querySelector('#enrollment-profile-merge-wrap');
            const box = form.querySelector('#enrollment-profile-merge');
            if(!box || !box.checked){
              if(wrap){
                wrap.style.display = '';
                const label = wrap.querySelector('[data-ep-merge-text]');
                if(label) label.textContent = `A record with the same name (${stored.map(c => c['Assessment No']).join(', ')}) already uses this Assessment No. Replace it with this learner.`;
              }
              return invalid('A record with the same name already uses this Assessment No. Tick the box to replace it with this one.', 'assessment-no');
            }
            profileValues.mergeClashes = stored;
          }
        }

        if(!profileValues.currentGrade){
          return invalid('Enter and verify the current enrollment grade.', 'current-grade');
        }
        if(profileValues.guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileValues.guardianEmail)){
          return invalid('Enter a valid parent / guardian email address.', 'guardian-email');
        }
        for(const field of ['guardianPhone','emergencyContactPhone']){
          const phone = profileValues[field].replace(/[\s\-()]/g, '');
          if(phone && !/^\+?\d{9,13}$/.test(phone)){
            return invalid('Enter phone numbers using 9–13 digits, optionally prefixed by +.', field === 'guardianPhone' ? 'guardian-phone' : 'emergency-phone');
          }
          profileValues[field] = phone;
        }
        if(profileValues.dateOfBirth && profileValues.dateOfBirth > new Date().toISOString().slice(0, 10)){
          return invalid('Date of birth cannot be in the future.', 'date-of-birth');
        }
        if(profileValues.dateOfBirth){
          const dob = new Date(`${profileValues.dateOfBirth}T00:00:00`);
          const today = new Date();
          let age = today.getFullYear() - dob.getFullYear();
          if(today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())) age--;
          if(!Number.isFinite(dob.getTime()) || age > 25){
            return invalid('Check the date of birth; the Home Contacts record supports learners aged 25 or younger.', 'date-of-birth');
          }
        }
        if(profileValues.homeAddress.length > 300){
          return invalid('Residential address must be 300 characters or fewer.', 'home-address');
        }
        return profileValues;
      }
    });
    if(!values) return;
    const now = Date.now();
    const currentUser = user() || {};
    const actor = currentUser.name || currentUser.displayName || currentUser.email || 'Admin';
    const storedProfile = {
      officialName: values.officialName,
      preferredName: values.preferredName,
      uli: values.uli,
      dateOfBirth: values.dateOfBirth,
      guardianRelationship: values.guardianRelationship,
      gender: values.gender,
      currentGrade: values.currentGrade,
      classStream: values.classStream || values.currentGrade,
      admissionDate: values.admissionDate,
      previousSchool: values.previousSchool,
      lastGradeCompleted: values.lastGradeCompleted,
      nationality: values.nationality,
      homeLanguage: values.homeLanguage,
      guardianName: values.guardianName,
      guardianPhone: values.guardianPhone,
      guardianEmail: values.guardianEmail,
      emergencyContactName: values.emergencyContactName,
      emergencyContactRelationship: values.emergencyContactRelationship,
      emergencyContactPhone: values.emergencyContactPhone,
      homeAddress: values.homeAddress,
      homeContacts: existing.homeContacts || {},
      updatedAt: now,
      updatedBy: actor,
      updatedByUid: currentUser.uid || '',
      createdAt: existing.createdAt || now
    };
    const storedMedical = {
      emergencyAlert: values.emergencyAlert,
      updatedAt: now,
      updatedBy: actor,
      updatedByUid: currentUser.uid || ''
    };
    const gradeKey = enrollmentGrade(values.currentGrade);
    const gradeChanged = !!existing.currentGrade && existing.currentGrade !== values.currentGrade;
    const oldNo = String(row['Assessment No'] || '').trim();
    const newNo = values.assessmentNo;
    const renamed = enrollmentKey(newNo) !== enrollmentKey(oldNo);
    const oldProfileKey = enrollmentProfileKey(oldNo);
    const newProfileKey = enrollmentProfileKey(newNo);
    const fieldUpdates = {
      'Official Student Name': values.officialName,
      Grade: values.currentGrade,
      Class: values.classStream || values.currentGrade,
      enrollmentGrade: gradeKey || null,
      enrollmentProfileConfirmed: true,
      ULI: values.uli || null
    };
    const updates = {
      [`enrollmentProfiles/${newProfileKey}`]: storedProfile,
      [`enrollmentMedical/${newProfileKey}`]: storedMedical
    };
    if(!renamed){
      Object.entries(fieldUpdates).forEach(([k, v]) => { updates[`${profilePath}/${k}`] = v; });
    }else{
      try{
        const mergedPaths = new Set();
        (values.mergeClashes || []).forEach(c => {
          const mergedPath = c._storage === 'legacy'
            ? `${resultsPath}/${c._storageKey}`
            : `${resultsPath}/${ENROLLMENT_NODE}/${c._storageKey}`;
          mergedPaths.add(mergedPath);
          updates[mergedPath] = null;
        });
        const mergedProfileKeys = new Set((values.mergeClashes || []).map(c => enrollmentProfileKey(c['Assessment No'])));
        let targetPath = profilePath;
        if(row._storage !== 'legacy'){
          const newStorageKey = storageKey === enrollmentKey(oldNo) ? enrollmentKey(newNo) : newProfileKey;
          targetPath = `${resultsPath}/${ENROLLMENT_NODE}/${newStorageKey}`;
          const [clash, current] = await Promise.all([get(ref(db, targetPath)), get(ref(db, profilePath))]);
          if(clash.exists() && targetPath !== profilePath && !mergedPaths.has(targetPath)) throw new Error('An enrollment record already uses this Assessment No.');
          const currentRecord = current.exists() ? current.val() || {} : {};
          if(targetPath !== profilePath) updates[profilePath] = null;
          updates[targetPath] = { ...currentRecord, ...fieldUpdates, 'Assessment No': newNo };
        }else{
          Object.entries(fieldUpdates).forEach(([k, v]) => { updates[`${profilePath}/${k}`] = v; });
          updates[`${profilePath}/Assessment No`] = newNo;
        }
        if(newProfileKey !== oldProfileKey){
          const profileClash = await get(ref(db, `enrollmentProfiles/${newProfileKey}`));
          if(profileClash.exists() && !mergedProfileKeys.has(newProfileKey)) throw new Error('A profile already exists for this Assessment No.');
          updates[`enrollmentProfiles/${oldProfileKey}`] = null;
          updates[`enrollmentMedical/${oldProfileKey}`] = null;
        }
        const oldContactKey = enrollmentContactKey(oldNo);
        const newContactKey = enrollmentContactKey(newNo);
        if(newContactKey !== oldContactKey && contactSnapshot.exists()){
          updates[`studentContacts/${newContactKey}`] = contactSnapshot.val();
          updates[`studentContacts/${oldContactKey}`] = null;
        }
        const oldPrivateKey = enrollmentKey(oldNo);
        const newPrivateKey = enrollmentKey(newNo);
        if(newPrivateKey !== oldPrivateKey){
          // Rules only allow writes per event (enrollmentPrivate/<no>/events/<id>), not on the whole node,
          // and each event's assessmentNo must equal its parent key — so move event by event.
          const eventsSnapshot = await get(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${oldPrivateKey}/events`));
          Object.entries(eventsSnapshot.val() || {}).forEach(([eventId, event]) => {
            updates[`${ENROLLMENT_PRIVATE_PATH}/${newPrivateKey}/events/${eventId}`] = { ...event, assessmentNo: newPrivateKey };
            updates[`${ENROLLMENT_PRIVATE_PATH}/${oldPrivateKey}/events/${eventId}`] = null;
          });
        }
        Object.entries(root || {}).forEach(([id, record]) => {
          if(id === ENROLLMENT_NODE || !record || typeof record !== 'object' || enrollmentOnlyRecord(record)) return;
          if(enrollmentMatchKey(enrollmentAssessmentNo(record)) === enrollmentMatchKey(oldNo)){
            updates[`${resultsPath}/${id}/Assessment No`] = newNo;
          }
        });
      }catch(error){
        notify('Could not change Assessment No: ' + error.message, 'error');
        return;
      }
    }
    await update(ref(db), updates);
    // Keep the learner's exam records showing the same name and ULI. Best-effort and separate from the save above,
    // so a rules problem on exam records can never block the profile itself. Grade is NOT copied: it is per exam.
    let examSynced = 0, examSyncFailed = false;
    try{
      const identity = {};
      Object.entries(root || {}).forEach(([id, record]) => {
        if(id === ENROLLMENT_NODE || !record || typeof record !== 'object' || enrollmentOnlyRecord(record)) return;
        if(enrollmentMatchKey(enrollmentAssessmentNo(record)) !== enrollmentMatchKey(oldNo)) return;
        let touched = false;
        const nameField = record['Official Student Name'] !== undefined ? 'Official Student Name' : record.Name !== undefined ? 'Name' : '';
        if(nameField && values.officialName && record[nameField] !== values.officialName){ identity[`${resultsPath}/${id}/${nameField}`] = values.officialName; touched = true; }
        if(values.uli && record.ULI !== values.uli){ identity[`${resultsPath}/${id}/ULI`] = values.uli; touched = true; }
        if(touched) examSynced++;
      });
      if(examSynced) await update(ref(db), identity);
    }catch(error){
      examSynced = 0; examSyncFailed = true;
      console.warn('Could not copy name/ULI to exam records', error);
    }
    if(examSynced) notify(`Name/ULI also updated on ${examSynced} exam record${examSynced === 1 ? '' : 's'}.`, 'success');
    if(examSyncFailed) notify('Profile saved, but the name/ULI could not be copied to the learner’s exam records.', 'warning');
    notify(
      renamed
        ? 'Enrollment profile saved. Assessment No changed and the learner’s records were moved to the new number.' +
          ((values.mergeClashes || []).length ? ' The duplicate record was replaced.' : '')
        : gradeChanged
        ? 'Enrollment profile saved. Teacher class access follows Results Portal → Settings → Grade Assignments, and refreshes when an Advanced Admin opens Student Contacts. Medical alert remains administrator-only.'
        : 'Enrollment profile saved. Medical alert remains administrator-only.',
      'success'
    );
    await load();
  }

  async function editPhoto(row){
    if(!isAdmin()){
      notify('Only an Advanced Admin can update a student photo path.', 'error');
      return;
    }
    const photoPath = await enrollmentDialog(MicroModal, {
      title: 'Set student photo',
      html: `<label for="enrollment-photo-path" style="display:block;text-align:left">Hosted photo URL or path</label>
        <input id="enrollment-photo-path" maxlength="500" value="${enrollmentEscape(row.photoPath || '')}" placeholder="./Report-Cards/student_images/Grade 3/name.jpg">
        <p style="font-size:12px;color:#666;text-align:left">Use an HTTPS URL or a file already hosted in the school’s image folders. Leave blank to use the standard name/grade photo lookup.</p>`,
      confirmText: 'Save photo path',
      onConfirm: (form, errorBox) => {
        const value = String(form.querySelector('#enrollment-photo-path')?.value || '').trim();
        const path = enrollmentPhotoPath(value);
        if(value && !path){
          errorBox.textContent = 'Enter an HTTPS URL or hosted relative path. Protocol-relative URLs and parent-folder paths are not allowed.';
          errorBox.hidden = false;
          return false;
        }
        return path;
      }
    });
    if(photoPath === null) return;
    const profilePath = row._storage === 'legacy'
      ? `${resultsPath}/${row._storageKey}`
      : `${resultsPath}/${ENROLLMENT_NODE}/${row._storageKey || row.key}`;
    await update(ref(db), { [`${profilePath}/photoPath`]: photoPath || null });
    notify('Student photo path saved.', 'success');
    await load();
  }

  async function deleteStudent(row){
    if(!isAdmin()){
      notify('Only an Advanced Admin can permanently delete a student.', 'error');
      return;
    }
    if(typeof update !== 'function') throw new Error('Enrollment writes are not configured. Refresh the Admin Portal and try again.');
    const status = rowStatus(row);
    if(status === 'active'){
      notify('Record the student’s departure first. Active students cannot be deleted.', 'warning');
      return;
    }
    const assessmentNo = String(row['Assessment No'] || '').trim();
    const storageKey = String(row._storageKey || row.key || '').trim();
    if(!assessmentNo || !storageKey) throw new Error('This record has no valid Assessment No or key.');
    const personName = row['Official Student Name'] || row.Name || 'this student';
    const resultCount = Object.entries(root || {}).filter(([id, record]) =>
      id !== ENROLLMENT_NODE && record && typeof record === 'object' && !enrollmentOnlyRecord(record) &&
      enrollmentKey(enrollmentAssessmentNo(record)) === enrollmentKey(assessmentNo)).length;
    let reason = '';
    const confirmed = await enrollmentDialog(MicroModal, {
      title: 'Delete student permanently?',
      html: `
        <div style="padding:12px 14px;margin-bottom:14px;border-radius:10px;background:rgba(231,76,60,.12);color:var(--red,#b42318);font-size:.86rem;line-height:1.5">
          <strong>This cannot be undone.</strong> The enrollment record, family/contact details and medical alerts for
          <strong>${enrollmentEscape(personName)}</strong> (${enrollmentEscape(assessmentNo)}) will be erased.
          ${resultCount ? `<br>${resultCount} exam result record${resultCount === 1 ? '' : 's'} with this Assessment No will <strong>not</strong> be deleted.` : ''}
          <br>A deletion entry (who, when, why) is kept in restricted history.
        </div>
        <label for="enrollment-delete-reason">Reason for deletion<textarea id="enrollment-delete-reason" maxlength="500" placeholder="e.g. Duplicate record created by mistake"></textarea></label>
        <label for="enrollment-delete-confirm">Type <strong>${enrollmentEscape(assessmentNo)}</strong> to confirm<input id="enrollment-delete-confirm" type="text" autocomplete="off" spellcheck="false"></label>`,
      confirmText: 'Delete permanently',
      width: 520,
      onConfirm: (form, errorBox) => {
        reason = String(form.querySelector('#enrollment-delete-reason')?.value || '').trim();
        const typed = String(form.querySelector('#enrollment-delete-confirm')?.value || '').trim();
        const problem = !reason ? 'Enter the reason for deleting this record.'
          : typed.toLowerCase() !== assessmentNo.toLowerCase() ? 'The Assessment No you typed does not match.' : '';
        if(problem){ errorBox.textContent = problem; errorBox.hidden = false; return false; }
        return true;
      }
    });
    if(!confirmed) return;
    const profilePath = row._storage === 'legacy'
      ? `${resultsPath}/${storageKey}`
      : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
    const privateKey = enrollmentKey(assessmentNo);
    const now = Date.now();
    const currentUser = user() || {};
    try{
      const snapshot = await get(ref(db, profilePath));
      const current = snapshot.val();
      if(!current || typeof current !== 'object') throw new Error('The enrollment record no longer exists. Refresh and retry.');
      if((current.enrollmentStatus || 'active') === 'active') throw new Error('This record is now active. Record a departure before deleting it.');
      const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
      await update(ref(db), {
        [profilePath]: null,
        [`enrollmentProfiles/${enrollmentProfileKey(assessmentNo)}`]: null,
        [`enrollmentMedical/${enrollmentProfileKey(assessmentNo)}`]: null,
        [`studentContacts/${enrollmentContactKey(assessmentNo)}`]: null,
        [`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`]: {
          action: 'deleted',
          category: 'permanent_deletion',
          details: reason,
          recordedAt: now,
          recordedBy: currentUser.name || currentUser.displayName || currentUser.email || 'Staff',
          recordedByUid: currentUser.uid || '',
          grade: row.Grade || row.Class || '',
          assessmentNo: privateKey,
          studentName: personName
        }
      });
      notify('Student deleted permanently.', 'success');
      await load();
    }catch(error){
      notify('Could not delete student: ' + error.message, 'error');
    }
  }

  async function handleAction(row, action){
    if(!row || !canManage(row.Grade || row.Class)){
      notify('You can only manage enrollment for a class you teach.', 'error');
      return;
    }
    if(row._pendingBackfill){
      notify('An administrator must first import this learner to the enrollment registry for review.', 'warning');
      return;
    }
    if(action === 'profile'){
      await editProfile(row);
      return;
    }
    if(action === 'photo'){
      await editPhoto(row);
      return;
    }
    if(action === 'activate' && row.enrollmentProfileConfirmed !== true){
      notify('An administrator must complete and confirm the enrollment profile, including current grade, before this learner can be confirmed active.', 'warning');
      return;
    }
    if(action === 'history'){
      await showHistory(row);
      return;
    }
    if(action === 'delete'){
      await deleteStudent(row);
      return;
    }
    if(action === 'request'){
      await requestFromParents([row], nameOf(row));
      return;
    }
    if(action === 'cancelrequest'){
      await cancelParentRequest(row);
      return;
    }
    let category = '';
    let details = '';
    if(action === 'leave' || action === 'reinstate'){
      if(action === 'reinstate' && !isAdmin()){
        notify('Only an Advanced Admin can reinstate a learner.', 'error');
        return;
      }
      const reinstating = action === 'reinstate';
      const confirmed = await enrollmentDialog(MicroModal, {
        title: reinstating ? 'Reinstate student?' : 'Record student departure',
        html: reinstating
          ? '<label for="enrollment-reason">Correction / reinstatement reason<textarea id="enrollment-reason" maxlength="500" placeholder="Required explanation"></textarea></label>'
          : '<label for="enrollment-category">Departure category<select id="enrollment-category"><option value="">Select a category</option><option value="transfer">Transfer</option><option value="death">Death</option><option value="withdrawal">Withdrawal</option><option value="other">Other</option></select></label><label for="enrollment-reason">Reason / details<textarea id="enrollment-reason" maxlength="500" placeholder="Required explanation"></textarea></label>',
        confirmText: reinstating ? 'Reinstate' : 'Record departure',
        onConfirm: (form, errorBox) => {
          details = String(form.querySelector('#enrollment-reason')?.value || '').trim();
          category = reinstating ? 'reinstatement' : String(form.querySelector('#enrollment-category')?.value || '');
          if(!reinstating && !category){
            errorBox.textContent = 'Choose a departure category.';
            errorBox.hidden = false;
            return false;
          }
          if(!details){
            errorBox.textContent = 'Enter the reason or details.';
            errorBox.hidden = false;
            return false;
          }
          return true;
        }
      });
      if(!confirmed) return;
    }else if(action === 'activate'){
      const confirmed = await enrollmentDialog(MicroModal, {
        title: 'Confirm active enrollment?',
        html: `<p>Confirm that ${enrollmentEscape(row['Official Student Name'] || row.Name || 'this student')} is currently enrolled.</p>`,
        confirmText: 'Confirm active',
        onConfirm: () => true
      });
      if(!confirmed) return;
      category = 'enrollment_review';
      details = 'Enrollment confirmed active by authorized staff.';
    }else return;

    const expectedStatus = action === 'activate' ? 'needs_review' : action === 'leave' ? 'active' : 'inactive';
    const nextStatus = action === 'activate' || action === 'reinstate' ? 'active' : 'inactive';
    const profilePath = row._storage === 'legacy'
      ? `${resultsPath}/${row._storageKey}`
      : `${resultsPath}/${ENROLLMENT_NODE}/${row._storageKey || row.key}`;
    const privateKey = enrollmentKey(row['Assessment No']);
    const now = Date.now();
    const actor = user()?.name || user()?.displayName || user()?.email || 'Staff';
    const actorUid = user()?.uid || '';
    const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
    try{
      const snapshot = await get(ref(db, profilePath));
      const current = snapshot.val();
      if(!current || typeof current !== 'object') throw new Error('The enrollment record no longer exists. Refresh and retry.');
      const currentStatus = current.enrollmentStatus || 'active';
      if(currentStatus !== expectedStatus) throw new Error(`This record is now ${currentStatus}. Refresh before changing it.`);
      if(!canManage(current.Grade || current.Class || row.Grade || row.Class)){
        throw new Error('Your class-teacher assignment does not include this student’s grade.');
      }
      const updates = {
        [`${profilePath}/enrollmentStatus`]: nextStatus,
        [`${profilePath}/statusUpdatedAt`]: now,
        [`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`]: {
          action: nextStatus === 'inactive' ? 'departure' : action === 'activate' ? 'review_confirmed' : 'reinstated',
          category,
          details,
          recordedAt: now,
          recordedBy: actor,
          recordedByUid: actorUid,
          grade: row.Grade || row.Class || '',
          assessmentNo: privateKey
        }
      };
      if(nextStatus === 'inactive') updates[`${profilePath}/exitAt`] = now;
      else if(action === 'activate'){
        updates[`${profilePath}/reviewedAt`] = now;
        updates[`${profilePath}/reviewRequired`] = false;
      }else updates[`${profilePath}/exitAt`] = null;
      await update(ref(db), updates);
      notify(nextStatus === 'inactive' ? 'Departure recorded. The reason is in restricted enrollment history.' : 'Enrollment status updated.', 'success');
      await load();
    }catch(error){
      notify('Could not update enrollment: ' + error.message, 'error');
    }
  }

  async function showHistory(row){
    const key = enrollmentKey(row['Assessment No']);
    try{
      const snapshot = await get(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${key}/events`));
      const events = Object.values(snapshot.val() || {}).sort((a, b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0));
      if(!events.length){
        await enrollmentDialog(MicroModal, {
          title: 'Enrollment history',
          html: '<p>No history entries were found for this student.</p>',
          confirmText: 'Close',
          cancelText: false,
          onConfirm: () => true
        });
        return;
      }
      const html = events.map(event => `
        <div style="text-align:left;border-bottom:1px solid #ddd;padding:10px 0">
          <strong>${enrollmentEscape(String(event.action || 'Enrollment update').replace(/_/g, ' '))}</strong>
          <div>${enrollmentEscape(event.category || '')} · ${enrollmentEscape(formatDate(event.recordedAt))}</div>
          <div>${enrollmentEscape(event.details || '')}</div>
          <small>${enrollmentEscape(event.recordedBy || 'Unknown staff member')}</small>
        </div>`).join('');
      await enrollmentDialog(MicroModal, {
        title: 'Restricted enrollment history',
        html,
        confirmText: 'Close',
        cancelText: false,
        width: 620,
        onConfirm: () => true
      });
    }catch(error){
      notify('Could not load restricted enrollment history: ' + error.message, 'error');
    }
  }

  container.querySelector('[data-enrollment-refresh]').addEventListener('click', load);
  addButton.addEventListener('click', () => {
    addStudent().catch(error => notify('Could not add student: ' + error.message, 'error'));
  });
  bulkButton.addEventListener('click', () => {
    if(!isAdmin()) return;
    bulkFile.click();
  });
  bulkFile.addEventListener('change', event => {
    const file = event.target.files && event.target.files[0];
    bulkFile.value = '';
    if(file) importStudents(file).catch(error => notify('Could not import students: ' + error.message, 'error'));
  });
  templateButton.addEventListener('click', downloadTemplate);
  syncButton.addEventListener('click', () => {
    syncAllData().catch(error => notify('Could not sync student data: ' + error.message, 'error'));
  });
  cleanButton.addEventListener('click', () => {
    cleanResultsNumbers().catch(error => notify('Could not clean Results numbers: ' + error.message, 'error'));
  });
  reconcileButton.addEventListener('click', () => {
    openReconcile().catch(error => notify('Could not open the reconcile report: ' + error.message, 'error'));
  });
  undoPromoButton.addEventListener('click', () => {
    undoPromotion().catch(error => notify('Could not undo the promotion: ' + error.message, 'error'));
  });
  reinstateAllButton.addEventListener('click', () => {
    bulkReinstate().catch(error => notify('Could not reinstate learners: ' + error.message, 'error'));
  });
  confirmAllButton.addEventListener('click', () => {
    bulkStatus('activate').catch(error => notify('Could not confirm learners: ' + error.message, 'error'));
  });
  leaveAllButton.addEventListener('click', () => {
    bulkStatus('leave').catch(error => notify('Could not record departures: ' + error.message, 'error'));
  });
  promoteButton.addEventListener('click', () => {
    promoteGrades().catch(error => notify('Could not run the promotion: ' + error.message, 'error'));
  });
  alignButton.addEventListener('click', () => {
    alignAssessmentNos().catch(error => notify('Could not align Assessment Nos: ' + error.message, 'error'));
  });
  dedupeButton.addEventListener('click', () => {
    removeDuplicates().catch(error => notify('Could not remove duplicates: ' + error.message, 'error'));
  });
  backfillButton.addEventListener('click', () => {
    backfill().catch(error => notify('Enrollment backfill failed: ' + error.message, 'error'));
  });
  searchInput.addEventListener('input', () => { resetPage(); renderRows(); });
  exportButton.addEventListener('click', exportList);
  pdfButton.addEventListener('click', exportPdf);
  inboxButton.addEventListener('click', () => openInbox().catch(error => notify('Could not open parent responses: ' + error.message, 'error')));
  requestButton.addEventListener('click', () => {
    const scope = filteredRows.length === data.rows.length ? 'all learners' : 'current filter';
    requestFromParents(filteredRows, scope).catch(error => notify('Could not send the request: ' + error.message, 'error'));
  });
  statusFilter.addEventListener('change', renderRows);
  await load();
}