const CONTACTS_PATH = 'studentContacts';
const SCHOOL_NAME = 'Kanyadet Primary & Junior School';
const PARENT_PORTAL_LINK = 'https://kanyadet-school-admin.web.app/#homecontacts';
const CONTACT_FIELDS = [
  ['bc', 'Birth Certificate No'],
  ['dob', 'Date of Birth'],
  ['home', 'Home Contact'],
  ['fn', 'Father Name'],
  ['fid', 'Father ID No'],
  ['fp', 'Father Phone'],
  ['mn', 'Mother Name'],
  ['mid', 'Mother ID No'],
  ['mp', 'Mother Phone'],
  ['gn', 'Guardian Name'],
  ['gid', 'Guardian ID No'],
  ['gp', 'Guardian Phone'],
  ['primary', 'Primary Contact'],
  ['preferredMethod', 'Preferred Contact Method'],
  ['preferredTime', 'Preferred Contact Time'],
  ['note', 'Notes']
];
const CONTACT_CARD_FIELDS = {
  father: ['fn','fid','fp'],
  mother: ['mn','mid','mp'],
  guardian: ['gn','gid','gp'],
  home: ['bc','dob','home'],
  preferences: ['primary','preferredMethod','preferredTime','note']
};
const CONTACT_HISTORY_LIMIT = 20;
const CONTACT_CONFIRMATION_DAYS = 30;
const PREFERRED_METHODS = ['Call','SMS','WhatsApp'];
const PREFERRED_TIMES = ['Anytime','Morning','Afternoon','Evening'];
let studentContactsCacheKey = '';
let studentContactsCache = null;
const PICKUP_RELATIONSHIPS = [
  'Father', 'Mother', 'Guardian', 'Grandparent', 'Uncle', 'Aunt',
  'Brother (18+)', 'Sister (18+)', 'Neighbour', 'Other'
];
const MESSAGE_TEMPLATES = {
  general: {
    label: 'General message',
    title: 'Message from the class teacher',
    text: 'Dear {parent}, greetings from {school}. Regarding {learner} ({grade}): '
  },
  meeting: {
    label: 'Parents meeting',
    title: "Parents' meeting",
    text: "Dear {parent}, you are invited to a parents' meeting at {school} concerning {learner} ({grade}). Date: ____ Time: ____. Thank you."
  },
  absent: {
    label: 'Learner absent today',
    title: 'Attendance notice',
    text: 'Dear {parent}, {learner} ({grade}) was absent from school today. Kindly let the class teacher know the reason. Thank you. — {school}'
  },
  results: {
    label: 'Results ready (no scores)',
    title: 'Results ready',
    text: "Dear {parent}, {learner}'s ({grade}) results are ready. Kindly collect the report card at school. Thank you. — {school}"
  },
  verify: {
    label: 'Confirm contact details',
    title: 'Please confirm your contact details',
    text: 'Dear {parent}, please review and confirm your contact details for {learner} ({grade}) in the Parent Portal. Thank you. — {school}'
  },
  custom: { label: 'Custom message', title: 'Message from the school', text: '' }
};

function esc(value){
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
}

function gradeShort(value){
  const match = String(value || '').match(/Grade\s*\d+/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function normaliseDob(value){
  const dob = String(value || '').trim();
  let year, month, day, match;
  if((match = dob.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))){
    year = Number(match[1]); month = Number(match[2]); day = Number(match[3]);
  }else if((match = dob.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))){
    day = Number(match[1]); month = Number(match[2]); year = Number(match[3]);
  }else{
    return '';
  }
  const date = new Date(year, month - 1, day);
  if(date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function learnerAge(dob, now = new Date()){
  const normalized = normaliseDob(dob);
  if(!normalized) return null;
  const [year, month, day] = normalized.split('-').map(Number);
  let years = now.getFullYear() - year;
  let months = now.getMonth() - (month - 1);
  if(now.getDate() < day) months--;
  if(months < 0){ years--; months += 12; }
  return years < 0 ? null : {years, months};
}

function dateOfBirthText(dob){
  const normalized = normaliseDob(dob);
  if(!normalized) return '';
  const age = learnerAge(normalized);
  const [year, month, day] = normalized.split('-').map(Number);
  const date = new Date(year, month - 1, day)
    .toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'});
  return date + (age ? `  ·  ${age.years} yrs${age.months ? ` ${age.months} mths` : ''}` : '');
}

function learnerInitials(value){
  return String(value || 'Learner').trim().split(/\s+/).slice(0, 2)
    .map(part => part.charAt(0)).join('').toUpperCase() || 'L';
}

function contactKey(assessmentNo){
  return String(assessmentNo || '').trim().replace(/[.#$\/\[\]\s]/g, '_');
}

function normalisePhone(value){
  let phone = String(value == null ? '' : value).trim().replace(/[\s\-()]/g, '');
  if(/^[71]\d{8}$/.test(phone)) phone = '0' + phone;
  if(/^\+?254[71]\d{8}$/.test(phone)) phone = '0' + phone.replace(/^\+?254/, '');
  return phone;
}

function internationalPhone(value){
  let phone = String(value || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if(/^0[71]\d{8}$/.test(phone)) phone = '254' + phone.slice(1);
  else if(/^[71]\d{8}$/.test(phone)) phone = '254' + phone;
  return phone;
}

function validateContact(contact){
  if(contact.dob){
    const age = learnerAge(contact.dob);
    if(!normaliseDob(contact.dob) || !age || age.years > 25) return 'dob';
  }
  for(const key of ['fid', 'mid', 'gid', 'bc']){
    const value = String(contact[key] || '').trim();
    if(value && !/^[A-Za-z0-9\/\-]{4,20}$/.test(value)) return key;
  }
  for(const key of ['home', 'fp', 'mp', 'gp']){
    const value = String(contact[key] || '').trim();
    if(value && !/^\+?\d{9,13}$/.test(value)) return key;
  }
  if(contact.preferredMethod && !PREFERRED_METHODS.includes(contact.preferredMethod)) return 'preferredMethod';
  if(contact.preferredTime && !PREFERRED_TIMES.includes(contact.preferredTime)) return 'preferredTime';
  return '';
}

function isContactConfirmationDue(contact, now = Date.now()){
  const verify = contact && contact.verify || {};
  const last = verify.status === 'verified' ? verify.at : verify.sentAt;
  return !last || now - Number(last) >= CONTACT_CONFIRMATION_DAYS * 86400000;
}

function maskId(value){
  const id = String(value || '');
  return id.length > 3 ? '•'.repeat(Math.min(id.length - 3, 8)) + id.slice(-3) : id;
}

function phoneList(contact){
  const bad = contact.bad || {};
  return [
    {key:'father', label:'Father', icon:'👨', name:contact.fn || '', phone:contact.fp || ''},
    {key:'mother', label:'Mother', icon:'👩', name:contact.mn || '', phone:contact.mp || ''},
    {key:'guardian', label:'Guardian', icon:'🧑', name:contact.gn || '', phone:contact.gp || ''},
    {key:'home', label:'Home', icon:'🏠', name:'', phone:contact.home || ''}
  ].filter(item => item.phone).map(item => ({...item, bad:!!bad[item.key]}));
}

function primaryPhone(contact){
  const numbers = phoneList(contact).filter(item => !item.bad);
  const key = {Father:'father', Mother:'mother', Guardian:'guardian', Home:'home'}[contact.primary];
  return numbers.find(item => item.key === key) || numbers[0] || null;
}

function pickupList(contact){
  return Object.entries((contact && contact.pickup) || {})
    .map(([id, value]) => ({id, ...(value || {})}))
    .sort((a,b) => (a.at || 0) - (b.at || 0));
}

function fillMessage(template, student, recipient){
  return String(template || '')
    .replace(/\{parent\}/g, recipient && recipient.name || 'Parent/Guardian')
    .replace(/\{learner\}/g, student.name)
    .replace(/\{grade\}/g, student.grade)
    .replace(/\{school\}/g, SCHOOL_NAME)
    .replace(/\{phone\}/g, recipient && recipient.phone || '')
    .replace(/\{link\}/g, PARENT_PORTAL_LINK);
}

export async function mountHomeContacts(area, options){
  const {
    db, ref, get, update, students, allowedGrades, admin, user,
    onActivity, postParentNotification, onMessage, loadPhoto
  } = options;
  const memoryCacheKey = [
    user && user.uid || 'anonymous',
    admin ? 'admin' : 'teacher',
    admin ? '' : [...(allowedGrades || [])].map(gradeShort).sort().join(',')
  ].join(':');
  if(!admin && (!Array.isArray(allowedGrades) || !allowedGrades.length)){
    area.innerHTML = '<div class="empty-state"><div class="es-icon">🔒</div><div class="es-title">Home Contacts unavailable</div><div class="es-sub">Only class teachers and Advanced Admins can access learner home contacts.</div></div>';
    return;
  }

  const allowed = admin ? null : new Set(allowedGrades.map(gradeShort).filter(Boolean));
  const roster = new Map();
  (students || []).forEach(student => {
    const assessmentNo = String(student.assessmentNo || student['Assessment No'] || '').trim();
    const grade = gradeShort(student.grade || student['Grade'] || '');
    if(!assessmentNo || !grade || (allowed && !allowed.has(grade))) return;
    const key = contactKey(assessmentNo);
    if(!roster.has(key)){
      roster.set(key, {
        key,
        assessmentNo,
        name: student.name || student['Official Student Name'] || 'Unnamed learner',
        grade
      });
    }
  });

  area.innerHTML = `
    <style>
      .hc-native{display:grid;gap:14px}
      .hc-native .hc-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
      .hc-native .hc-toolbar input,.hc-native .hc-toolbar select{max-width:320px;min-width:180px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit}
      .hc-native .hc-summary{font-size:12px;color:var(--text2)}
      .hc-native .hc-table-wrap{overflow:auto}
      .hc-native table{width:100%;border-collapse:collapse;min-width:850px}
      .hc-native th,.hc-native td{padding:10px 12px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top;font-size:12px}
      .hc-native th{font-size:10px;color:var(--text3);text-transform:uppercase;letter-spacing:.06em}
      .hc-native .hc-student{font-weight:800;color:var(--text)}
      .hc-native .hc-student-cell{display:flex;align-items:center;gap:10px;min-width:190px}
      .hc-native .hc-avatar{width:42px;height:42px;flex:0 0 42px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:var(--surface2);color:var(--text2);font-size:12px;font-weight:800}
      .hc-native .hc-avatar img{width:100%;height:100%;object-fit:cover}
      .hc-native .hc-muted{color:var(--text3)}
      .hc-native .hc-actions{white-space:nowrap;display:flex;gap:5px}
      .hc-native .hc-composer{display:grid;gap:8px;margin-top:12px}
      .hc-native .hc-composer textarea,.hc-native .hc-composer input{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit}
      .hc-native .hc-details{padding:14px;background:var(--surface2);border-radius:12px}
      .hc-native .hc-detail-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
      .hc-native .hc-card{padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
      .hc-native .hc-history-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--border)}
      .hc-native .hc-history-row:last-child{border-bottom:0}
      .hc-native .hc-editable-contact{cursor:pointer;transition:border-color .15s,box-shadow .15s}
      .hc-native .hc-editable-contact:hover,.hc-native .hc-editable-contact:focus{border-color:var(--blue);box-shadow:0 0 0 2px var(--blue-glow);outline:none}
      .hc-native .hc-card h4{font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px}
      .hc-native .hc-card p{font-size:12px;line-height:1.55;margin:4px 0}
      .hc-native .hc-btn-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
      .hc-native .hc-status{font-size:10px;font-weight:700;color:var(--red)}
      .hc-native .hc-chip{display:inline-block;padding:3px 7px;border-radius:20px;background:rgba(41,128,185,.12);color:var(--text2);font-size:10px;font-weight:700}
      .hc-native .hc-overlay{position:fixed;inset:0;z-index:2500;background:rgba(8,20,38,.62);display:none;align-items:center;justify-content:center;padding:16px}
      .hc-native .hc-overlay.open{display:flex}
      .hc-native .hc-dialog{width:min(720px,100%);max-height:90vh;overflow:auto;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.35)}
      .hc-native .hc-dialog-head,.hc-native .hc-dialog-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--border)}
      .hc-native .hc-dialog-foot{justify-content:flex-end;border-bottom:0;border-top:1px solid var(--border)}
      .hc-native .hc-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:18px}
      .hc-native .hc-field{display:grid;gap:5px;font-size:10px;font-weight:800;color:var(--text2);text-transform:uppercase}
      .hc-native .hc-field input,.hc-native .hc-field select,.hc-native .hc-field textarea{width:100%;padding:9px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit;text-transform:none}
      .hc-native .hc-wide{grid-column:1/-1}
      .hc-native .hc-contact-save{display:inline-flex;align-items:center;gap:6px}
      .hc-native .hc-contact-tick{display:inline-grid;place-items:center;width:17px;height:17px;border-radius:50%;background:#1fa653;color:#fff;font-size:11px;opacity:0}
      .hc-native .hc-contact-save.saved .hc-contact-tick{animation:hcContactTick 1s ease-out forwards}
      @keyframes hcContactTick{0%{transform:scale(.3);opacity:0}15%{transform:scale(1.15);opacity:1}30%{transform:scale(1)}80%{opacity:1}100%{transform:translateY(-4px);opacity:0}}
      @media(prefers-reduced-motion:reduce){.hc-native .hc-contact-save.saved .hc-contact-tick{animation:none;opacity:1}}
      .hc-native .hc-followup{color:var(--orange,#e07826);font-size:11px;font-weight:700}
      .hc-native .hc-pagination{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
      .hc-native .hc-pagination select{padding:7px 9px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit}
      @media(max-width:600px){.hc-native .hc-form{grid-template-columns:1fr}.hc-native .hc-wide{grid-column:auto}}
    </style>
    <div class="hc-native">
      <div class="sec-hdr">
        <div><h2>🏠 Home Contacts</h2><div class="sec-sub">Contact details, communication channels and authorised pick-up persons.</div></div>
        <div class="actions-row">
          <button class="btn btn-outline btn-sm" type="button" data-hc-pdf>📄 Download PDF</button>
          <button class="btn btn-outline btn-sm" type="button" data-hc-copy>📋 Copy Numbers</button>
          <button class="btn btn-outline btn-sm" type="button" data-hc-vcf>📇 Save to Phone</button>
          <button class="btn btn-outline btn-sm" type="button" data-hc-refresh>🔄 Refresh</button>
        </div>
      </div>
      <div class="card">
        <div class="hc-toolbar">
          <input type="search" data-hc-search placeholder="Search learner, assessment no, parent or phone">
          <select data-hc-grade><option value="">All assigned grades</option></select>
          <select data-hc-dob-filter aria-label="Filter by date of birth">
            <option value="">All date-of-birth records</option>
            <option value="missing">Missing date of birth</option>
            <option value="recorded">Date of birth recorded</option>
          </select>
          <span class="hc-summary" data-hc-summary>Loading contacts…</span>
        </div>
        <div class="hc-composer">
          <div class="hc-toolbar">
            <select data-hc-template aria-label="Message template"></select>
            <input data-hc-title aria-label="Parent Portal notice title" value="Message from the school">
          </div>
          <textarea data-hc-message rows="3" placeholder="Type a message. Use {parent}, {learner}, {grade}, {school}, {phone}, or {link}."></textarea>
          <small class="hc-muted">Call, WhatsApp and SMS open your device's communication app. Parent Portal notices never include phone numbers or student scores.</small>
        </div>
      </div>
      <div class="card hc-table-wrap" data-hc-list><div class="empty-state"><div class="es-icon">⏳</div><div class="es-sub">Reading studentContacts…</div></div></div>
      <div class="hc-pagination" data-hc-pagination aria-label="Home Contacts pagination"></div>
      <div class="hc-overlay" data-hc-contact-overlay role="dialog" aria-modal="true" aria-labelledby="hc-contact-title">
        <div class="hc-dialog">
          <div class="hc-dialog-head"><h3 data-hc-contact-title id="hc-contact-title">Edit contact</h3><button class="btn btn-outline btn-sm" type="button" data-hc-contact-close aria-label="Close">✕</button></div>
          <form data-hc-contact-form>
            <div class="hc-form" data-hc-contact-fields></div>
            <div class="hc-dialog-foot"><span class="hc-muted" data-hc-contact-status aria-live="polite"></span><button class="btn btn-outline btn-sm" type="button" data-hc-contact-close>Cancel</button><button class="btn btn-green btn-sm hc-contact-save" type="submit"><span class="hc-contact-tick" aria-hidden="true">✓</span> Save changes</button></div>
          </form>
        </div>
      </div>
      <div class="hc-overlay" data-hc-pickup-overlay role="dialog" aria-modal="true" aria-labelledby="hc-pickup-title">
        <div class="hc-dialog">
          <div class="hc-dialog-head"><h3 data-hc-pickup-title id="hc-pickup-title">Authorised pick-up person</h3><button class="btn btn-outline btn-sm" type="button" data-hc-pickup-close aria-label="Close">✕</button></div>
          <form data-hc-pickup-form>
            <div class="hc-form">
              <label class="hc-field hc-wide">Full Name<input name="name" autocomplete="name" required></label>
              <label class="hc-field">Relationship<input name="rel" list="hc-pickup-relationships" required><datalist id="hc-pickup-relationships">${PICKUP_RELATIONSHIPS.map(item => `<option value="${esc(item)}">`).join('')}</datalist></label>
              <label class="hc-field">Phone<input name="phone" type="tel" autocomplete="tel" required></label>
              <label class="hc-field hc-wide">National ID No. (checked at the gate)<input name="nid" autocomplete="off"></label>
            </div>
            <div class="hc-dialog-foot"><button class="btn btn-outline btn-sm" type="button" data-hc-pickup-close>Cancel</button><button class="btn btn-green btn-sm" type="submit">💾 Save Person</button></div>
          </form>
        </div>
      </div>
      <div class="hc-overlay" data-hc-log-overlay role="dialog" aria-modal="true" aria-labelledby="hc-log-title">
        <div class="hc-dialog">
          <div class="hc-dialog-head"><h3 data-hc-log-title id="hc-log-title">Log contact</h3><button class="btn btn-outline btn-sm" type="button" data-hc-log-close aria-label="Close">✕</button></div>
          <form data-hc-log-form>
            <div class="hc-form">
              <label class="hc-field">How<select name="via"><option>Call</option><option>WhatsApp</option><option>SMS</option><option>Visited school</option><option>Home visit</option><option>Parent Portal</option></select></label>
              <label class="hc-field">Number<select name="number"></select></label>
              <label class="hc-field">Outcome<select name="outcome"><option>Reached</option><option>No answer</option><option>Wrong number</option><option>Follow-up required</option><option>Other</option></select></label>
              <label class="hc-field">Follow-up date<input name="date" type="date"></label>
              <label class="hc-field hc-wide">Note<textarea name="note" rows="3" maxlength="300"></textarea></label>
              <label class="hc-field hc-wide" style="display:flex;align-items:center;grid-template-columns:auto 1fr"><input name="flag" type="checkbox" style="width:auto"> Mark selected number wrong/unreachable</label>
            </div>
            <div class="hc-dialog-foot"><button class="btn btn-outline btn-sm" type="button" data-hc-log-close>Cancel</button><button class="btn btn-green btn-sm" type="submit">💾 Save Contact Log</button></div>
          </form>
        </div>
      </div>
    </div>`;

  const root = area.querySelector('.hc-native');
  const list = root.querySelector('[data-hc-list]');
  const search = root.querySelector('[data-hc-search]');
  const gradeSelect = root.querySelector('[data-hc-grade]');
  const dobFilter = root.querySelector('[data-hc-dob-filter]');
  const summary = root.querySelector('[data-hc-summary]');
  const pagination = root.querySelector('[data-hc-pagination]');
  const messageInput = root.querySelector('[data-hc-message]');
  const titleInput = root.querySelector('[data-hc-title]');
  const templateSelect = root.querySelector('[data-hc-template]');
  const contactOverlay = root.querySelector('[data-hc-contact-overlay]');
  const contactForm = root.querySelector('[data-hc-contact-form]');
  const contactFields = root.querySelector('[data-hc-contact-fields]');
  const contactStatus = root.querySelector('[data-hc-contact-status]');
  const pickupOverlay = root.querySelector('[data-hc-pickup-overlay]');
  const pickupForm = root.querySelector('[data-hc-pickup-form]');
  const logOverlay = root.querySelector('[data-hc-log-overlay]');
  const logForm = root.querySelector('[data-hc-log-form]');
  const hasCachedContacts = () => studentContactsCacheKey === memoryCacheKey && studentContactsCache !== null;
  let contacts = hasCachedContacts() ? studentContactsCache : {};
  let contactMutationVersion = 0;
  let activeStudent = null;
  let activeContactStudent = null;
  let activeContactFields = [];
  let activePickupId = null;
  let activeLogStudent = null;
  let expanded = new Set();
  let showingIds = new Set();
  let pageSize = 25;
  let currentPage = 1;
  const photoCache = new Map();
  const pdfPhotoCache = new Map();
  const photoPending = new Set();

  const byName = user && (user.displayName || user.name || user.email) || '';
  const today = new Date().toISOString().slice(0, 10);
  templateSelect.innerHTML = Object.entries(MESSAGE_TEMPLATES)
    .map(([key, template]) => `<option value="${key}">${esc(template.label)}</option>`).join('');
  messageInput.value = MESSAGE_TEMPLATES.general.text;
  titleInput.value = MESSAGE_TEMPLATES.general.title;

  function showMessage(message, type){
    if(onMessage) onMessage(message, type);
    else if(type === 'error') console.error(message);
  }

  async function audit(action, student, extra){
    if(!onActivity) return;
    try{ await onActivity(action, student, extra || ''); }
    catch(error){
      console.error('Home Contacts audit logging failed:', error);
      showMessage(`Action completed, but audit logging failed: ${error && error.message || error}`, 'error');
    }
  }

  async function patchContact(student, patch){
    await update(ref(db, `${CONTACTS_PATH}/${student.key}`), patch);
    contactMutationVersion++;
    const contact = contacts[student.key] || (contacts[student.key] = {});
    Object.entries(patch).forEach(([path, value]) => {
      const parts = path.split('/');
      let target = contact;
      for(let index=0; index<parts.length-1; index++){
        target = target[parts[index]] || (target[parts[index]] = {});
      }
      const key = parts[parts.length-1];
      if(value === null) delete target[key];
      else target[key] = value;
    });
  }

  async function saveContactDetails(student, changedFields, action = 'edit'){
    const current = contacts[student.key] || {};
    const changed = CONTACT_FIELDS
      .map(([key]) => key)
      .filter(key => Object.prototype.hasOwnProperty.call(changedFields, key) &&
        String(current[key] || '') !== String(changedFields[key] || ''));
    if(!changed.length) return false;
    const now = Date.now();
    const fields = Object.fromEntries(CONTACT_FIELDS.map(([key]) => [key, String(current[key] || '')]));
    const revisions = Object.entries(current.changeHistory || {})
      .filter(([, revision]) => revision && revision.at)
      .sort((a,b) => Number(a[1].at) - Number(b[1].at));
    const revisionId = `v${now.toString(36)}_${Math.random().toString(36).slice(2,8)}`;
    const patch = {
      ...changedFields,
      updatedAt: now,
      updatedBy: user && user.uid || '',
      updatedByName: byName,
      [`changeHistory/${revisionId}`]: {
        at: now,
        by: user && user.uid || '',
        byName,
        action,
        fields
      }
    };
    revisions.slice(0, Math.max(0, revisions.length - CONTACT_HISTORY_LIMIT + 1))
      .forEach(([id]) => { patch[`changeHistory/${id}`] = null; });
    await patchContact(student, patch);
    return true;
  }

  function visibleRows(){
    const query = search.value.trim().toLowerCase();
    const grade = gradeSelect.value;
    const dobStatus = dobFilter.value;
    return [...roster.values()].filter(student => {
      if(grade && student.grade !== grade) return false;
      const contact = contacts[student.key] || {};
      const hasDob = !!normaliseDob(contact.dob);
      if(dobStatus === 'missing' && hasDob) return false;
      if(dobStatus === 'recorded' && !hasDob) return false;
      const haystack = [
        student.name, student.assessmentNo, student.grade,
        contact.fn, contact.mn, contact.gn, contact.home,
        contact.fp, contact.mp, contact.gp
      ].join(' ').toLowerCase();
      return !query || haystack.includes(query);
    });
  }

  function contactCard(student, item){
    const contact = contacts[student.key] || {};
    const idKey = {father:'fid',mother:'mid',guardian:'gid',home:'bc'}[item.key];
    const idValue = contact[idKey] || '';
    const isShown = showingIds.has(student.key);
    const dobText = item.key === 'home' ? dateOfBirthText(contact.dob) : '';
    const label = `${item.label}${item.name ? ' · '+item.name : ''}`;
    const cardAttrs = `data-hc-edit-card data-student="${esc(student.key)}" data-contact-card="${item.key}" role="group" tabindex="0" aria-label="${esc(label)} contact details. Click or press Enter to edit."`;
    if(item.bad){
      return `<div class="hc-card hc-editable-contact" ${cardAttrs}>
        <h4>${item.icon} ${esc(item.label)}${item.name ? ' · '+esc(item.name) : ''}</h4>
        ${item.key === 'home' ? `<p>Date of Birth: ${dobText ? esc(dobText) : '<span class="hc-muted">—</span>'}</p>` : ''}
        <p class="hc-status">🚫 ${esc(item.phone)} — marked wrong/unreachable</p>
        <button class="btn btn-outline btn-sm" type="button" data-hc-action="flag" data-student="${esc(student.key)}" data-number="${esc(item.key)}">✅ Restore number</button>
      </div>`;
    }
    const intl = item.phone ? internationalPhone(item.phone) : '';
    const recipient = esc(item.name || item.label);
    return `<div class="hc-card hc-editable-contact" ${cardAttrs}>
      <h4>${item.icon} ${esc(item.label)}${item.name ? ' · '+recipient : ''}</h4>
      <p>Phone: ${item.phone ? `<b>${esc(item.phone)}</b>` : '<span class="hc-muted">No phone number saved</span>'}</p>
      ${item.key === 'home' ? `<p>Date of Birth: ${dobText ? esc(dobText) : '<span class="hc-muted">—</span>'}</p>` : ''}
      ${idValue ? `<p>${idKey === 'bc' ? 'Birth Certificate' : 'National ID'}: <code>${esc(isShown ? idValue : maskId(idValue))}</code></p>` : ''}
      ${item.phone ? `<div class="hc-btn-row">
        <a class="btn btn-outline btn-sm" href="tel:+${esc(intl)}" data-hc-call data-student="${esc(student.key)}" data-number="${esc(item.key)}">📞 Call</a>
        <button class="btn btn-outline btn-sm" type="button" data-hc-action="whatsapp" data-student="${esc(student.key)}" data-number="${esc(item.key)}">💬 WhatsApp</button>
        <a class="btn btn-outline btn-sm" href="sms:+${esc(intl)}" data-hc-sms data-student="${esc(student.key)}" data-number="${esc(item.key)}">✉️ SMS</a>
        <button class="btn btn-outline btn-sm" type="button" data-hc-action="flag" data-student="${esc(student.key)}" data-number="${esc(item.key)}">🚫 Wrong no.</button>
      </div>` : ''}
      ${idValue ? `<button class="btn btn-outline btn-sm" type="button" data-hc-action="toggle-ids" data-student="${esc(student.key)}">${isShown ? '🙈 Hide ID' : '👁 Show ID'}</button>` : ''}
    </div>`;
  }

  function contactCardsHtml(student){
    const contact = contacts[student.key] || {};
    const items = [
      {key:'father',label:'Father',icon:'👨',name:contact.fn,phone:contact.fp},
      {key:'mother',label:'Mother',icon:'👩',name:contact.mn,phone:contact.mp},
      {key:'guardian',label:'Guardian',icon:'🧑',name:contact.gn,phone:contact.gp},
      {key:'home',label:'Home contact',icon:'🏠',name:'',phone:contact.home}
    ].map(item => ({
      ...item,
      bad: !!(contact.bad && contact.bad[item.key])
    }));
    return items.map(item => contactCard(student, item)).join('');
  }

  function contactPreferencesCard(student){
    const contact = contacts[student.key] || {};
    return `<div class="hc-card hc-editable-contact" data-hc-edit-card data-student="${esc(student.key)}" data-contact-card="preferences" role="group" tabindex="0" aria-label="Contact preferences. Click or press Enter to edit.">
      <h4>⚙️ Contact preferences</h4>
      <p>Primary contact: <b>${esc(contact.primary || 'Not selected')}</b></p>
      <p>Preferred method: ${esc(contact.preferredMethod || 'Not specified')}</p>
      <p>Preferred time: ${esc(contact.preferredTime || 'Not specified')}</p>
      <p>Notes: ${contact.note ? esc(contact.note) : '<span class="hc-muted">None</span>'}</p>
    </div>`;
  }

  function contactChangeHistoryCard(student, contact){
    const revisions = Object.entries(contact.changeHistory || {})
      .filter(([, revision]) => revision && revision.at)
      .sort((a,b) => Number(b[1].at) - Number(a[1].at))
      .slice(0, 5);
    const rows = revisions.length ? revisions.map(([id, revision], index) => {
      const after = revisions[index - 1] ? revisions[index - 1][1].fields : contact;
      const changed = CONTACT_FIELDS
        .filter(([key]) => String(revision.fields && revision.fields[key] || '') !== String(after && after[key] || ''))
        .map(([, label]) => label);
      const action = {edit:'Edit', restore:'Restore'}[revision.action] || revision.action || 'Edit';
      return `<div class="hc-history-row">
        <div><b>${esc(new Date(revision.at).toLocaleString())}</b><br><span class="hc-muted">${esc(revision.byName || 'Staff')} · ${esc(action)}${changed.length ? ` · changed: ${esc(changed.join(', '))}` : ''}</span></div>
        <button class="btn btn-outline btn-sm" type="button" data-hc-action="restore-contact-version" data-student="${esc(student.key)}" data-revision="${esc(id)}">Restore</button>
      </div>`;
    }).join('') : '<p class="hc-muted">No contact changes recorded yet.</p>';
    return `<div class="hc-card hc-wide"><h4>🕘 Contact change history</h4>${rows}</div>`;
  }

  function pickupCard(student){
    const list = pickupList(contacts[student.key] || {});
    const isShown = showingIds.has(student.key);
    return `<div class="hc-card hc-wide">
      <h4>🚸 Authorised pick-up persons (${list.length}/6)</h4>
      ${list.length ? list.map(person => {
        const intl = internationalPhone(person.phone);
        return `<div style="padding:8px 0;border-bottom:1px dashed var(--border)">
          <p><b>${esc(person.name)}</b> <span class="hc-muted">(${esc(person.rel)})</span></p>
          <p>${esc(person.phone)}${person.nid ? ` · ID <code>${esc(isShown ? person.nid : maskId(person.nid))}</code>` : ''}</p>
          <div class="hc-btn-row">
            <a class="btn btn-outline btn-sm" href="tel:+${esc(intl)}" data-hc-pick-call data-student="${esc(student.key)}" data-pickup="${esc(person.id)}">📞 Call</a>
            <button class="btn btn-outline btn-sm" type="button" data-hc-action="pickup-whatsapp" data-student="${esc(student.key)}" data-pickup="${esc(person.id)}">💬 WhatsApp</button>
            <a class="btn btn-outline btn-sm" href="sms:+${esc(intl)}" data-hc-pick-sms data-student="${esc(student.key)}" data-pickup="${esc(person.id)}">✉️ SMS</a>
            <button class="btn btn-outline btn-sm" type="button" data-hc-action="edit-pickup" data-student="${esc(student.key)}" data-pickup="${esc(person.id)}">Edit</button>
            <button class="btn btn-outline btn-sm" type="button" data-hc-action="delete-pickup" data-student="${esc(student.key)}" data-pickup="${esc(person.id)}">🗑 Remove</button>
          </div>
        </div>`;
      }).join('') : '<p class="hc-muted">No one registered yet.</p>'}
      ${list.length < 6 ? `<button class="btn btn-outline btn-sm" type="button" data-hc-action="add-pickup" data-student="${esc(student.key)}">➕ Add pick-up person</button>` : ''}
      ${list.some(person => person.nid) ? `<button class="btn btn-outline btn-sm" type="button" data-hc-action="toggle-ids" data-student="${esc(student.key)}">${isShown ? '🙈 Hide IDs' : '👁 Show IDs'}</button>` : ''}
    </div>`;
  }

  function detailsHtml(student){
    const contact = contacts[student.key] || {};
    const recent = Object.values(contact.history || {}).sort((a,b) => (b.at || 0) - (a.at || 0)).slice(0,6);
    const last = contact.lastContact;
    const followup = contact.followUp;
    const confirmationDue = isContactConfirmationDue(contact);
    const verify = contact.verify || {};
    const confirmationStatus = confirmationDue
      ? '⚠️ Parent confirmation due'
      : verify.status === 'verified'
        ? `✅ Confirmed ${new Date(verify.at).toLocaleDateString()}`
        : `⏳ Reminder sent ${new Date(verify.sentAt).toLocaleDateString()}`;
    const notes = recent.length
      ? recent.map(item => `<p>${esc(item.at ? new Date(item.at).toLocaleDateString() : '')} · ${esc(item.via || '')} · <b>${esc(item.outcome || '')}</b>${item.note ? ` — ${esc(item.note)}` : ''}<br><span class="hc-muted">${esc(item.by || '')}</span></p>`).join('')
      : '<p class="hc-muted">No contact history.</p>';
    return `<div class="hc-details">
      <div class="hc-toolbar" style="justify-content:space-between;margin-bottom:10px">
        <b>Contacts for ${esc(student.name)} · ${esc(student.grade)}</b>
        <div class="hc-btn-row">
          <span class="hc-muted">Select a contact card to edit its details</span>
          <button class="btn btn-outline btn-sm" type="button" data-hc-action="log" data-student="${esc(student.key)}">📝 Log contact</button>
          <button class="btn btn-outline btn-sm" type="button" data-hc-action="portal" data-student="${esc(student.key)}"${postParentNotification ? '' : ' disabled'}>🔔 Parent Portal notice</button>
        </div>
      </div>
      <div class="hc-detail-grid">
        ${contactCardsHtml(student)}
        ${contactPreferencesCard(student)}
        ${pickupCard(student)}
        <div class="hc-card">
          <h4>🕘 Contact status</h4>
          <p>${last && last.at ? `Last contact: ${esc(new Date(last.at).toLocaleDateString())} · ${esc(last.via || '')}${last.outcome ? ' · '+esc(last.outcome) : ''}${last.by ? ' · '+esc(last.by) : ''}` : 'Not contacted yet'}</p>
          <p class="${confirmationDue ? 'hc-followup' : 'hc-muted'}">${esc(confirmationStatus)}</p>
          ${confirmationDue ? `<button class="btn btn-outline btn-sm" type="button" data-hc-action="prepare-confirmation-reminder" data-student="${esc(student.key)}">Prepare reminder</button>` : ''}
          ${followup && followup.date ? `<p class="hc-followup">⏰ Follow-up ${esc(followup.date)}${followup.note ? ' · '+esc(followup.note) : ''}</p><button class="btn btn-outline btn-sm" type="button" data-hc-action="complete-followup" data-student="${esc(student.key)}">✓ Close follow-up</button>` : ''}
          ${contact.updatedAt ? `<p class="hc-muted">Contacts updated ${esc(new Date(contact.updatedAt).toLocaleDateString())}${contact.updatedByName ? ' by '+esc(contact.updatedByName) : ''}</p>` : ''}
        </div>
        <div class="hc-card">
          <h4>🕘 Recent contact history</h4>${notes}
        </div>
        ${contactChangeHistoryCard(student, contact)}
      </div>
    </div>`;
  }

  function render(){
    const rows = visibleRows();
    const query = search.value.trim().toLowerCase();
    const grade = gradeSelect.value;
    const missingDobCount = [...roster.values()].filter(student => {
      if(grade && student.grade !== grade) return false;
      const contact = contacts[student.key] || {};
      const haystack = [
        student.name, student.assessmentNo, student.grade,
        contact.fn, contact.mn, contact.gn, contact.home,
        contact.fp, contact.mp, contact.gp
      ].join(' ').toLowerCase();
      return (!query || haystack.includes(query)) && !normaliseDob(contact.dob);
    }).length;
    const complete = [...roster.values()].filter(student =>
      phoneList(contacts[student.key] || {}).some(item => !item.bad)
    ).length;
    const dueCount = rows.filter(student => isContactConfirmationDue(contacts[student.key] || {})).length;
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    if(currentPage > pageCount) currentPage = pageCount;
    const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    summary.textContent = `${rows.length} matching · ${missingDobCount} missing date of birth · ${complete} of ${roster.size} learners have a reachable number · ${dueCount} confirmations due`;
    pagination.innerHTML = `<span class="hc-muted">${rows.length ? `Page ${currentPage} of ${pageCount} · ${rows.length} learners` : 'No learners to show'}</span>
      <button class="btn btn-outline btn-sm" type="button" data-hc-page="previous"${currentPage <= 1 ? ' disabled' : ''}>‹ Previous</button>
      <button class="btn btn-outline btn-sm" type="button" data-hc-page="next"${currentPage >= pageCount ? ' disabled' : ''}>Next ›</button>
      <label class="hc-muted">Per page <select data-hc-page-size aria-label="Learners per page">
        ${[10,25,50,100].map(size => `<option value="${size}"${pageSize === size ? ' selected' : ''}>${size}</option>`).join('')}
      </select></label>`;
    if(!rows.length){
      list.innerHTML = '<div class="empty-state"><div class="es-icon">🏠</div><div class="es-sub">No learners match this filter.</div></div>';
      return;
    }
    list.innerHTML = `<table><thead><tr><th>Learner</th><th>Grade</th><th>Primary contact</th><th>Pick-up</th><th>Last contact</th><th>Actions</th></tr></thead><tbody>${
      pageRows.map(student => {
        const contact = contacts[student.key] || {};
        const primary = primaryPhone(contact);
        const pickup = pickupList(contact);
        const last = contact.lastContact;
        const open = expanded.has(student.key);
        const primaryHtml = primary ? `<div>${primary.icon} ${esc(primary.name || primary.label)}: ${esc(primary.phone)}</div><div class="hc-btn-row">
          <a class="btn btn-outline btn-sm" href="tel:+${esc(internationalPhone(primary.phone))}" data-hc-call data-student="${esc(student.key)}" data-number="${esc(primary.key)}">📞</a>
          <button class="btn btn-outline btn-sm" type="button" data-hc-action="whatsapp" data-student="${esc(student.key)}" data-number="${esc(primary.key)}">💬</button>
          <a class="btn btn-outline btn-sm" href="sms:+${esc(internationalPhone(primary.phone))}" data-hc-sms data-student="${esc(student.key)}" data-number="${esc(primary.key)}">✉️</a>
        </div>` : '<span class="hc-muted">No reachable number</span>';
        return `<tr>
          <td><div class="hc-student-cell">
            <div class="hc-avatar" data-hc-avatar="${esc(student.key)}" aria-label="${esc(student.name)} photo">${esc(learnerInitials(student.name))}</div>
            <div><div class="hc-student">${esc(student.name)}${normaliseDob((contacts[student.key] || {}).dob) ? '' : ' <span class="hc-status">⚠️ Missing DOB</span>'}</div><span class="hc-muted">${esc(student.assessmentNo)}</span></div>
          </div></td>
          <td>${esc(student.grade)}</td>
          <td>${primaryHtml}</td>
          <td>${pickup.length ? `<span class="hc-chip">🚸 ${pickup.length} authorised</span>` : '<span class="hc-muted">None</span>'}</td>
          <td>${last && last.at ? `${esc(new Date(last.at).toLocaleDateString())} · ${esc(last.via || '')}` : '<span class="hc-muted">Not contacted</span>'}</td>
          <td class="hc-actions">
            <button class="btn btn-outline btn-sm" type="button" data-hc-action="toggle" data-student="${esc(student.key)}">${open ? '▴ Details' : '▾ Details'}</button>
          </td>
        </tr>${open ? `<tr><td colspan="6">${detailsHtml(student)}</td></tr>` : ''}`;
      }).join('')
    }</tbody></table>`;
    pageRows.forEach(student => {
      const cachedPhoto = photoCache.get(student.key);
      if(cachedPhoto) applyPhoto(student, cachedPhoto);
      else if(loadPhoto && !photoPending.has(student.key)){
        photoPending.add(student.key);
        Promise.resolve().then(() => loadPhoto(student.name, student.grade)).then(src => {
          photoCache.set(student.key, src || '');
          if(src) applyPhoto(student, src);
        }).catch(error => {
          console.error('Could not load learner photo:', error);
          photoCache.set(student.key, '');
        }).finally(() => photoPending.delete(student.key));
      }
    });
  }

  function applyPhoto(student, src){
    const avatar = [...list.querySelectorAll('[data-hc-avatar]')]
      .find(element => element.dataset.hcAvatar === student.key);
    if(!avatar) return;
    const image = document.createElement('img');
    image.src = src;
    image.alt = student.name;
    image.loading = 'lazy';
    image.onerror = () => {
      avatar.textContent = learnerInitials(student.name);
    };
    avatar.replaceChildren(image);
  }

  function openContactEditor(student, cardKey){
    const keys = CONTACT_CARD_FIELDS[cardKey];
    if(!keys) return;
    if(!admin && !allowed.has(student.grade)){
      showMessage('You cannot edit contacts for this learner.', 'error');
      return;
    }
    activeContactStudent = student;
    activeContactFields = keys;
    const contact = contacts[student.key] || {};
    const labels = Object.fromEntries(CONTACT_FIELDS);
    const html = keys.map(key => {
      const value = esc(key === 'dob' ? normaliseDob(contact[key]) : contact[key] || '');
      if(key === 'primary'){
        return `<label class="hc-field">${labels[key]}<select name="${key}">
          <option value="">Select</option>
          ${['Father','Mother','Guardian','Home'].map(item => `<option value="${item}"${contact[key] === item ? ' selected' : ''}>${item === 'Home' ? 'Home contact' : item}</option>`).join('')}
        </select></label>`;
      }
      if(key === 'preferredMethod' || key === 'preferredTime'){
        const options = key === 'preferredMethod' ? PREFERRED_METHODS : PREFERRED_TIMES;
        return `<label class="hc-field">${labels[key]}<select name="${key}">
          <option value="">Not specified</option>
          ${options.map(item => `<option value="${item}"${contact[key] === item ? ' selected' : ''}>${item}</option>`).join('')}
        </select></label>`;
      }
      if(key === 'note') return `<label class="hc-field">${labels[key]}<textarea name="${key}" rows="3" maxlength="300">${value}</textarea></label>`;
      if(key === 'dob') return `<label class="hc-field">${labels[key]}<input name="${key}" type="date" value="${value}" autocomplete="off"></label>`;
      const type = ['home','fp','mp','gp'].includes(key) ? 'tel' : 'text';
      return `<label class="hc-field">${labels[key]}<input name="${key}" type="${type}" value="${value}"${type === 'tel' ? ' autocomplete="tel"' : ' autocomplete="off"'}></label>`;
    }).join('');
    const title = cardKey === 'home' ? 'home contact' : cardKey === 'preferences' ? 'contact preferences' : cardKey+' contact';
    root.querySelector('[data-hc-contact-title]').textContent = `Edit ${title} — ${student.name}`;
    contactFields.innerHTML = html;
    contactStatus.textContent = '';
    const saveButton = contactForm.querySelector('[type="submit"]');
    saveButton.disabled = false;
    saveButton.classList.remove('saved');
    saveButton.innerHTML = '<span class="hc-contact-tick" aria-hidden="true">✓</span> Save changes';
    contactOverlay.classList.add('open');
  }

  async function restoreContactVersion(student, revisionId){
    if(!admin && !allowed.has(student.grade)){
      showMessage('You cannot edit contacts for this learner.', 'error');
      return;
    }
    const revision = (contacts[student.key] || {}).changeHistory &&
      (contacts[student.key] || {}).changeHistory[revisionId];
    if(!revision || !revision.fields){
      showMessage('That contact revision is no longer available.', 'error');
      return;
    }
    if(!window.confirm(`Restore the contact details saved on ${new Date(revision.at).toLocaleString()} for ${student.name}?`)) return;
    const fields = Object.fromEntries(CONTACT_FIELDS.map(([key]) => [key, String(revision.fields[key] || '')]));
    const invalid = validateContact(fields);
    if(invalid){
      showMessage(`This revision contains an invalid ${CONTACT_FIELDS.find(field => field[0] === invalid)[1]} value and cannot be restored.`, 'error');
      return;
    }
    try{
      const saved = await saveContactDetails(student, fields, 'restore');
      if(!saved){
        showMessage('These contact details are already current.', 'info');
        return;
      }
      await audit(`Restored previous home-contact details — ${student.name}`, student, 'Contact values not logged');
      render();
      showMessage('Previous contact details restored.', 'success');
    }catch(error){
      showMessage(`Could not restore contact details: ${error && error.message || error}`, 'error');
    }
  }

  function prepareConfirmationReminder(){
    const template = MESSAGE_TEMPLATES.verify;
    templateSelect.value = 'verify';
    titleInput.value = template.title;
    messageInput.value = template.text;
    messageInput.focus();
    showMessage('Confirmation reminder prepared. Send it through the Parent Portal or a contact card.', 'success');
  }

  function openPickupEditor(student, pickupId){
    const contact = contacts[student.key] || {};
    const existing = pickupId ? (contact.pickup || {})[pickupId] || {} : {};
    activeStudent = student;
    activePickupId = pickupId || null;
    root.querySelector('[data-hc-pickup-title]').textContent = `🚸 Pick-up person — ${student.name}`;
    pickupForm.elements.namedItem('name').value = existing.name || '';
    pickupForm.elements.namedItem('rel').value = existing.rel || '';
    pickupForm.elements.namedItem('phone').value = existing.phone || '';
    pickupForm.elements.namedItem('nid').value = existing.nid || '';
    pickupOverlay.classList.add('open');
  }

  function openContactLog(student){
    activeLogStudent = student;
    const contact = contacts[student.key] || {};
    const numbers = phoneList(contact);
    const numberSelect = logForm.elements.namedItem('number');
    numberSelect.innerHTML = numbers.length
      ? numbers.map(item => `<option value="${esc(item.key)}">${esc(item.label)} — ${esc(item.phone)}${item.bad ? ' (flagged)' : ''}</option>`).join('')
      : '<option value="">No number on file</option>';
    logForm.elements.namedItem('via').value = 'Call';
    logForm.elements.namedItem('outcome').value = 'Reached';
    logForm.elements.namedItem('date').value = '';
    logForm.elements.namedItem('date').min = today;
    logForm.elements.namedItem('note').value = '';
    logForm.elements.namedItem('flag').checked = false;
    root.querySelector('[data-hc-log-title]').textContent = `📝 Log contact — ${student.name}`;
    logOverlay.classList.add('open');
  }

  function closeOverlays(){
    contactOverlay.classList.remove('open');
    pickupOverlay.classList.remove('open');
    logOverlay.classList.remove('open');
    activeContactStudent = null;
    activeContactFields = [];
    activeStudent = null;
    activePickupId = null;
    activeLogStudent = null;
  }

  function populateGrades(){
    const grades = [...new Set([...roster.values()].map(student => student.grade))]
      .sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
    const selectedGrade = gradeSelect.value;
    gradeSelect.innerHTML = '<option value="">All assigned grades</option>' +
      grades.map(grade => `<option value="${esc(grade)}">${esc(grade)}</option>`).join('');
    if(grades.includes(selectedGrade)) gradeSelect.value = selectedGrade;
  }

  async function load(){
    if(!hasCachedContacts()){
      list.innerHTML = '<div class="empty-state"><div class="es-icon">⏳</div><div class="es-sub">Reading studentContacts…</div></div>';
    }
    const mutationVersionAtStart = contactMutationVersion;
    try{
      const snapshot = await get(ref(db, CONTACTS_PATH));
      if(mutationVersionAtStart !== contactMutationVersion){
        if(root.isConnected) setTimeout(load, 0);
        return;
      }
      contacts = snapshot.exists() ? snapshot.val() || {} : {};
      studentContactsCacheKey = memoryCacheKey;
      studentContactsCache = contacts;
      populateGrades();
      render();
    }catch(error){
      if(hasCachedContacts()){
        summary.textContent = 'Showing cached contacts; refresh failed.';
        showMessage(`Could not refresh contacts: ${error && error.message || error}. Showing cached data.`, 'error');
        return;
      }
      list.innerHTML = `<div class="empty-state"><div class="es-icon">⚠️</div><div class="es-title">Could not load contacts</div><div class="es-sub">${esc(error && error.message || error)}<br>Check the studentContacts database rule and try Refresh.</div></div>`;
      summary.textContent = 'Contacts unavailable';
    }
  }

  function recordContact(student, via, outcome){
    const stamp = Date.now();
    const patch = {
      lastContact: {at:stamp, via, outcome:outcome || '', by:byName}
    };
    if(templateSelect.value === 'verify' && (via === 'WhatsApp' || via === 'SMS')){
      const verify = (contacts[student.key] || {}).verify || {};
      patch.verify = {status:'pending',at:verify.at || 0,sentAt:stamp,via,by:byName};
    }
    patchContact(student, patch).then(() => {
      render();
      audit(`Logged ${via} contact — ${student.name}`, student, 'Contact details not logged');
    }).catch(error => showMessage(`Communication opened, but last-contact status could not be saved: ${error && error.message || error}`, 'error'));
  }

  function openWhatsApp(student, number, recipient){
    const text = fillMessage(messageInput.value, student, recipient);
    window.open(`https://wa.me/${internationalPhone(number)}${text ? `?text=${encodeURIComponent(text)}` : ''}`, '_blank', 'noopener');
    recordContact(student, 'WhatsApp');
  }

  function openSms(student, number, recipient){
    const text = fillMessage(messageInput.value, student, recipient);
    window.location.href = `sms:+${internationalPhone(number)}${text ? `?body=${encodeURIComponent(text)}` : ''}`;
    recordContact(student, 'SMS');
  }

  async function markNumber(student, numberKey){
    const contact = contacts[student.key] || {};
    const wasBad = !!(contact.bad && contact.bad[numberKey]);
    try{
      await patchContact(student, {
        [`bad/${numberKey}`]: wasBad ? null : {at:Date.now(), by:byName, reason:'Marked wrong'}
      });
      await audit(`${wasBad ? 'Restored' : 'Flagged'} a home contact number — ${student.name}`, student, 'Phone value not logged');
      render();
      showMessage(wasBad ? 'Number restored.' : 'Number flagged and hidden from communication actions.', 'success');
    }catch(error){
      showMessage(`Could not update number status: ${error && error.message || error}`, 'error');
    }
  }

  async function sendPortalNotice(student){
    const message = messageInput.value.trim();
    if(!message){ showMessage('Type a message before sending a Parent Portal notice.', 'error'); return; }
    if(/\{(mean|level|position|total|term|phone)\}/i.test(message)){
      showMessage('Parent Portal notices cannot include student results or phone numbers. Use WhatsApp or SMS for those messages.', 'error');
      return;
    }
    if(!postParentNotification){
      showMessage('Parent Portal notifications are not configured in this portal.', 'error');
      return;
    }
    const portalMessage = message
      .replace(/\s*(?:You can also update online|Unaweza pia kusasisha mtandaoni):\s*\{link\}/g, '')
      .replace(/:\s*\{(?:gradeslink|link)\}/g, '.')
      .replace(/\{(?:gradeslink|link)\}/g, '')
      .replace(/\{learner\}'s/g, "your child's")
      .replace(/\{parent\}/g, 'Parent/Guardian')
      .replace(/\{learner\}/g, 'your child')
      .replace(/\{grade\}/g, student.grade)
      .replace(/\{school\}/g, SCHOOL_NAME)
      .trim();
    if(!window.confirm(`Post this notification to the Parent Portal for ${student.name}'s family?`)) return;
    try{
      await postParentNotification({
        student,
        title: titleInput.value.trim() || 'Message from the school',
        message: portalMessage
      });
    }catch(error){
      showMessage(`Could not post Parent Portal notification: ${error && error.message || error}`, 'error');
      return;
    }
    try{
      const stamp = Date.now();
      const patch = {
        lastContact: {at:stamp, via:'Parent Portal', outcome:'Notification posted', by:byName}
      };
      if(templateSelect.value === 'verify'){
        const verify = (contacts[student.key] || {}).verify || {};
        patch.verify = {status:'pending',at:verify.at || 0,sentAt:stamp,via:'Portal',by:byName};
      }
      await patchContact(student, patch);
      await audit(`Posted Parent Portal notification — ${student.name}`, student, 'Message text not logged');
      render();
      showMessage('Parent Portal notification posted.', 'success');
    }catch(error){
      showMessage(`Notification was posted, but contact status could not be saved: ${error && error.message || error}`, 'error');
    }
  }

  function selectedRows(){
    return visibleRows();
  }

  function pdfPhotoDataUrl(src){
    if(!src) return Promise.resolve(null);
    if(pdfPhotoCache.has(src)) return pdfPhotoCache.get(src);
    const pending = new Promise(resolve => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        try{
          const width = image.naturalWidth || image.width;
          const height = image.naturalHeight || image.height;
          const side = Math.min(width, height);
          if(!side){ resolve(null); return; }
          const canvas = document.createElement('canvas');
          canvas.width = 160;
          canvas.height = 160;
          const context = canvas.getContext('2d');
          if(!context){ resolve(null); return; }
          context.drawImage(image, (width-side)/2, (height-side)/2, side, side, 0, 0, 160, 160);
          resolve(canvas.toDataURL('image/png'));
        }catch(error){
          console.warn('Could not prepare learner photo for Home Contacts PDF:', error);
          resolve(null);
        }
      };
      image.onerror = () => resolve(null);
      image.src = src;
    });
    pdfPhotoCache.set(src, pending);
    return pending;
  }

  async function downloadPdf(){
    const rows = selectedRows().sort((a,b) =>
      a.grade.localeCompare(b.grade, undefined, {numeric:true}) ||
      a.name.localeCompare(b.name)
    );
    if(!rows.length){
      showMessage('No learners match the current filters.', 'error');
      return;
    }
    if(!window.jspdf || !window.jspdf.jsPDF){
      showMessage('The PDF library is still loading. Try again in a moment.', 'error');
      return;
    }
    try{
      const photos = new Map();
      for(let start = 0; start < rows.length; start += 8){
        await Promise.all(rows.slice(start, start + 8).map(async student => {
          if(!loadPhoto) return;
          try{
            const src = photoCache.has(student.key)
              ? photoCache.get(student.key)
              : await loadPhoto(student.name, student.grade);
            if(src) photoCache.set(student.key, src);
            photos.set(student.key, await pdfPhotoDataUrl(src));
          }catch(error){
            console.warn(`Could not load photo for ${student.name}:`, error);
            photos.set(student.key, null);
          }
        }));
      }

      const {jsPDF} = window.jspdf;
      const doc = new jsPDF({orientation:'landscape', unit:'mm', format:'a4'});
      if(typeof doc.autoTable !== 'function'){
        showMessage('The PDF table feature is unavailable. Refresh the page and try again.', 'error');
        return;
      }
      const pageWidth = doc.internal.pageSize.width;
      const pageHeight = doc.internal.pageSize.height;
      const gradeLabel = gradeSelect.value || 'All assigned grades';
      doc.setFillColor(35, 91, 135);
      doc.rect(0, 0, pageWidth, 23, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(13);
      doc.setFont(undefined, 'bold');
      doc.text('KANYADET PRIMARY & JUNIOR SCHOOL', pageWidth / 2, 9, {align:'center'});
      doc.setFontSize(9);
      doc.setFont(undefined, 'normal');
      doc.text(`HOME CONTACTS - ${gradeLabel.toUpperCase()}`, pageWidth / 2, 16, {align:'center'});
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(8);
      doc.text(`Generated: ${new Date().toLocaleDateString()}    Learners: ${rows.length}`, 12, 29);

      const body = rows.map((student, index) => {
        const contact = contacts[student.key] || {};
        const contactsByRole = [
          ['Father', contact.fn, contact.fp, 'father'],
          ['Mother', contact.mn, contact.mp, 'mother'],
          ['Guardian', contact.gn, contact.gp, 'guardian'],
          ['Home', '', contact.home, 'home']
        ].filter(([, name, phone]) => name || phone).map(([role, name, phone, key]) =>
          `${role}${name ? ` — ${name}` : ''}: ${phone || 'No phone recorded'}${contact.bad && contact.bad[key] ? ' (wrong/unreachable)' : ''}`
        );
        const pickups = pickupList(contact).map(person =>
          `${person.name || 'Unnamed'} (${person.rel || 'Relationship not set'}) - ${person.phone || 'No phone'}`
        );
        const last = contact.lastContact;
        const status = [
          last && last.at ? `Last contact: ${new Date(last.at).toLocaleDateString()} (${last.via || 'Contact'})` : 'No contact logged',
          contact.followUp && contact.followUp.date ? `Follow-up: ${contact.followUp.date}` : ''
        ].filter(Boolean).join('\n');
        return [
          index + 1,
          '',
          `${student.name}\nAssessment No: ${student.assessmentNo}`,
          student.grade,
          contactsByRole.join('\n') || 'No parent / home contacts recorded',
          pickups.join('\n') || 'None registered',
          status
        ];
      });
      doc.autoTable({
        head: [['#', 'Photo', 'Learner', 'Grade', 'Contacts (Father, Mother, Guardian, Home)', 'Authorised pick-up persons', 'Contact status']],
        body,
        startY: 33,
        margin: {left:12, right:12, top:27, bottom:13},
        styles: {fontSize:7, cellPadding:2, overflow:'linebreak', valign:'top'},
        headStyles: {fillColor:[35,91,135], textColor:[255,255,255]},
        alternateRowStyles: {fillColor:[245,247,250]},
        columnStyles: {
          0:{cellWidth:8},
          1:{cellWidth:19, minCellHeight:19, halign:'center'},
          2:{cellWidth:43},
          3:{cellWidth:18},
          4:{cellWidth:77},
          5:{cellWidth:59},
          6:{cellWidth:'auto'}
        },
        didDrawCell: data => {
          if(data.section !== 'body' || data.column.index !== 1) return;
          const student = rows[data.row.index];
          if(!student) return;
          const size = Math.min(15, data.cell.width - 4, data.cell.height - 4);
          const x = data.cell.x + (data.cell.width - size) / 2;
          const y = data.cell.y + (data.cell.height - size) / 2;
          const photo = photos.get(student.key);
          if(photo){
            doc.addImage(photo, 'PNG', x, y, size, size);
            return;
          }
          doc.setFillColor(226, 238, 247);
          doc.roundedRect(x, y, size, size, 2, 2, 'F');
          doc.setFont(undefined, 'bold');
          doc.setFontSize(7);
          doc.setTextColor(35, 91, 135);
          doc.text(learnerInitials(student.name), x + size / 2, y + size / 2 + 2, {align:'center'});
        },
        didDrawPage: () => {
          doc.setFontSize(7);
          doc.setTextColor(90, 100, 110);
          doc.text(SCHOOL_NAME, 12, pageHeight - 5);
          doc.text(`Page ${doc.internal.getNumberOfPages()}`, pageWidth - 12, pageHeight - 5, {align:'right'});
        }
      });
      const gradeSlug = gradeSelect.value
        ? gradeSelect.value.toLowerCase().replace(/[^a-z0-9]+/g, '-')
        : 'all-grades';
      doc.save(`home-contacts-${gradeSlug}-${new Date().toISOString().slice(0,10)}.pdf`);
      audit(`Downloaded Home Contacts PDF (${rows.length} learners)`, null, 'Filtered report; contact values not logged');
      showMessage(`Downloaded PDF for ${rows.length} learners.`, 'success');
    }catch(error){
      console.error('Home Contacts PDF export failed:', error);
      showMessage(`Could not create Home Contacts PDF: ${error && error.message || error}`, 'error');
    }
  }

  search.addEventListener('input', () => { currentPage = 1; render(); });
  gradeSelect.addEventListener('change', () => { currentPage = 1; render(); });
  dobFilter.addEventListener('change', () => { currentPage = 1; render(); });
  pagination.addEventListener('click', event => {
    const button = event.target.closest('[data-hc-page]');
    if(!button || button.disabled) return;
    currentPage += button.dataset.hcPage === 'next' ? 1 : -1;
    render();
  });
  pagination.addEventListener('change', event => {
    if(event.target.matches('[data-hc-page-size]')){
      pageSize = Number(event.target.value);
      currentPage = 1;
      render();
    }
  });
  root.querySelector('[data-hc-template]').addEventListener('change', event => {
    const template = MESSAGE_TEMPLATES[event.target.value];
    if(template){
      messageInput.value = template.text;
      titleInput.value = template.title;
    }
  });
  root.querySelector('[data-hc-refresh]').addEventListener('click', load);
  root.querySelector('[data-hc-pdf]').addEventListener('click', downloadPdf);
  root.querySelector('[data-hc-copy]').addEventListener('click', async () => {
    const numbers = [];
    selectedRows().forEach(student => phoneList(contacts[student.key] || {}).filter(item => !item.bad)
      .forEach(item => numbers.push(`${student.name} (${student.grade}) — ${item.name ? item.name+' ' : ''}${item.label}: ${item.phone}`)));
    if(!numbers.length){ showMessage('No reachable phone numbers in the shown learners.', 'error'); return; }
    try{
      await navigator.clipboard.writeText(numbers.join('\n'));
      showMessage(`Copied ${numbers.length} phone numbers.`, 'success');
    }catch(error){ showMessage(`Could not copy numbers: ${error && error.message || error}`, 'error'); }
  });
  root.querySelector('[data-hc-vcf]').addEventListener('click', () => {
    let cards = '';
    let count = 0;
    selectedRows().forEach(student => phoneList(contacts[student.key] || {}).filter(item => !item.bad).forEach(item => {
      const fullName = `${item.name ? item.name+' ' : ''}${item.label} of ${student.name} (${student.grade})`.replace(/[,;\r\n]/g, ' ');
      cards += `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:${fullName}\r\nN:;${fullName};;;\r\nTEL;TYPE=CELL:+${internationalPhone(item.phone)}\r\nORG:${SCHOOL_NAME.replace(/[,;]/g, ' ')}\r\nEND:VCARD\r\n`;
      count++;
    }));
    if(!count){ showMessage('No reachable phone numbers in the shown learners.', 'error'); return; }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([cards], {type:'text/vcard'}));
    link.download = `Parents_Contacts_${Date.now()}.vcf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    audit(`Exported parent contacts to vCard (${count} numbers)`, null, 'Phone values not logged');
  });

  list.addEventListener('click', async event => {
    const callLink = event.target.closest('a[data-hc-call]');
    if(callLink){
      const student = roster.get(callLink.dataset.student);
      if(student) recordContact(student, 'Call');
      return;
    }
    const pickupCallLink = event.target.closest('a[data-hc-pick-call]');
    if(pickupCallLink){
      const student = roster.get(pickupCallLink.dataset.student);
      if(student) recordContact(student, 'Call to authorised pick-up person');
      return;
    }
    const smsLink = event.target.closest('a[data-hc-sms]');
    if(smsLink){
      event.preventDefault();
      const student = roster.get(smsLink.dataset.student);
      const number = phoneList(contacts[smsLink.dataset.student] || {}).find(item => item.key === smsLink.dataset.number);
      if(student && number) openSms(student, number.phone, number);
      return;
    }
    const pickupSmsLink = event.target.closest('a[data-hc-pick-sms]');
    if(pickupSmsLink){
      event.preventDefault();
      const student = roster.get(pickupSmsLink.dataset.student);
      const person = student && (contacts[student.key] || {}).pickup && (contacts[student.key] || {}).pickup[pickupSmsLink.dataset.pickup];
      if(student && person) openSms(student, person.phone, {name:person.name,phone:person.phone});
      return;
    }
    const editableCard = event.target.closest('[data-hc-edit-card]');
    if(editableCard && !event.target.closest('button,a,input,select,textarea')){
      const student = roster.get(editableCard.dataset.student);
      if(student) openContactEditor(student, editableCard.dataset.contactCard);
      return;
    }
    const button = event.target.closest('[data-hc-action]');
    if(!button) return;
    const student = roster.get(button.dataset.student);
    if(!student) return;
    const contact = contacts[student.key] || {};
    const action = button.dataset.hcAction;
    if(action === 'toggle'){
      if(expanded.has(student.key)){
        expanded.delete(student.key);
      }else expanded.add(student.key);
      render();
    }else if(action === 'whatsapp'){
      const number = phoneList(contact).find(item => item.key === button.dataset.number);
      if(number && !number.bad) openWhatsApp(student, number.phone, number);
    }else if(action === 'pickup-whatsapp'){
      const person = (contact.pickup || {})[button.dataset.pickup];
      if(person && person.phone) openWhatsApp(student, person.phone, {name:person.name,phone:person.phone});
    }else if(action === 'flag'){
      await markNumber(student, button.dataset.number);
    }else if(action === 'toggle-ids'){
      if(showingIds.has(student.key)) showingIds.delete(student.key);
      else{
        showingIds.add(student.key);
        await audit(`Viewed home-contact ID details — ${student.name}`, student, 'ID values not logged');
      }
      render();
    }else if(action === 'add-pickup'){
      if(pickupList(contact).length >= 6){ showMessage('A learner can have at most 6 authorised pick-up persons.', 'error'); return; }
      openPickupEditor(student, '');
    }else if(action === 'edit-pickup'){
      openPickupEditor(student, button.dataset.pickup);
    }else if(action === 'delete-pickup'){
      const person = (contact.pickup || {})[button.dataset.pickup];
      if(!person || !window.confirm(`Remove ${person.name || 'this person'} from ${student.name}'s authorised pick-up list?`)) return;
      try{
        await patchContact(student, {[`pickup/${button.dataset.pickup}`]:null});
        await audit(`Removed authorised pick-up person — ${student.name}`, student, 'Pick-up details not logged');
        render();
      }catch(error){ showMessage(`Could not remove pick-up person: ${error && error.message || error}`, 'error'); }
    }else if(action === 'log'){
      openContactLog(student);
    }else if(action === 'portal'){
      await sendPortalNotice(student);
    }else if(action === 'prepare-confirmation-reminder'){
      prepareConfirmationReminder();
    }else if(action === 'restore-contact-version'){
      await restoreContactVersion(student, button.dataset.revision);
    }else if(action === 'complete-followup'){
      try{
        await patchContact(student, {followUp:null});
        await audit(`Closed home-contact follow-up — ${student.name}`, student, '');
        render();
        showMessage('Follow-up closed.', 'success');
      }catch(error){ showMessage(`Could not close follow-up: ${error && error.message || error}`, 'error'); }
    }
  });

  list.addEventListener('keydown', event => {
    if((event.key !== 'Enter' && event.key !== ' ') || event.target !== event.target.closest('[data-hc-edit-card]')) return;
    const card = event.target.closest('[data-hc-edit-card]');
    if(!card) return;
    event.preventDefault();
    const student = roster.get(card.dataset.student);
    if(student) openContactEditor(student, card.dataset.contactCard);
  });

  root.querySelectorAll('[data-hc-contact-close]').forEach(button => button.addEventListener('click', closeOverlays));
  root.querySelectorAll('[data-hc-pickup-close]').forEach(button => button.addEventListener('click', closeOverlays));
  root.querySelectorAll('[data-hc-log-close]').forEach(button => button.addEventListener('click', closeOverlays));
  [contactOverlay,pickupOverlay,logOverlay].forEach(layer => layer.addEventListener('click', event => {
    if(event.target === layer) closeOverlays();
  }));

  contactForm.addEventListener('submit', async event => {
    event.preventDefault();
    const student = activeContactStudent;
    if(!student || !activeContactFields.length) return;
    const contact = {};
    activeContactFields.forEach(key => {
      const input = contactForm.elements.namedItem(key);
      contact[key] = String(input && input.value || '').trim();
    });
    ['home','fp','mp','gp'].filter(key => activeContactFields.includes(key)).forEach(key => {
      contact[key] = normalisePhone(contact[key]);
      contactForm.elements.namedItem(key).value = contact[key];
    });
    const invalid = validateContact(contact);
    if(invalid){
      const message = `Check ${CONTACT_FIELDS.find(field => field[0] === invalid)[1]}; the value does not look valid.`;
      contactStatus.textContent = message;
      showMessage(message, 'error');
      return;
    }
    const button = contactForm.querySelector('[type="submit"]');
    button.disabled = true;
    contactStatus.textContent = 'Saving…';
    try{
      const saved = await saveContactDetails(student, contact);
      if(!saved){
        contactStatus.textContent = 'No changes to save.';
        button.disabled = false;
        return;
      }
      await audit(`Updated home contacts — ${student.name}`, student, 'Home contacts (values not logged)');
      button.classList.add('saved');
      button.innerHTML = '<span class="hc-contact-tick" aria-hidden="true">✓</span> Saved';
      contactStatus.textContent = 'Contacts saved.';
      setTimeout(() => {
        if(!contactOverlay.classList.contains('open')) return;
        closeOverlays();
        render();
      }, 1200);
      showMessage('Home contacts saved.', 'success');
    }catch(error){
      contactStatus.textContent = 'Save failed.';
      showMessage(`Could not save home contacts: ${error && error.message || error}`, 'error');
      button.disabled = false;
    }
  });

  pickupForm.addEventListener('submit', async event => {
    event.preventDefault();
    if(!activeStudent) return;
    const name = pickupForm.elements.namedItem('name').value.trim();
    const rel = pickupForm.elements.namedItem('rel').value.trim();
    const phone = normalisePhone(pickupForm.elements.namedItem('phone').value);
    const nid = pickupForm.elements.namedItem('nid').value.trim();
    const existing = activePickupId ? ((contacts[activeStudent.key] || {}).pickup || {})[activePickupId] || {} : {};
    if(!name || !rel){ showMessage('Enter the pick-up person’s name and relationship.', 'error'); return; }
    if(!/^\+?\d{9,13}$/.test(phone)){ showMessage('Check the pick-up person’s phone number.', 'error'); return; }
    if(nid && !/^[A-Za-z0-9\/\-]{4,20}$/.test(nid)){ showMessage('Check the National ID number.', 'error'); return; }
    if(!activePickupId && pickupList(contacts[activeStudent.key] || {}).length >= 6){
      showMessage('A learner can have at most 6 authorised pick-up persons.', 'error');
      return;
    }
    const button = pickupForm.querySelector('[type="submit"]');
    button.disabled = true;
    try{
      const student = activeStudent;
      const id = activePickupId || `p${Date.now()}`;
      const person = {name,rel,phone,nid,at:existing.at || Date.now(),by:byName};
      await patchContact(student, {[`pickup/${id}`]:person});
      closeOverlays();
      render();
      await audit(`${activePickupId ? 'Updated' : 'Added'} authorised pick-up person — ${student.name}`, student, 'Pick-up details not logged');
      showMessage('Authorised pick-up person saved.', 'success');
    }catch(error){
      showMessage(`Could not save pick-up person: ${error && error.message || error}`, 'error');
    }finally{ button.disabled = false; }
  });

  logForm.addEventListener('submit', async event => {
    event.preventDefault();
    if(!activeLogStudent) return;
    const student = activeLogStudent;
    const via = logForm.elements.namedItem('via').value;
    const outcome = logForm.elements.namedItem('outcome').value;
    const numberKey = logForm.elements.namedItem('number').value;
    const note = logForm.elements.namedItem('note').value.trim().slice(0,300);
    const date = logForm.elements.namedItem('date').value;
    const flag = logForm.elements.namedItem('flag').checked || outcome === 'Wrong number';
    const stamp = Date.now();
    const patch = {
      [`history/t${stamp}`]: {at:stamp,via,outcome,num:numberKey,note,by:byName},
      lastContact: {at:stamp,via,outcome,by:byName}
    };
    if(date) patch.followUp = {date,note:note.slice(0,120)};
    else if((contacts[student.key] || {}).followUp) patch.followUp = null;
    if(flag && numberKey) patch[`bad/${numberKey}`] = {at:stamp,by:byName,reason:outcome};
    const button = logForm.querySelector('[type="submit"]');
    button.disabled = true;
    try{
      await patchContact(student, patch);
      closeOverlays();
      render();
      await audit(`Logged contact — ${student.name} (${via}: ${outcome})`, student, 'Contact note text not logged');
      showMessage('Contact logged.', 'success');
    }catch(error){
      showMessage(`Could not save contact log: ${error && error.message || error}`, 'error');
    }finally{ button.disabled = false; }
  });

  if(hasCachedContacts()){
    populateGrades();
    render();
  }
  await load();
}
