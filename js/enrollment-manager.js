const ENROLLMENT_NODE = '__enrollment_registry_v1__';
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

function enrollmentAssessmentNo(record){
  return String(record && (
    record['Assessment No'] || record.AssessmentNo || record.assessmentNo || record.assessmentNumber || ''
  )).trim();
}

function enrollmentGrade(grade){
  const match = String(grade || '').match(/\bGrade\s*\d+\b/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

/* ── Grade from the latest exam record, promoted each new year ───────────────
   Exam identities look like "Grade 4-2026-B2-End-Term 2". "Latest" uses the
   same ordering as the Results Portal (year -> cycle letter -> cycle number ->
   term). The grade on that latest record is the baseline; every calendar year
   that has passed since that exam's year moves the learner up one grade, capped
   at ENROLLMENT_MAX_GRADE. */
const ENROLLMENT_MAX_GRADE = 9;

function examSortKey(compound){
  const c = String(compound || '');
  const year = (c.match(/(\d{4})/) || ['', '0'])[1];
  const cyc = c.match(/-([A-Za-z])(\d+)-/);
  const letter = cyc ? cyc[1].toUpperCase() : 'A';
  const num = cyc ? parseInt(cyc[2], 10) : 0;
  const term = (c.match(/Term\s*(\d+)/i) || ['', '0'])[1];
  return `${year}_${letter}_${String(num).padStart(2, '0')}_${String(term).padStart(2, '0')}`;
}

function examGradeInfo(record){
  const label = String(record.Grade || record.Term || '').trim();
  const gradeMatch = label.match(/Grade\s*(\d+)/i) || String(record.Class || '').match(/Grade\s*(\d+)/i);
  if(!gradeMatch) return null;
  const yearMatch = label.match(/(\d{4})/);
  return {
    label,
    sortKey: examSortKey(label),
    gradeNum: parseInt(gradeMatch[1], 10),
    year: yearMatch ? parseInt(yearMatch[1], 10) : 0
  };
}

function applyLatestExamGrade(row, exam, now = new Date()){
  if(!exam) return row;
  const years = exam.year ? Math.max(0, now.getFullYear() - exam.year) : 0;
  const target = exam.gradeNum + years;
  const gradeNum = Math.min(target, ENROLLMENT_MAX_GRADE);
  const grade = `Grade ${gradeNum}`;
  const stored = String(row.Class || '').trim();
  const stream = stored.match(/^Grade\s*\d+\s+(.+)$/i);
  row._storedGrade = row.Grade || row.Class || '';
  row.Grade = grade;
  row.Class = stream ? `${grade} ${stream[1]}` : grade;
  row._gradeSource = 'exam';
  row._gradeExam = exam.label;
  row._gradeBase = `Grade ${exam.gradeNum}`;
  row._gradePromoted = Math.min(years, Math.max(0, ENROLLMENT_MAX_GRADE - exam.gradeNum));
  row._gradeCapped = target > ENROLLMENT_MAX_GRADE;
  return row;
}

function enrollmentKey(value){
  return encodeURIComponent(String(value || '').trim()).replace(/[.!'()*]/g, char =>
    '%' + char.charCodeAt(0).toString(16).toUpperCase()
  );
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
    .em-table th:nth-child(1){width:30%}.em-table th:nth-child(2){width:14%}.em-table th:nth-child(3){width:15%}.em-table th:nth-child(4){width:14%}.em-table th:nth-child(5){width:13%}.em-table th:nth-child(6){width:230px}
    .em-table th{position:sticky;top:0;z-index:1;padding:11px 14px;background:var(--surface2);border-bottom:1px solid var(--border);color:var(--text2);font-size:.7rem;font-weight:700;letter-spacing:.07em;text-align:left;text-transform:uppercase;white-space:nowrap}
    .em-table th:first-child{border-top-left-radius:var(--em-r)}.em-table th:last-child{border-top-right-radius:var(--em-r);text-align:right}
    .em-table td{padding:12px 14px;border-bottom:1px solid var(--border);vertical-align:middle;font-size:.86rem;color:var(--text)}
    .em-table tbody tr:last-child td{border-bottom:0}
    .em-table tbody tr:hover td{background:var(--surface2)}
    .em-table td.em-td-actions{text-align:right;white-space:nowrap}
    .em-person{display:flex;align-items:center;gap:12px;min-width:0}
    .em-avatar{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;overflow:hidden;background:var(--surface3,#e8eef5);color:var(--text2);font-size:.78rem;font-weight:800;box-shadow:0 0 0 2px var(--surface),0 0 0 4px var(--em-ring,var(--border))}
    .em-avatar img{width:100%;height:100%;object-fit:cover}
    .em-person-text{min-width:0}
    .em-name{font-weight:700;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .em-meta{margin-top:2px;font-size:.74rem;color:var(--text2);font-variant-numeric:tabular-nums}
    .em-mono{font-variant-numeric:tabular-nums;font-weight:600}
    .em-grade{display:inline-block;padding:3px 10px;border-radius:8px;background:var(--surface3,#eef2f7);color:var(--text);font-size:.78rem;font-weight:700}
    .em-grade--warn{background:rgba(230,126,34,.14);color:var(--em-warn)}
    .em-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:.74rem;font-weight:700;background:color-mix(in srgb,var(--em-pill) 15%,transparent);color:var(--em-pill)}
    .em-pill::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--em-pill)}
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
    .ep-avatar{flex:none;display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,var(--blue,#2980b9),var(--blue-dk,#1a5276));color:#fff;font-size:1.05rem;font-weight:800;letter-spacing:.02em;box-shadow:0 6px 16px rgba(41,128,185,.35)}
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

function enrollmentOnlyRecord(record){
  return !!record && !!(
    record.recordType === 'enrollment' ||
    (record.enrolledFromAdmissionKey && !String(record.Term || '').trim())
  );
}

function enrollmentRows(root){
  const rows = new Map();
  const addStored = (record, storage, storageKey) => {
    const assessmentNo = enrollmentAssessmentNo(record) || String(storageKey || '').trim();
    const key = enrollmentKey(assessmentNo);
    if(!key) return;
    rows.set(key, {
      ...record,
      key,
      'Assessment No': assessmentNo,
      _storage: storage,
      _storageKey: storageKey,
      _pendingBackfill: false
    });
  };

  Object.entries(root || {}).forEach(([id, record]) => {
    if(id !== ENROLLMENT_NODE && enrollmentOnlyRecord(record)) addStored(record, 'legacy', id);
  });
  const registry = root && root[ENROLLMENT_NODE] && typeof root[ENROLLMENT_NODE] === 'object'
    ? root[ENROLLMENT_NODE]
    : {};
  Object.entries(registry).forEach(([key, record]) => {
    if(record && typeof record === 'object') addStored(record, 'registry', key);
  });

  const scoreProfiles = new Map();
  const latestExam = new Map();
  let missingAssessmentNo = 0;
  Object.entries(root || {}).forEach(([id, record]) => {
    if(id === ENROLLMENT_NODE || !record || typeof record !== 'object' || enrollmentOnlyRecord(record)) return;
    const assessmentNo = enrollmentAssessmentNo(record);
    if(!assessmentNo){
      missingAssessmentNo++;
      return;
    }
    const key = enrollmentKey(assessmentNo);
    let profile = scoreProfiles.get(key);
    if(!profile){
      profile = {
        key,
        'Assessment No': assessmentNo,
        _pendingBackfill: true,
        recordType: 'enrollment',
        enrollmentStatus: 'needs_review'
      };
      scoreProfiles.set(key, profile);
    }
    const exam = examGradeInfo(record);
    if(exam){
      const seen = latestExam.get(key);
      if(!seen || exam.sortKey > seen.sortKey) latestExam.set(key, exam);
    }
    if(!profile['Official Student Name']) profile['Official Student Name'] = record['Official Student Name'] || record.Name || '';
    if(!profile.ULI && record.ULI) profile.ULI = record.ULI;
  });

  scoreProfiles.forEach((profile, key) => {
    if(!rows.has(key)){
      rows.set(key, profile);
    }
  });
  const now = new Date();
  rows.forEach((row, key) => applyLatestExamGrade(row, latestExam.get(key), now));
  return { rows: Array.from(rows.values()), missingAssessmentNo };
}

export async function renderEnrollmentManager(container, options){
  const {
    db, ref, get, remove, update, push, runTransaction, resultsPath,
    isAdmin: adminOption, canManageGrade, user, toast, MicroModal, XLSX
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
          <button type="button" class="em-btn" data-enrollment-template style="display:none">⬇ Template</button>
          <button type="button" class="em-btn" data-enrollment-bulk style="display:none">⇪ Bulk add</button>
          <button type="button" class="em-btn" data-enrollment-backfill>Import learners for review</button>
          <button type="button" class="em-btn" data-em-bulkactive style="display:none" title="Confirm every Needs review learner as Active; family details stay pending parent entry">✔ Bulk confirm active</button>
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
            <th data-em-th="grade"><button type="button" class="em-th" data-em-sort="grade">Grade</button></th>
            <th data-em-th="status"><button type="button" class="em-th" data-em-sort="status">Status</button></th>
            <th data-em-th="departure"><button type="button" class="em-th" data-em-sort="departure">Departure</button></th>
            <th>Actions</th>
          </tr></thead>
          <tbody data-enrollment-body><tr><td colspan="6" class="em-empty"><span class="em-skel"></span></td></tr></tbody>
        </table>
        <div class="em-pager" data-em-pager></div>
      </div>
    </div>`;

  const body = container.querySelector('[data-enrollment-body]');
  const backfillButton = container.querySelector('[data-enrollment-backfill]');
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
  const pager = container.querySelector('[data-em-pager]');
  const view = { sortKey: 'name', sortDir: 'asc', page: 1, pageSize: 25 };
  let filteredRows = [];
  const statusOrder = { needs_review: 0, active: 1, inactive: 2 };
  const gradeOf = row => String(row.Grade || row.Class || '');
  const nameOf = row => String(row['Official Student Name'] || row.Name || '');
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const sortValue = {
    name: row => nameOf(row),
    assessment: row => String(row['Assessment No'] || ''),
    grade: row => gradeOf(row),
    status: row => statusOrder[rowStatus(row)] ?? 9,
    departure: row => Number(row.exitAt) || (row.exitAt ? Date.parse(row.exitAt) || 0 : 0)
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
  const bulkActiveButton = container.querySelector('[data-em-bulkactive]');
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
  clearButton.addEventListener('click', () => {
    searchInput.value = ''; gradeSelect.value = ''; statusFilter.value = '';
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

  /* Bulk confirm: marks every registry learner that is "Needs review" (in the current filter) as Active.
     Only the status is changed. Family/profile details are NOT touched and stay pending until the
     parent replies (optionally a parent request is sent for each learner at the same time). */
  async function bulkConfirmActive(){
    if(!isAdmin()){ notify('Only an Advanced Admin can bulk confirm learners.', 'error'); return; }
    const targets = filteredRows.filter(row => !row._pendingBackfill && rowStatus(row) === 'needs_review' &&
      (row._storageKey || row.key) && String(row['Assessment No'] || '').trim());
    if(!targets.length){ notify('No "Needs review" learners in the current view. Clear filters or import learners first.', 'warning'); return; }
    const canRequest = trafficOk;
    let sendRequest = false, message = '', dueDate = '';
    const ok = await enrollmentDialog(MicroModal, {
      title: 'Bulk confirm as Active',
      width: 560,
      html: `
        <div style="padding:12px 14px;margin-bottom:14px;border-radius:10px;background:rgba(41,128,185,.1);font-size:.86rem;line-height:1.5">
          <strong>${targets.length} learner${targets.length === 1 ? '' : 's'}</strong> will be marked <strong>Active</strong>.
          Their profile details (guardian, contacts, address, medical, etc.) are left unchanged and remain
          <strong>pending parent entry</strong>. Each change is logged in restricted history.
        </div>
        ${canRequest ? `<label style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-size:.84rem">
          <input type="checkbox" id="enrollment-bulk-req" checked style="width:auto;margin:0"> Also ask these parents to fill in their child’s details</label>
        <label for="enrollment-bulk-msg">Message to parents (optional)<textarea id="enrollment-bulk-msg" maxlength="300" placeholder="e.g. Please complete your child’s details in the Parent Portal."></textarea></label>
        <label for="enrollment-bulk-due">Reply by (optional)<input id="enrollment-bulk-due" type="date" min="${new Date().toISOString().slice(0, 10)}"></label>` : ''}`,
      confirmText: `Confirm ${targets.length} as Active`,
      onConfirm: form => {
        sendRequest = !!form.querySelector('#enrollment-bulk-req')?.checked;
        message = String(form.querySelector('#enrollment-bulk-msg')?.value || '').trim();
        dueDate = String(form.querySelector('#enrollment-bulk-due')?.value || '').trim();
        return true;
      }
    });
    if(!ok) return;
    const currentUser = user() || {};
    const actor = currentUser.name || currentUser.displayName || currentUser.email || 'Admin';
    const now = Date.now();
    let done = 0;
    const failed = [];
    bulkActiveButton.disabled = true;
    const buildUpdates = row => {
      const storageKey = String(row._storageKey || row.key).trim();
      const path = row._storage === 'legacy' ? `${resultsPath}/${storageKey}` : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
      const privateKey = enrollmentKey(row['Assessment No']);
      const eventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events`)).key;
      return {
        [`${path}/enrollmentStatus`]: 'active',
        [`${path}/statusUpdatedAt`]: now,
        [`${path}/reviewedAt`]: now,
        [`${path}/reviewRequired`]: false,
        [`${ENROLLMENT_PRIVATE_PATH}/${privateKey}/events/${eventId}`]: {
          action: 'review_confirmed', category: 'enrollment_review',
          details: 'Bulk-confirmed active by administrator; profile details pending parent entry.',
          recordedAt: now, recordedBy: actor, recordedByUid: currentUser.uid || '',
          grade: gradeOf(row), assessmentNo: String(row['Assessment No'] || '').trim()
        }
      };
    };
    const succeeded = [];
    // Try batches of 25; if Firebase rejects a batch (one bad row fails them all), retry that batch row by row.
    for(let start = 0; start < targets.length; start += 25){
      const chunk = targets.slice(start, start + 25);
      const merged = {};
      chunk.forEach(row => Object.assign(merged, buildUpdates(row)));
      try{
        await update(ref(db), merged);
        done += chunk.length;
        succeeded.push(...chunk);
      }catch(batchError){
        for(const row of chunk){
          try{
            await update(ref(db), buildUpdates(row));
            done++;
            succeeded.push(row);
          }catch(rowError){
            failed.push(`${row['Assessment No']}: ${rowError.message}`);
          }
        }
      }
    }
    if(failed.length){
      console.warn('Bulk confirm — rejected rows:', failed);
      notify(`${done} confirmed Active; ${failed.length} rejected by database rules (e.g. ${failed[0]}). Make sure your account is “admin” under staff/ in the Realtime Database, then retry.`, 'error');
    }
    if(!done){
      bulkActiveButton.disabled = false;
      await load();
      return;
    }
    targets.length = 0;
    targets.push(...succeeded);
    let requested = 0, requestError = '';
    if(sendRequest){
      const requestId = `rq${now}`;
      try{
        for(let start = 0; start < targets.length; start += 200){
          const updates = {};
          targets.slice(start, start + 200).forEach(row => {
            const key = requestKey(row);
            if(!key) return;
            updates[`${PARENT_REQUEST_PATH}/${key}`] = {
              id: requestId, status: 'open', asm: String(row['Assessment No'] || '').trim(),
              childName: nameOf(row), grade: gradeOf(row), message, dueDate,
              requestedAt: now, requestedBy: actor, requestedByUid: currentUser.uid || ''
            };
          });
          await update(ref(db), updates);
          requested += Math.min(200, targets.length - start);
        }
      }catch(error){ requestError = error.message; }
    }
    bulkActiveButton.disabled = false;
    notify(`${done} learner${done === 1 ? '' : 's'} confirmed Active.` +
      (sendRequest ? (requestError ? ` Parent requests failed (${requestError}); send them with “Request from parents”.` : ` Parent requests sent for ${requested}.`) : ' Details remain pending parent entry.'),
      requestError ? 'warning' : 'success');
    await load();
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
      grade: row ? gradeOf(row) : '', assessmentNo: asm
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
        <select class="em-select" data-em-size aria-label="Rows per page">${[10, 25, 50, 100].map(n => `<option value="${n}"${n === view.pageSize ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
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
        'Grade': row.enrollmentProfileConfirmed === true ? safe(gradeOf(row)) : 'Needs confirmation',
        'Status': status === 'needs_review' ? 'Needs review' : status === 'inactive' ? 'Inactive' : 'Active',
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

  function renderRows(){
    const scopedRows = data.rows.filter(row => canManage(row.Grade || row.Class));
    const counts = { active: 0, needs_review: 0, inactive: 0 };
    scopedRows.forEach(row => { const k = rowStatus(row); if(k in counts) counts[k]++; });
    container.querySelector('[data-em-count="all"]').textContent = scopedRows.length;
    Object.keys(counts).forEach(k => {
      container.querySelector(`[data-em-count="${k}"]`).textContent = counts[k];
      container.querySelector(`[data-em-chipn="${k}"]`).textContent = counts[k];
    });
    summary.textContent = isAdmin() && data.missingAssessmentNo
      ? `${data.missingAssessmentNo} scored record(s) without an Assessment No cannot be backfilled.` : '';
    syncFilterUi();
    const pendingReplies = submissions.filter(sub => sub.status === 'pending');
    inboxButton.style.display = isAdmin() && trafficOk ? '' : 'none';
    requestButton.style.display = isAdmin() && trafficOk ? '' : 'none';
    const badge = inboxButton.querySelector('[data-em-inbox-n]');
    badge.textContent = pendingReplies.length; badge.hidden = !pendingReplies.length;
    const reviewCount = scopedRows.filter(row => !row._pendingBackfill && rowStatus(row) === 'needs_review').length;
    bulkActiveButton.style.display = isAdmin() && reviewCount ? '' : 'none';
    bulkActiveButton.textContent = `✔ Bulk confirm active (${reviewCount})`;
    backfillButton.style.display = isAdmin() ? '' : 'none';
    addButton.style.display = isAdmin() ? '' : 'none';
    bulkButton.style.display = isAdmin() ? '' : 'none';
    templateButton.style.display = isAdmin() ? '' : 'none';
    const candidates = data.rows.filter(row => row._pendingBackfill);
    backfillButton.textContent = `Import ${candidates.length} learner${candidates.length === 1 ? '' : 's'} for review`;
    backfillButton.disabled = !candidates.length;

    const queryText = String(searchInput.value || '').trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const grades = [...new Set(scopedRows.map(gradeOf).filter(Boolean))].sort((a, b) => collator.compare(a, b));
    const chosenGrade = grades.includes(gradeSelect.value) ? gradeSelect.value : '';
    gradeSelect.innerHTML = '<option value="">All grades</option>' +
      grades.map(g => `<option value="${enrollmentEscape(g)}"${g === chosenGrade ? ' selected' : ''}>${enrollmentEscape(g)}</option>`).join('');
    gradeSelect.value = chosenGrade;
    clearButton.hidden = !(queryText || selectedStatus || chosenGrade);
    container.querySelectorAll('[data-em-th]').forEach(th => {
      th.setAttribute('aria-sort', th.dataset.emTh === view.sortKey ? (view.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    const filtered = scopedRows.filter(row => {
      const status = rowStatus(row);
      const name = String(row['Official Student Name'] || row.Name || '').toLowerCase();
      const assessmentNo = String(row['Assessment No'] || '').toLowerCase();
      return (!selectedStatus || selectedStatus === status) &&
        (!chosenGrade || gradeOf(row) === chosenGrade) &&
        (!queryText || name.includes(queryText) || assessmentNo.includes(queryText) || String(row.ULI || '').toLowerCase().includes(queryText));
    }).sort(compareRows);
    filteredRows = filtered;
    const pages = Math.max(1, Math.ceil(filtered.length / view.pageSize));
    view.page = Math.min(Math.max(1, view.page), pages);
    const from = (view.page - 1) * view.pageSize;
    const visible = filtered.slice(from, from + view.pageSize);
    exportButton.disabled = !filtered.length;
    renderPager(filtered.length, from, visible.length, pages);

    if(!visible.length){
      shownLabel.textContent = '0 shown';
      body.innerHTML = '<tr><td colspan="6" class="em-empty"><strong>No students found</strong>Try a different search or clear the status filter.</td></tr>';
      return;
    }
    shownLabel.textContent = `${filtered.length} of ${scopedRows.length} shown`;
    const photoCandidates = visible.map(enrollmentPhotoCandidates);
    const act = (index, action, label, extra = '') => `<button type="button" class="${extra}" data-enrollment-action="${action}" data-row="${index}">${label}</button>`;
    body.innerHTML = visible.map((row, index) => {
      const status = rowStatus(row);
      const label = status === 'needs_review' ? 'Needs review' : status === 'inactive' ? 'Inactive' : 'Active';
      const confirmed = row.enrollmentProfileConfirmed === true;
      const fromExam = row._gradeSource === 'exam';
      const gradeLabel = (confirmed || fromExam) ? (row.Grade || row.Class || '—') + (fromExam && row._gradePromoted ? ' ↑' : '') : 'Needs confirmation';
      const gradeTip = fromExam ? `From latest exam: ${row._gradeExam}${row._gradePromoted ? ` · moved up ${row._gradePromoted} year(s) automatically` : ''}${row._gradeCapped ? ` · capped at Grade ${ENROLLMENT_MAX_GRADE}` : ''}` : '';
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
      return `<tr>
        <td><div class="em-person">
          <span class="em-avatar" data-enrollment-photo-wrap style="--em-ring:${ring}">
            <img data-enrollment-photo alt="" loading="lazy" referrerpolicy="no-referrer">
            <span data-enrollment-initials hidden>${enrollmentEscape(enrollmentInitials(personName))}</span>
          </span>
          <div class="em-person-text">
            <div class="em-name">${enrollmentEscape(personName)}</div>
            <div class="em-meta">ULI ${enrollmentEscape(row.ULI || '—')}${parentFlag(row)}</div>
          </div>
        </div></td>
        <td data-label="Assessment No"><span class="em-mono">${enrollmentEscape(row['Assessment No'] || '—')}</span></td>
        <td data-label="Grade"><span class="em-grade${(confirmed || fromExam) ? '' : ' em-grade--warn'}" title="${enrollmentEscape(gradeTip)}">${enrollmentEscape(gradeLabel)}</span></td>
        <td data-label="Status"><span class="em-pill em-pill--${status}">${label}</span></td>
        <td data-label="Departure">${row.exitAt ? enrollmentEscape(formatDate(row.exitAt)) : '<span class="em-muted">—</span>'}</td>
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

  async function load(){
    body.innerHTML = '<tr><td colspan="6" class="em-empty"><span class="em-skel"></span><div style="margin-top:8px">Loading enrollment records…</div></td></tr>';
    try{
      const snapshot = await get(ref(db, resultsPath));
      root = snapshot.exists() ? snapshot.val() || {} : {};
      data = enrollmentRows(root);
      await loadParentTraffic();
      renderRows();
    }catch(error){
      body.innerHTML = `<tr><td colspan="6" class="em-empty em-empty--err"><strong>Could not load enrollment records</strong>${enrollmentEscape(error.message)}</td></tr>`;
    }
  }

  function existingAssessmentNumbers(){
    return new Set(data.rows.map(row => String(row['Assessment No'] || '').trim().toLowerCase()).filter(Boolean));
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
          assessmentNo: value('enrollment-add-assessment'),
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
          String(row['Assessment No'] || '').trim().toLowerCase() === student.assessmentNo.toLowerCase()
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
        assessmentNo: importField(row, ['assessmentno','assessmentnumber','assno']),
        grade: importField(row, ['currentgrade','enrollmentgrade','grade','class']),
        uli: importField(row, ['uli','learneridentifier']),
        dob: importField(row, ['dateofbirth','dob']),
        guardianName: importField(row, ['guardianname','parentguardianname','parentname']),
        guardianPhone: importField(row, ['guardianphone','parentguardianphone','parentphone','phone']),
        photoPath: enrollmentPhotoPath(importField(row, ['photopath','photourl','photourlpath','photo','image']))
      };
      let problem = '';
      const normalizedAssessmentNo = student.assessmentNo.toLowerCase();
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
    const oldAssessmentNo = String(row['Assessment No'] || '').trim();
    const oldProfileKey = enrollmentProfileKey(oldAssessmentNo);
    const oldContactKey = enrollmentContactKey(oldAssessmentNo);
    const oldPrivateKey = enrollmentKey(oldAssessmentNo);
    const [profileSnapshot, medicalSnapshot, contactSnapshot] = await Promise.all([
      get(ref(db, `enrollmentProfiles/${oldProfileKey}`)),
      get(ref(db, `enrollmentMedical/${oldProfileKey}`)),
      get(ref(db, `studentContacts/${oldContactKey}`))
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
    const currentGrade = row._gradeSource === 'exam' ? row.Grade :
      (existing.currentGrade ||
      (row.enrollmentProfileConfirmed === true ? row.Grade || row.Class || '' : ''));
    const currentStatus = rowStatus(row);
    const statusText = currentStatus === 'needs_review' ? 'Needs review' : currentStatus === 'inactive' ? 'Inactive' : 'Active';
    const html = `
      <div class="ep">
        <div class="ep-hero">
          <div class="ep-avatar" aria-hidden="true">${enrollmentEscape(enrollmentInitials(publicName))}</div>
          <div class="ep-hero-text">
            <div class="ep-hero-name">${enrollmentEscape(publicName || 'Unnamed student')}</div>
            <div class="ep-hero-meta">Assessment No ${enrollmentEscape(oldAssessmentNo || '—')}${row.ULI ? ` · ULI ${enrollmentEscape(row.ULI)}` : ''}</div>
          </div>
          <div class="ep-tags">
            <span class="ep-tag">${enrollmentEscape(currentGrade || 'Grade not confirmed')}</span>
            <span class="ep-tag ep-tag--${currentStatus}">${statusText}</span>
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
              ${field('assessment-no', 'Assessment No', oldAssessmentNo, { required: true, max: 80 })}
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
              ${field('class-stream', 'Class / stream', existing.classStream || (row.Class !== row.Grade ? row.Class : ''), { max: 80, optional: true, placeholder: 'e.g. Grade 4 East' })}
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
          assessmentNo: getValue('assessment-no'),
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
          return invalid('Enter the learner’s Assessment No.', 'assessment-no');
        }
        if(profileValues.assessmentNo.toLowerCase() !== oldAssessmentNo.toLowerCase()){
          const conflict = data.rows.find(item =>
            item !== row &&
            String(item['Assessment No'] || '').trim().toLowerCase() === profileValues.assessmentNo.toLowerCase()
          );
          if(conflict){
            return invalid(`Assessment No "${profileValues.assessmentNo}" is already used by another learner.`, 'assessment-no');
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
    const nextAssessmentNo = values.assessmentNo;
    const assessmentChanged = nextAssessmentNo !== oldAssessmentNo;
    const nextProfileKey = enrollmentProfileKey(nextAssessmentNo);
    const nextContactKey = enrollmentContactKey(nextAssessmentNo);
    const nextPrivateKey = enrollmentKey(nextAssessmentNo);
    const storedProfile = {
      officialName: values.officialName,
      assessmentNo: nextAssessmentNo,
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
    const updates = {};

    if(assessmentChanged && row._storage === 'registry'){
      const targetRegistryKey = nextProfileKey;
      const targetRegistryPath = `${resultsPath}/${ENROLLMENT_NODE}/${targetRegistryKey}`;
      const existingRegistryRecord = (root && root[ENROLLMENT_NODE] && root[ENROLLMENT_NODE][storageKey]) || row;
      updates[targetRegistryPath] = {
        ...existingRegistryRecord,
        'Assessment No': nextAssessmentNo,
        'Official Student Name': values.officialName,
        Grade: values.currentGrade,
        Class: values.classStream || values.currentGrade,
        enrollmentGrade: gradeKey || null,
        enrollmentProfileConfirmed: true,
        ULI: values.uli || null
      };
      if(storageKey !== targetRegistryKey){
        updates[`${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`] = null;
      }
    }else{
      const profilePath = row._storage === 'legacy'
        ? `${resultsPath}/${storageKey}`
        : `${resultsPath}/${ENROLLMENT_NODE}/${storageKey}`;
      updates[`${profilePath}/Assessment No`] = nextAssessmentNo;
      updates[`${profilePath}/Official Student Name`] = values.officialName;
      updates[`${profilePath}/Grade`] = values.currentGrade;
      updates[`${profilePath}/Class`] = values.classStream || values.currentGrade;
      updates[`${profilePath}/enrollmentGrade`] = gradeKey || null;
      updates[`${profilePath}/enrollmentProfileConfirmed`] = true;
      updates[`${profilePath}/ULI`] = values.uli || null;
    }

    updates[`enrollmentProfiles/${nextProfileKey}`] = storedProfile;
    updates[`enrollmentMedical/${nextProfileKey}`] = storedMedical;
    if(assessmentChanged){
      if(oldProfileKey && oldProfileKey !== nextProfileKey){
        updates[`enrollmentProfiles/${oldProfileKey}`] = null;
        updates[`enrollmentMedical/${oldProfileKey}`] = null;
      }
      if(legacyContact && Object.keys(legacyContact).length && oldContactKey && oldContactKey !== nextContactKey){
        updates[`studentContacts/${nextContactKey}`] = legacyContact;
        updates[`studentContacts/${oldContactKey}`] = null;
      }
      const oldEventsSnap = oldPrivateKey ? await get(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${oldPrivateKey}/events`)) : null;
      const oldEvents = oldEventsSnap && oldEventsSnap.exists() ? oldEventsSnap.val() || {} : {};
      if(oldPrivateKey && oldPrivateKey !== nextPrivateKey){
        Object.entries(oldEvents).forEach(([evId, evVal]) => {
          updates[`${ENROLLMENT_PRIVATE_PATH}/${nextPrivateKey}/events/${evId}`] = evVal;
        });
        updates[`${ENROLLMENT_PRIVATE_PATH}/${oldPrivateKey}`] = null;
      }
      const oldReqKey = enrollmentContactKey(oldAssessmentNo);
      const newReqKey = enrollmentContactKey(nextAssessmentNo);
      if(oldReqKey && newReqKey && oldReqKey !== newReqKey && requests[oldReqKey]){
        updates[`${PARENT_REQUEST_PATH}/${newReqKey}`] = {
          ...requests[oldReqKey],
          asm: nextAssessmentNo
        };
        updates[`${PARENT_REQUEST_PATH}/${oldReqKey}`] = null;
      }
      const changeEventId = push(ref(db, `${ENROLLMENT_PRIVATE_PATH}/${nextPrivateKey}/events`)).key;
      updates[`${ENROLLMENT_PRIVATE_PATH}/${nextPrivateKey}/events/${changeEventId}`] = {
        action: 'assessment_no_changed',
        category: 'enrollment_identity',
        details: `Assessment No changed from ${oldAssessmentNo || '—'} to ${nextAssessmentNo}.`,
        recordedAt: now,
        recordedBy: actor,
        recordedByUid: currentUser.uid || '',
        grade: values.currentGrade,
        assessmentNo: nextAssessmentNo
      };
    }

    await update(ref(db), updates);
    notify(
      gradeChanged
        ? 'Enrollment profile saved. Run Results Portal → Settings → Grade Assignments → Sync rule access so teacher grade mappings reflect the change. Medical alert remains administrator-only.'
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
          assessmentNo,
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
          assessmentNo: row['Assessment No']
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
  backfillButton.addEventListener('click', () => {
    backfill().catch(error => notify('Enrollment backfill failed: ' + error.message, 'error'));
  });
  searchInput.addEventListener('input', () => { resetPage(); renderRows(); });
  exportButton.addEventListener('click', exportList);
  bulkActiveButton.addEventListener('click', () => {
    bulkConfirmActive().catch(error => notify('Bulk confirm failed: ' + error.message, 'error'));
  });
  inboxButton.addEventListener('click', () => openInbox().catch(error => notify('Could not open parent responses: ' + error.message, 'error')));
  requestButton.addEventListener('click', () => {
    const scope = filteredRows.length === data.rows.length ? 'all learners' : 'current filter';
    requestFromParents(filteredRows, scope).catch(error => notify('Could not send the request: ' + error.message, 'error'));
  });
  statusFilter.addEventListener('change', renderRows);
  await load();
}
