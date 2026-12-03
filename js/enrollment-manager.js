const ENROLLMENT_NODE = '__enrollment_registry_v1__';
const ENROLLMENT_PRIVATE_PATH = 'enrollmentPrivate';

function enrollmentAssessmentNo(record){
  return String(record && (
    record['Assessment No'] || record.AssessmentNo || record.assessmentNo || record.assessmentNumber || ''
  )).trim();
}

function enrollmentGrade(grade){
  const match = String(grade || '').match(/\bGrade\s*\d+\b/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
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
  if(name && grade){
    const encodedGrade = encodeURIComponent(grade);
    const encodedName = encodeURIComponent(name);
    candidates.push(
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.jpg`,
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.png`,
      `./Report-Cards/student_images/${encodedGrade}/${encodedName}.JPG`
    );
  }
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
    .enrollment-modal__container{width:100%;max-height:calc(100vh - 40px);overflow:auto;border:1px solid var(--border,#d8dee8);border-radius:14px;background:var(--surface,#fff);color:var(--text,#1d2733);box-shadow:0 24px 70px rgba(0,0,0,.32)}
    .enrollment-modal__header,.enrollment-modal__footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px}
    .enrollment-modal__header{border-bottom:1px solid var(--border,#d8dee8)}
    .enrollment-modal__footer{justify-content:flex-end;border-top:1px solid var(--border,#d8dee8)}
    .enrollment-modal__header h2{margin:0;font-size:1.05rem}
    .enrollment-modal__content{padding:18px}
    .enrollment-modal__content label{display:block;margin-bottom:10px;font-size:12px;font-weight:700}
    .enrollment-modal__content input:not([type=checkbox]),.enrollment-modal__content select,.enrollment-modal__content textarea{display:block;width:100%;box-sizing:border-box;margin:4px 0 0;padding:9px 10px;border:1px solid var(--border,#ccd3dc);border-radius:7px;background:var(--surface,#fff);color:inherit;font:inherit}
    .enrollment-modal__close{border:0;background:transparent;color:inherit;font-size:1.35rem;cursor:pointer}
    .enrollment-modal__error{margin:0 18px 14px;color:#b42318;font-size:.88rem}
    .enrollment-modal__footer button{padding:8px 14px;border:1px solid var(--border,#ccd3dc);border-radius:7px;background:var(--surface,#fff);color:inherit;cursor:pointer;font:inherit}
    .enrollment-modal__footer button[type=submit]{border-color:#218c54;background:#218c54;color:#fff;font-weight:700}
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
    }catch(error){
      modal.remove();
      reject(error);
    }
  });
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
    if(!profile['Official Student Name']) profile['Official Student Name'] = record['Official Student Name'] || record.Name || '';
    if(!profile.ULI && record.ULI) profile.ULI = record.ULI;
  });

  scoreProfiles.forEach((profile, key) => {
    if(!rows.has(key)){
      rows.set(key, profile);
    }
  });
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

  container.innerHTML = `
    <div class="sec-hdr">
      <div><h2>Student Enrollment</h2><div class="sec-sub">Student identity, current placement, and enrollment history—not exam results.</div></div>
      <div class="actions-row">
        <button type="button" class="btn btn-outline btn-sm" data-enrollment-refresh>↻ Refresh</button>
        <button type="button" class="btn btn-outline btn-sm" data-enrollment-template style="display:none">Download import template</button>
        <button type="button" class="btn btn-outline btn-sm" data-enrollment-bulk style="display:none">Bulk add students</button>
        <button type="button" class="btn btn-green btn-sm" data-enrollment-add style="display:none">＋ Add student</button>
        <button type="button" class="btn btn-green btn-sm" data-enrollment-backfill>Import learners for review</button>
        <input type="file" data-enrollment-file accept=".csv,.xlsx,.xls" hidden>
      </div>
    </div>
    <div class="panel" style="padding:14px 16px;margin-bottom:14px">
      <strong>Imported learners need an administrator to confirm their current grade.</strong>
      <div class="muted" style="font-size:12px;margin-top:5px">Exam terms and grades are not used as enrollment data. Optional family details are stored separately from score records; medical alerts are administrator-only.</div>
      <div class="muted" style="font-size:12px;margin-top:5px">For bulk additions, use the template; include name, Assessment No, current grade, and dates as YYYY-MM-DD. Photo URL/Path points to an image already hosted by the school.</div>
      <div data-enrollment-summary class="muted" style="font-size:12px;margin-top:8px"></div>
    </div>
    <div class="toolbar">
      <input class="search-input" data-enrollment-search placeholder="Search name or Assessment No…">
      <select class="sel" data-enrollment-status>
        <option value="">All statuses</option><option value="active">Active</option><option value="needs_review">Needs review</option><option value="inactive">Inactive</option>
      </select>
    </div>
    <div class="panel" style="padding:0;overflow:auto">
      <table style="width:100%;border-collapse:collapse;min-width:1020px">
        <thead><tr><th>#</th><th>Photo</th><th>Student</th><th>ULI</th><th>Assessment No</th><th>Enrollment grade</th><th>Status</th><th>Departure date</th><th>Actions</th></tr></thead>
        <tbody data-enrollment-body><tr><td colspan="9" style="text-align:center;padding:24px">Loading enrollment records…</td></tr></tbody>
      </table>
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

  function formatDate(value){
    if(!value) return '—';
    const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }

  function renderRows(){
    const scopedRows = data.rows.filter(row => canManage(row.Grade || row.Class));
    const reviewCount = scopedRows.filter(row =>
      (row.enrollmentStatus || (row._pendingBackfill ? 'needs_review' : 'active')) === 'needs_review'
    ).length;
    summary.textContent = `${scopedRows.length} enrollment records · ${reviewCount} need review` +
      (isAdmin() ? ` · ${data.missingAssessmentNo} scored record(s) without an Assessment No cannot be backfilled.` : '.');
    backfillButton.style.display = isAdmin() ? '' : 'none';
    addButton.style.display = isAdmin() ? '' : 'none';
    bulkButton.style.display = isAdmin() ? '' : 'none';
    templateButton.style.display = isAdmin() ? '' : 'none';
    const candidates = data.rows.filter(row => row._pendingBackfill);
    backfillButton.textContent = `Import ${candidates.length} learner${candidates.length === 1 ? '' : 's'} for review`;
    backfillButton.disabled = !candidates.length;

    const queryText = String(searchInput.value || '').trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const visible = scopedRows.filter(row => {
      const status = row.enrollmentStatus || (row._pendingBackfill ? 'needs_review' : 'active');
      const name = String(row['Official Student Name'] || row.Name || '').toLowerCase();
      const assessmentNo = String(row['Assessment No'] || '').toLowerCase();
      return (!selectedStatus || selectedStatus === status) &&
        (!queryText || name.includes(queryText) || assessmentNo.includes(queryText));
    }).sort((a, b) => String(a['Official Student Name'] || a.Name || '').localeCompare(String(b['Official Student Name'] || b.Name || '')));

    if(!visible.length){
      body.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px">No enrollment records match these filters.</td></tr>';
      return;
    }
    const photoCandidates = visible.map(enrollmentPhotoCandidates);
    body.innerHTML = visible.map((row, index) => {
      const status = row.enrollmentStatus || (row._pendingBackfill ? 'needs_review' : 'active');
      const label = status === 'needs_review' ? 'Needs review' : status === 'inactive' ? 'Inactive' : 'Active';
      const gradeLabel = row.enrollmentProfileConfirmed === true
        ? row.Grade || row.Class || '—'
        : 'Needs confirmation';
      let actions = '<span class="muted">Backfill required</span>';
      if(!row._pendingBackfill){
        const history = `<button type="button" class="btn btn-outline btn-sm" data-enrollment-action="history" data-row="${index}">View history</button>`;
        const editProfile = isAdmin() ? `<button type="button" class="btn btn-outline btn-sm" data-enrollment-action="profile" data-row="${index}">Edit profile</button>` : '';
        const editPhoto = isAdmin() ? `<button type="button" class="btn btn-outline btn-sm" data-enrollment-action="photo" data-row="${index}">Set photo</button>` : '';
        if(status === 'needs_review') actions = `${editProfile} ${editPhoto} <button type="button" class="btn btn-green btn-sm" data-enrollment-action="activate" data-row="${index}">Confirm active</button> ${history}`;
        else if(status === 'active') actions = `${editProfile} ${editPhoto} <button type="button" class="btn btn-outline btn-sm" data-enrollment-action="leave" data-row="${index}">Record departure</button> ${history}`;
        else actions = `${editProfile} ${editPhoto} ${history}${isAdmin() ? ` <button type="button" class="btn btn-outline btn-sm" data-enrollment-action="reinstate" data-row="${index}">Reinstate</button>` : ''}`;
      }
      return `<tr>
        <td>${index + 1}</td>
        <td><span data-enrollment-photo-wrap style="display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;overflow:hidden;background:#e8eef5;color:#456;font-size:12px;font-weight:700">
          <img data-enrollment-photo alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover">
          <span data-enrollment-initials hidden>${enrollmentEscape(enrollmentInitials(row['Official Student Name'] || row.Name))}</span>
        </span></td>
        <td>${enrollmentEscape(row['Official Student Name'] || row.Name || 'Unnamed student')}</td>
        <td>${enrollmentEscape(row.ULI || '—')}</td><td>${enrollmentEscape(row['Assessment No'] || '—')}</td>
        <td>${enrollmentEscape(gradeLabel)}</td><td>${enrollmentEscape(label)}</td>
        <td>${enrollmentEscape(formatDate(row.exitAt))}</td><td>${actions}</td>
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
        handleAction(row, button.dataset.enrollmentAction).catch(error =>
          notify('Could not complete the enrollment action: ' + error.message, 'error')
        );
      });
    });
  }

  async function load(){
    body.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px">Loading enrollment records…</td></tr>';
    try{
      const snapshot = await get(ref(db, resultsPath));
      root = snapshot.exists() ? snapshot.val() || {} : {};
      data = enrollmentRows(root);
      renderRows();
    }catch(error){
      body.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:#c0392b">Could not load enrollment records: ${enrollmentEscape(error.message)}</td></tr>`;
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
    const input = (id, label, value, type, maxLength) => `
      <label style="display:block;text-align:left;font-size:12px;font-weight:700;margin:0 0 10px">
        ${label}
        <input id="enrollment-profile-${id}" type="${type || 'text'}" maxlength="${maxLength || 120}"
          style="width:100%;margin:4px 0 0;box-sizing:border-box"
          value="${enrollmentEscape(value || '')}">
      </label>`;
    const textarea = (id, label, value, maxLength, help) => `
      <label style="display:block;text-align:left;font-size:12px;font-weight:700;margin:0 0 10px">
        ${label}
        <textarea id="enrollment-profile-${id}" maxlength="${maxLength}"
          style="width:100%;margin:4px 0 0;box-sizing:border-box">${enrollmentEscape(value || '')}</textarea>
        ${help ? `<small style="display:block;font-weight:400;color:#666">${help}</small>` : ''}
      </label>`;
    const publicName = row['Official Student Name'] || row.Name || '';
    const currentGrade = existing.currentGrade ||
      (row.enrollmentProfileConfirmed === true ? row.Grade || row.Class || '' : '');
    const html = `
      <div style="max-height:65vh;overflow-y:auto;text-align:left;padding:0 4px">
        <p style="font-size:12px;color:#666">Enrollment profile for Assessment No ${enrollmentEscape(row['Assessment No'])}. Current grade must be verified from school enrollment records, not inferred from exam results.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0 12px">
          ${input('official-name','Official / legal name',publicName,'text',120)}
          ${input('preferred-name','Preferred name (optional)',existing.preferredName,'text',80)}
          ${input('uli','ULI / learner identifier',existing.uli || row.ULI,'text',80)}
          ${input('date-of-birth','Date of birth',profileOrLegacyContact('dateOfBirth','dob'),'date',10)}
          ${input('gender','Sex / gender (if required)',existing.gender,'text',40)}
          ${input('current-grade','Current enrollment grade',currentGrade,'text',80)}
          ${input('class-stream','Class / stream (optional)',existing.classStream || (row.Class !== row.Grade ? row.Class : ''),'text',80)}
          ${input('admission-date','Admission date',existing.admissionDate,'date',10)}
          ${input('previous-school','Previous school (optional)',existing.previousSchool,'text',160)}
          ${input('last-grade','Last grade completed (optional)',existing.lastGradeCompleted,'text',80)}
          ${input('nationality','Nationality / citizenship (only if required)',existing.nationality,'text',80)}
          ${input('home-language','Home language(s) (optional)',existing.homeLanguage,'text',100)}
          ${input('guardian-name','Parent / guardian name',profileOrLegacyContact('guardianName','gn'),'text',120)}
          ${input('guardian-relationship','Relationship to learner',profileOrLegacyContact('guardianRelationship','gr'),'text',60)}
          ${input('guardian-phone','Parent / guardian phone',profileOrLegacyContact('guardianPhone','gp'),'tel',40)}
          ${input('guardian-email','Parent / guardian email',profileOrLegacyContact('guardianEmail','ge'),'email',120)}
          ${input('emergency-name','Emergency contact name',profileOrLegacyContact('emergencyContactName','en'),'text',120)}
          ${input('emergency-relationship','Emergency contact relationship',profileOrLegacyContact('emergencyContactRelationship','er'),'text',60)}
          ${input('emergency-phone','Emergency contact phone',profileOrLegacyContact('emergencyContactPhone','ep'),'tel',40)}
        </div>
        ${textarea('home-address','Home address (optional)',profileOrLegacyContact('homeAddress','address'),300)}
        <details style="margin:10px 0 4px">
          <summary style="cursor:pointer;font-weight:700">Restricted medical emergency alert (optional)</summary>
          <p style="font-size:12px;color:#666">Administrator-only. Record only concise, current information needed for an emergency; do not enter a full medical history or unrelated diagnoses.</p>
          ${textarea('medical-alert','Actionable emergency alert',existingMedical.emergencyAlert,500)}
        </details>
        <p style="font-size:11px;color:#666">Nationality and home language are optional; collect them only when useful and allowed by school policy.</p>
      </div>`;
    const values = await enrollmentDialog(MicroModal, {
      title: 'Edit enrollment profile',
      html,
      width: 760,
      confirmText: 'Save profile',
      onConfirm: (form, errorBox) => {
        const getValue = id => String(form.querySelector(`#enrollment-profile-${id}`)?.value || '').trim();
        const invalid = message => {
          errorBox.textContent = message;
          errorBox.hidden = false;
          return false;
        };
        const profileValues = {
          officialName: getValue('official-name'),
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
          return invalid('Enter the learner’s official / legal name.');
        }
        if(!profileValues.currentGrade){
          return invalid('Enter and verify the current enrollment grade. Do not copy it from an exam record.');
        }
        if(profileValues.guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileValues.guardianEmail)){
          return invalid('Enter a valid parent / guardian email address.');
        }
        for(const field of ['guardianPhone','emergencyContactPhone']){
          const phone = profileValues[field].replace(/[\s\-()]/g, '');
          if(phone && !/^\+?\d{9,13}$/.test(phone)){
            return invalid('Enter phone numbers using 9–13 digits, optionally prefixed by +.');
          }
          profileValues[field] = phone;
        }
        if(profileValues.dateOfBirth && profileValues.dateOfBirth > new Date().toISOString().slice(0, 10)){
          return invalid('Date of birth cannot be in the future.');
        }
        if(profileValues.dateOfBirth){
          const dob = new Date(`${profileValues.dateOfBirth}T00:00:00`);
          const today = new Date();
          let age = today.getFullYear() - dob.getFullYear();
          if(today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())) age--;
          if(!Number.isFinite(dob.getTime()) || age > 25){
            return invalid('Check the date of birth; the Home Contacts record supports learners aged 25 or younger.');
          }
        }
        if(profileValues.homeAddress.length > 300){
          return invalid('Residential address must be 300 characters or fewer.');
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
    const updates = {
      [`enrollmentProfiles/${enrollmentProfileKey(row['Assessment No'])}`]: storedProfile,
      [`enrollmentMedical/${enrollmentProfileKey(row['Assessment No'])}`]: storedMedical,
      [`${profilePath}/Official Student Name`]: values.officialName,
      [`${profilePath}/Grade`]: values.currentGrade,
      [`${profilePath}/Class`]: values.classStream || values.currentGrade,
      [`${profilePath}/enrollmentGrade`]: gradeKey || null,
      [`${profilePath}/enrollmentProfileConfirmed`]: true,
      [`${profilePath}/ULI`]: values.uli || null
    };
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
  searchInput.addEventListener('input', renderRows);
  statusFilter.addEventListener('change', renderRows);
  await load();
}
