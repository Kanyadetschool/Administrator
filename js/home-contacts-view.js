const CONTACTS_PATH = 'enrollmentProfiles';
const CONTACT_PROFILE_FIELDS = {
  bc: 'homeContacts/birthCertificateNo',
  dob: 'dateOfBirth',
  home: 'homeContacts/homePhone',
  fn: 'homeContacts/fatherName',
  fid: 'homeContacts/fatherIdNo',
  fp: 'homeContacts/fatherPhone',
  mn: 'homeContacts/motherName',
  mid: 'homeContacts/motherIdNo',
  mp: 'homeContacts/motherPhone',
  gn: 'guardianName',
  gid: 'homeContacts/guardianIdNo',
  gp: 'guardianPhone',
  primary: 'homeContacts/primary',
  preferredMethod: 'homeContacts/preferredMethod',
  preferredTime: 'homeContacts/preferredTime',
  note: 'homeContacts/note'
};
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

function studentCertificateCandidates(name, grade){
  const cleanName = String(name || '').trim();
  if(!cleanName) return [];
  const base = `./Report-Cards/student_pdf/${encodeURIComponent(String(grade || '').trim())}/${encodeURIComponent(cleanName)}`;
  return [`${base}.pdf`, `${base}.PDF`];
}

function normaliseDob(value){
  const dob = String(value || '').trim();
  let year, month, day, match;
  if((match = dob.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))){
    year = Number(match[1]); month = Number(match[2]); day = Number(match[3]);
  }else if((match = dob.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2}|\d{4})$/))){
    day = Number(match[1]); month = Number(match[2]);
    year = match[3].length === 2 ? Number(match[3]) + (Number(match[3]) <= 39 ? 2000 : 1900) : Number(match[3]);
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
  return String(assessmentNo || '').trim().replace(/[.#$\/\[\]]/g, '_');
}

function legacyContactKey(assessmentNo){
  return String(assessmentNo || '').trim().replace(/[.#$\/\[\]\s]/g, '_');
}

function contactProfileView(profile, legacy){
  const old = legacy || {};
  const home = profile && profile.homeContacts || {};
  const value = (source, key, fallback) =>
    source && Object.prototype.hasOwnProperty.call(source, key) ? source[key] : fallback;
  return {
    ...old,
    ...(profile || {}),
    ...home,
    bc: value(home, 'birthCertificateNo', old.bc || ''),
    dob: value(profile, 'dateOfBirth', old.dob || ''),
    home: value(home, 'homePhone', old.home || ''),
    fn: value(home, 'fatherName', old.fn || ''),
    fid: value(home, 'fatherIdNo', old.fid || ''),
    fp: value(home, 'fatherPhone', old.fp || ''),
    mn: value(home, 'motherName', old.mn || ''),
    mid: value(home, 'motherIdNo', old.mid || ''),
    mp: value(home, 'motherPhone', old.mp || ''),
    gn: value(profile, 'guardianName', old.gn || ''),
    gid: value(home, 'guardianIdNo', old.gid || ''),
    gp: value(profile, 'guardianPhone', old.gp || ''),
    primary: value(home, 'primary', old.primary || ''),
    preferredMethod: value(home, 'preferredMethod', old.preferredMethod || ''),
    preferredTime: value(home, 'preferredTime', old.preferredTime || ''),
    note: value(home, 'note', old.note || ''),
    bad: value(home, 'bad', old.bad || {}),
    pickup: value(home, 'pickup', old.pickup || {}),
    verify: value(home, 'verify', old.verify || {}),
    changeHistory: value(home, 'changeHistory', old.changeHistory || {}),
    lastContact: value(home, 'lastContact', old.lastContact || {})
  };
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
      const source = student.biodata || student;
      roster.set(key, {
        key,
        assessmentNo,
        name: student.name || student['Official Student Name'] || 'Unnamed learner',
        grade,
        biodata: {
          gender: source.gender || source.Gender || '',
          dob: source.dob || source.DOB || source['Date of Birth'] || '',
          uli: source.uli || source.ULI || '',
          className: source.className || source.Class || '',
          birthCertificateNo: source.birthCertificateNo || source['Birth Certificate No'] || source['Birth Cert No'] || ''
        }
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
      .hc-native .hc-avatar.hc-avatar--zoom{cursor:zoom-in;transition:transform .15s ease,box-shadow .15s ease}
      .hc-native .hc-avatar.hc-avatar--zoom:hover,.hc-native .hc-avatar.hc-avatar--zoom:focus-visible{transform:scale(1.08);box-shadow:0 0 0 2px var(--blue,#2980b9);outline:none}
      .hc-native .hc-photo-box{position:fixed;inset:0;z-index:9500;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.82)}
      .hc-native .hc-photo-box.open{display:flex}
      .hc-native .hc-photo-card{position:relative;max-width:min(92vw,460px);width:100%;background:var(--surface,#fff);color:var(--text,#17324d);border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.5)}
      .hc-native .hc-photo-card img{display:block;width:100%;max-height:68vh;object-fit:contain;background:#111}
      .hc-native .hc-photo-info{padding:14px 18px 18px;display:grid;gap:6px}
      .hc-native .hc-photo-name{font-size:17px;font-weight:800}
      .hc-native .hc-photo-meta{display:flex;flex-wrap:wrap;gap:8px}
      .hc-native .hc-photo-meta span{padding:4px 10px;border-radius:999px;background:var(--surface2,#f4f6f8);border:1px solid var(--border,#d8dee8);font-size:12px;font-weight:700}
      .hc-native .hc-photo-close{position:absolute;top:8px;right:8px;width:34px;height:34px;border:0;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:20px;line-height:1;cursor:pointer}
      .hc-native .hc-muted{color:var(--text3)}
      .hc-native .hc-actions{white-space:nowrap;display:flex;gap:5px}
      .hc-native .hc-composer{display:grid;gap:8px;margin-top:12px}
      .hc-native .hc-composer textarea,.hc-native .hc-composer input{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);color:var(--text);font:inherit}
      .hc-native .hc-details{padding:14px;background:var(--surface2);border-radius:12px}
      .hc-native .hc-detail-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
      .hc-native .hc-card{padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
      .hc-native .hc-pdf-overlay{z-index:9300;padding:0;align-items:stretch;justify-content:stretch;background:rgba(0,0,0,.68)}
      .hc-native .hc-pdf-viewer{position:relative;width:100%;height:100%;display:flex;flex-direction:column;background:var(--surface,#fff);overflow:hidden}
      .hc-native .hc-pdf-viewer-head{display:flex;align-items:center;gap:.7rem;padding:.65rem 1.1rem;flex-shrink:0;background:var(--navy,#17324d);border-bottom:1px solid rgba(255,255,255,.08);color:#fff}
      .hc-native .hc-pdf-viewer-head button{flex-shrink:0}
      .hc-native .hc-pdf-viewer-head button:not([data-hc-pdf-viewer-close]){width:26px;height:26px;border-radius:6px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#fff;cursor:pointer}
      .hc-native .hc-pdf-viewer-head select{color:#fff;background:rgba(255,255,255,.08)}
      .hc-native .hc-pdf-viewer-student-image{width:40px;height:40px;flex-shrink:0;object-fit:cover;border-radius:8px;border:2px solid rgba(255,255,255,.2);background:#fff}
      .hc-native .hc-pdf-viewer-tools{display:flex;align-items:center;gap:.45rem;flex-shrink:0;flex-wrap:wrap;background:var(--surface2,#f4f6f8);border-bottom:1px solid var(--border,#d8dee8);padding:.45rem 1rem}
      .hc-native .hc-pdf-viewer-tools button,.hc-native .hc-pdf-viewer-tools a{min-width:30px;height:30px;padding:0 7px;border-radius:6px;border:1px solid var(--border,#d8dee8);background:var(--surface,#fff);color:var(--navy,#17324d);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
      .hc-native .hc-pdf-viewer-tools span{font-size:.78rem;font-weight:700;color:var(--navy,#17324d);min-width:38px;text-align:center}
      .hc-native .hc-pdf-content{position:relative;flex:1;overflow:auto;background:#525659;display:flex;align-items:flex-start;justify-content:center;padding:1rem;min-height:0}
      .hc-native .hc-pdf-content canvas{display:none;box-shadow:0 4px 32px rgba(0,0,0,.5);border-radius:3px;margin:auto;transition:transform .18s cubic-bezier(.22,1,.36,1),opacity .12s ease;transform-origin:top center}
      .hc-native .hc-pdf-error{display:none;color:#fca5a5;font-size:.9rem;padding:2rem;text-align:center;max-width:600px;line-height:1.6}
      .hc-native .hc-pdf-error a{color:var(--gold,#d4af37);text-decoration:underline}
      .hc-native .hc-pdf-spinner{display:none;margin:.4rem;color:var(--navy-lt,#39618a)}
      .hc-native .hc-pdf-spinner svg{animation:hcPdfSpin .8s linear infinite}
      @keyframes hcPdfSpin{to{transform:rotate(360deg)}}
      @media(max-width:700px){.hc-native .hc-pdf-viewer-head{gap:.4rem;padding:.5rem}.hc-native .hc-pdf-viewer-head [data-hc-pdf-nav-grade]{max-width:80px}.hc-native .hc-pdf-viewer-tools{gap:.25rem;padding:.35rem;justify-content:center}}
      .hc-native .hc-pdf-browser-list{max-height:58vh;overflow:auto;padding:8px 18px 18px}
      .hc-native .hc-pdf-browser-item{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface);color:var(--text);text-align:left;cursor:pointer;margin-top:7px}
      .hc-native .hc-pdf-browser-item:hover{background:var(--surface2);border-color:var(--blue)}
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
          <button class="btn btn-outline btn-sm" type="button" data-hc-pdf-browser>📚 Browse certificates</button>
          <button class="btn btn-outline btn-sm" type="button" data-hc-pdf-rescan>🔄 Re-scan certificates</button>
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
          <select data-hc-cert-filter aria-label="Filter by birth certificate PDF">
            <option value="">All certificate statuses</option>
            <option value="with">Has certificate PDF</option>
            <option value="without">No certificate PDF</option>
          </select>
          <span class="hc-summary" data-hc-summary>Loading contacts…</span>
          <span class="hc-summary" data-hc-pdf-summary>Checking certificate PDFs…</span>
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
      <div class="card hc-table-wrap" data-hc-list><div class="empty-state"><div class="es-icon">⏳</div><div class="es-sub">Reading enrollment profiles…</div></div></div>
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
      <div class="hc-overlay" data-hc-pdf-browser role="dialog" aria-modal="true" aria-labelledby="hc-pdf-browser-title">
        <div class="hc-dialog">
          <div class="hc-dialog-head">
            <h3 id="hc-pdf-browser-title">📚 Birth certificate PDFs</h3>
            <button class="btn btn-outline btn-sm" type="button" data-hc-pdf-browser-close aria-label="Close">✕</button>
          </div>
          <div class="hc-toolbar" style="padding:14px 18px 0">
            <input type="search" data-hc-pdf-search placeholder="Search learner or assessment number" aria-label="Search certificate PDFs">
            <select data-hc-pdf-grade aria-label="Filter certificate PDFs by grade"><option value="">All assigned grades</option></select>
            <span class="hc-muted" data-hc-pdf-browser-count></span>
          </div>
          <div class="hc-pdf-browser-list" data-hc-pdf-browser-list></div>
        </div>
      </div>
      <div class="hc-overlay hc-pdf-overlay" data-hc-pdf-viewer role="dialog" aria-modal="true" aria-labelledby="hc-pdf-viewer-title" tabindex="-1">
        <div class="hc-pdf-viewer">
          <div class="hc-pdf-viewer-head">
            <img data-hc-pdf-student-image class="hc-pdf-viewer-student-image" src="./student_images/default.jpg" alt="">
            <div style="min-width:0;flex-shrink:1">
              <div data-hc-pdf-viewer-title id="hc-pdf-viewer-title" style="font-size:.95rem;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Birth Certificate</div>
              <div style="display:flex;align-items:center;gap:.4rem;margin-top:.1rem">
                <span style="font-size:.67rem;color:rgba(255,255,255,.55)">Birth Certificate</span>
                <span style="font-size:.67rem;color:rgba(255,255,255,.3)">·</span>
                <span data-hc-pdf-viewer-grade style="font-size:.67rem;font-weight:700;color:var(--gold,#d4af37)"></span>
              </div>
            </div>
            <div style="width:1px;height:28px;background:rgba(255,255,255,.12);flex-shrink:0"></div>
            <select data-hc-pdf-nav-grade aria-label="Filter certificate navigation by grade" style="padding:.28rem .5rem;border:1px solid rgba(255,255,255,.18);border-radius:6px;font-size:.74rem;background:rgba(255,255,255,.08);color:#fff;max-width:110px">
              <option value="">All grades</option>
            </select>
            <button type="button" data-hc-pdf-nav-prev title="Previous student" aria-label="Previous student">‹</button>
            <span data-hc-pdf-nav-counter style="font-size:.72rem;font-weight:700;color:rgba(255,255,255,.7);white-space:nowrap;min-width:38px;text-align:center">—/—</span>
            <button type="button" data-hc-pdf-nav-next title="Next student" aria-label="Next student">›</button>
            <div style="flex:1"></div>
            <button type="button" data-hc-pdf-viewer-close title="Close PDF viewer" aria-label="Close PDF viewer" style="width:32px;height:32px;border-radius:50%;background:var(--red,#c62828);color:#fff;border:0;cursor:pointer">✕</button>
          </div>
          <div class="hc-pdf-viewer-tools" aria-label="PDF controls">
            <button type="button" data-hc-pdf-page-prev title="Previous page" aria-label="Previous page">‹</button>
            <span data-hc-pdf-page-info>— / —</span>
            <button type="button" data-hc-pdf-page-next title="Next page" aria-label="Next page">›</button>
            <span style="width:1px;height:22px;background:var(--border,#d8dee8)"></span>
            <button type="button" data-hc-pdf-rotate-ccw title="Rotate counter-clockwise" aria-label="Rotate counter-clockwise">↶</button>
            <button type="button" data-hc-pdf-rotate-cw title="Rotate clockwise" aria-label="Rotate clockwise">↷</button>
            <span data-hc-pdf-rotation>0°</span>
            <a data-hc-pdf-download download title="Download PDF" aria-label="Download PDF">⬇</a>
            <span class="hc-pdf-spinner" data-hc-pdf-spinner aria-label="Loading PDF">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83-2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
            </span>
            <span style="width:1px;height:22px;background:var(--border,#d8dee8)"></span>
            <button type="button" data-hc-pdf-zoom-out title="Zoom out (-)" aria-label="Zoom out">−</button>
            <span data-hc-pdf-zoom-level>100%</span>
            <button type="button" data-hc-pdf-zoom-in title="Zoom in (+)" aria-label="Zoom in">+</button>
            <button type="button" data-hc-pdf-zoom-reset title="Fit page (0)" aria-label="Fit page">FIT</button>
          </div>
          <div class="hc-pdf-content" data-hc-pdf-content>
            <canvas data-hc-pdf-canvas aria-label="PDF page"></canvas>
            <div class="hc-pdf-error" data-hc-pdf-error role="alert"></div>
          </div>
        </div>
      </div>
    </div>`;

  const root = area.querySelector('.hc-native');
  const list = root.querySelector('[data-hc-list]');
  const search = root.querySelector('[data-hc-search]');
  const gradeSelect = root.querySelector('[data-hc-grade]');
  const dobFilter = root.querySelector('[data-hc-dob-filter]');
  const certificateFilter = root.querySelector('[data-hc-cert-filter]');
  const summary = root.querySelector('[data-hc-summary]');
  const certificateSummary = root.querySelector('[data-hc-pdf-summary]');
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
  const pdfBrowserOverlay = root.querySelector('[data-hc-pdf-browser]');
  const pdfBrowserSearch = root.querySelector('[data-hc-pdf-search]');
  const pdfBrowserGrade = root.querySelector('[data-hc-pdf-grade]');
  const pdfBrowserCount = root.querySelector('[data-hc-pdf-browser-count]');
  const pdfBrowserList = root.querySelector('[data-hc-pdf-browser-list]');
  const pdfViewerOverlay = root.querySelector('[data-hc-pdf-viewer]');
  const pdfViewerTitle = root.querySelector('[data-hc-pdf-viewer-title]');
  const pdfViewerGrade = root.querySelector('[data-hc-pdf-viewer-grade]');
  const pdfViewerImage = root.querySelector('[data-hc-pdf-student-image]');
  const pdfNavGrade = root.querySelector('[data-hc-pdf-nav-grade]');
  const pdfNavPrev = root.querySelector('[data-hc-pdf-nav-prev]');
  const pdfNavNext = root.querySelector('[data-hc-pdf-nav-next]');
  const pdfNavCounter = root.querySelector('[data-hc-pdf-nav-counter]');
  const pdfPagePrev = root.querySelector('[data-hc-pdf-page-prev]');
  const pdfPageNext = root.querySelector('[data-hc-pdf-page-next]');
  const pdfPageInfo = root.querySelector('[data-hc-pdf-page-info]');
  const pdfRotateCcw = root.querySelector('[data-hc-pdf-rotate-ccw]');
  const pdfRotateCw = root.querySelector('[data-hc-pdf-rotate-cw]');
  const pdfRotation = root.querySelector('[data-hc-pdf-rotation]');
  const pdfZoomOut = root.querySelector('[data-hc-pdf-zoom-out]');
  const pdfZoomIn = root.querySelector('[data-hc-pdf-zoom-in]');
  const pdfZoomReset = root.querySelector('[data-hc-pdf-zoom-reset]');
  const pdfZoomLevel = root.querySelector('[data-hc-pdf-zoom-level]');
  const pdfCanvas = root.querySelector('[data-hc-pdf-canvas]');
  const pdfContent = root.querySelector('[data-hc-pdf-content]');
  const pdfError = root.querySelector('[data-hc-pdf-error]');
  const pdfSpinner = root.querySelector('[data-hc-pdf-spinner]');
  const pdfViewerDownload = root.querySelector('[data-hc-pdf-download]');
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
  const birthCertCache = new Map();
  const birthCertPending = new Map();
  const photoPending = new Set();
  const pdfScan = {scanning:false, scanned:0, total:roster.size};
  let viewerPdfDoc = null;
  let viewerRenderTask = null;
  let viewerCurrentPage = 1;
  let viewerRotation = 0;
  let viewerRendering = false;
  let viewerBlobUrl = null;
  let viewerZoom = 1;
  let viewerLoadToken = 0;
  let viewerCurrentStudent = null;
  const viewerZoomStep = 0.2;
  const viewerMinZoom = 0.3;
  const viewerMaxZoom = 4;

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
    const now = Date.now();
    const current = contacts[student.key] || {};
    const updates = {
      [`${CONTACTS_PATH}/${student.key}/updatedAt`]: now,
      [`${CONTACTS_PATH}/${student.key}/updatedBy`]: user && user.uid || '',
      [`${CONTACTS_PATH}/${student.key}/updatedByName`]: byName,
      [`${CONTACTS_PATH}/${student.key}/updatedByUid`]: user && user.uid || '',
      [`${CONTACTS_PATH}/${student.key}/createdAt`]: current.createdAt || now
    };
    Object.entries(patch).forEach(([path, value]) => {
      const [field, ...rest] = path.split('/');
      if(['createdAt','updatedAt','updatedBy','updatedByName','updatedByUid'].includes(field)) return;
      const target = CONTACT_PROFILE_FIELDS[field] || `homeContacts/${field}`;
      const dbPath = rest.length ? `${target}/${rest.join('/')}` : target;
      updates[`${CONTACTS_PATH}/${student.key}/${dbPath}`] = value;
    });
    await update(ref(db), updates);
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
    const certificateStatus = certificateFilter.value;
    return [...roster.values()].filter(student => {
      if(grade && student.grade !== grade) return false;
      const contact = contacts[student.key] || {};
      const hasDob = !!normaliseDob(contact.dob || student.biodata.dob);
      if(dobStatus === 'missing' && hasDob) return false;
      if(dobStatus === 'recorded' && !hasDob) return false;
      const certificate = birthCertCache.get(student.key);
      if(certificateStatus === 'with' && !(certificate && certificate.url)) return false;
      if(certificateStatus === 'without' && !(certificate && !certificate.url && !certificate.error)) return false;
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
    const idValue = item.key === 'home'
      ? contact.bc || student.biodata.birthCertificateNo || ''
      : contact[idKey] || '';
    const isShown = showingIds.has(student.key);
    const dobText = item.key === 'home' ? dateOfBirthText(contact.dob || student.biodata.dob) : '';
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

  function biodataCard(student){
    const contact = contacts[student.key] || {};
    const rawDob = contact.dob || student.biodata.dob;
    const dob = rawDob ? dateOfBirthText(rawDob) || String(rawDob) : '';
    const birthCertificateNo = contact.bc || student.biodata.birthCertificateNo;
    const fields = [
      ['Assessment No.', student.assessmentNo],
      ['Class', student.biodata.className],
      ['Gender', student.biodata.gender],
      ['Date of birth', dob],
      ['ULI', student.biodata.uli],
      ['Birth certificate no.', birthCertificateNo
        ? showingIds.has(student.key) ? birthCertificateNo : maskId(birthCertificateNo)
        : '']
    ];
    return `<div class="hc-card">
      <h4>🎓 Student biodata</h4>
      ${fields.map(([label, value]) => `<p><b>${esc(label)}:</b> ${value ? esc(value) : '<span class="hc-muted">Not recorded</span>'}</p>`).join('')}
    </div>`;
  }

  function birthCertificateCard(student){
    const result = birthCertCache.get(student.key);
    const pending = birthCertPending.has(student.key);
    const status = pending
      ? '<p class="hc-muted">Checking for certificate…</p>'
      : result && result.url
        ? `<p>Certificate PDF found.</p><div class="hc-btn-row"><button class="btn btn-outline btn-sm" type="button" data-hc-action="view-cert" data-student="${esc(student.key)}">📄 View PDF</button><a class="btn btn-outline btn-sm" href="${esc(result.url)}" download="${esc(student.name)}.pdf">⬇️ Download PDF</a></div>`
        : result && result.error
          ? `<p class="hc-status">Could not check the certificate: ${esc(result.error)}</p>`
          : '<p class="hc-muted">No certificate PDF found.</p>';
    const retry = !pending && (!result || result.error)
      ? `<button class="btn btn-outline btn-sm" type="button" data-hc-action="check-cert" data-student="${esc(student.key)}">${result && result.error ? 'Retry check' : 'Check again'}</button>`
      : '';
    return `<div class="hc-card">
      <h4>📑 Birth certificate PDF</h4>
      ${status}${retry}
    </div>`;
  }

  async function findBirthCertificate(student){
    let lastError = null;
    for(const url of studentCertificateCandidates(student.name, student.grade)){
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try{
        const response = await fetch(url, {method:'HEAD', cache:'no-store', signal:controller.signal});
        if(response.ok) return url;
      }catch(error){
        lastError = error;
      }finally{
        clearTimeout(timeout);
      }
    }
    if(lastError) throw lastError;
    return '';
  }

  function checkBirthCertificate(student, retry = false){
    if(birthCertPending.has(student.key)) return birthCertPending.get(student.key);
    if(!retry && birthCertCache.has(student.key)) return Promise.resolve(birthCertCache.get(student.key));
    const request = findBirthCertificate(student).then(url => {
      const result = {url};
      birthCertCache.set(student.key, result);
      return result;
    }).catch(error => {
      console.error(`Could not check birth certificate for ${student.name}:`, error);
      const result = {url:'', error:error && error.message || String(error)};
      birthCertCache.set(student.key, result);
      return result;
    }).finally(() => {
      birthCertPending.delete(student.key);
      if(root.isConnected && expanded.has(student.key)) render();
    });
    birthCertPending.set(student.key, request);
    return request;
  }

  function certificateStatus(student){
    if(birthCertPending.has(student.key)) return 'checking';
    const result = birthCertCache.get(student.key);
    if(!result) return 'unknown';
    if(result.error) return 'error';
    return result.url ? 'found' : 'missing';
  }

  function certificateStatusLabel(student){
    const status = certificateStatus(student);
    if(status === 'found') return '<span class="hc-chip">✓ PDF available</span>';
    if(status === 'missing') return '<span class="hc-muted">No PDF</span>';
    if(status === 'error') return '<span class="hc-status">Check failed</span>';
    return '<span class="hc-muted">Checking…</span>';
  }

  function updateViewerZoomBadge(){
    pdfZoomLevel.textContent = `${Math.round(viewerZoom * 100)}%`;
  }

  function updateViewerPageControls(){
    pdfPageInfo.textContent = viewerPdfDoc ? `${viewerCurrentPage} / ${viewerPdfDoc.numPages}` : '— / —';
    pdfPagePrev.disabled = !viewerPdfDoc || viewerCurrentPage <= 1 || viewerRendering;
    pdfPageNext.disabled = !viewerPdfDoc || viewerCurrentPage >= viewerPdfDoc.numPages || viewerRendering;
    pdfPagePrev.style.opacity = pdfPagePrev.disabled ? '.35' : '1';
    pdfPageNext.style.opacity = pdfPageNext.disabled ? '.35' : '1';
    [pdfRotateCcw,pdfRotateCw,pdfZoomOut,pdfZoomIn,pdfZoomReset].forEach(button => {
      button.disabled = !viewerPdfDoc || viewerRendering;
      button.style.opacity = button.disabled ? '.45' : '1';
    });
  }

  function computeViewerScale(viewport){
    const padding = 32;
    const availableWidth = Math.max(pdfContent.clientWidth - padding, 100);
    const availableHeight = Math.max(pdfContent.clientHeight - padding, 100);
    return Math.min(availableWidth / viewport.width, availableHeight / viewport.height, 3) * viewerZoom;
  }

  async function renderViewerPage(pageNumber){
    if(!viewerPdfDoc || viewerRendering) return;
    viewerRendering = true;
    const token = viewerLoadToken;
    pdfSpinner.style.display = 'inline-flex';
    pdfError.style.display = 'none';
    pdfCanvas.style.display = 'none';
    updateViewerPageControls();
    try{
      const page = await viewerPdfDoc.getPage(pageNumber);
      if(token !== viewerLoadToken) return;
      const rawViewport = page.getViewport({scale:1, rotation:viewerRotation});
      const scale = computeViewerScale(rawViewport);
      const viewport = page.getViewport({scale, rotation:viewerRotation});
      const devicePixelRatio = window.devicePixelRatio || 1;
      pdfCanvas.width = Math.floor(viewport.width * devicePixelRatio);
      pdfCanvas.height = Math.floor(viewport.height * devicePixelRatio);
      pdfCanvas.style.width = `${Math.floor(viewport.width)}px`;
      pdfCanvas.style.height = `${Math.floor(viewport.height)}px`;
      const context = pdfCanvas.getContext('2d');
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      context.clearRect(0, 0, viewport.width, viewport.height);
      viewerRenderTask = page.render({canvasContext:context, viewport});
      await viewerRenderTask.promise;
      if(token !== viewerLoadToken) return;
      viewerCurrentPage = pageNumber;
      pdfCanvas.style.display = 'block';
    }catch(error){
      if(token === viewerLoadToken && error.name !== 'RenderingCancelledException'){
        pdfError.textContent = `Could not render PDF page: ${error.message || error}`;
        pdfError.style.display = 'block';
      }
    }finally{
      if(token === viewerLoadToken){
        viewerRenderTask = null;
        viewerRendering = false;
        pdfSpinner.style.display = 'none';
        updateViewerPageControls();
      }
    }
  }

  function showViewerLoadError(url, error){
    pdfError.replaceChildren();
    const message = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = 'Could not load PDF';
    message.append(title, document.createElement('br'), document.createTextNode(error.message || String(error)));
    const directLink = document.createElement('a');
    directLink.href = url;
    directLink.target = '_blank';
    directLink.rel = 'noopener';
    directLink.textContent = 'Try opening directly ↗';
    directLink.style.display = 'inline-block';
    directLink.style.marginTop = '16px';
    pdfError.append(message, directLink);
    pdfError.style.display = 'block';
  }

  async function loadViewerPdf(url, student){
    const token = ++viewerLoadToken;
    if(viewerRenderTask){
      try{ viewerRenderTask.cancel(); }catch(error){ console.warn('Could not cancel previous PDF render:', error); }
      viewerRenderTask = null;
    }
    if(viewerBlobUrl){
      URL.revokeObjectURL(viewerBlobUrl);
      viewerBlobUrl = null;
    }
    viewerPdfDoc = null;
    viewerCurrentPage = 1;
    viewerRotation = 0;
    viewerZoom = 1;
    viewerRendering = false;
    updateViewerZoomBadge();
    pdfRotation.textContent = '0°';
    updateViewerPageControls();
    pdfCanvas.style.display = 'none';
    pdfError.style.display = 'none';
    pdfSpinner.style.display = 'inline-flex';
    pdfViewerDownload.href = url;
    pdfViewerDownload.download = `${student.name || 'birth_certificate'}.pdf`;
    try{
      if(!window.pdfjsLib) throw new Error('PDF.js library is not available');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const response = await fetch(url, {cache:'force-cache'});
      if(!response.ok) throw new Error(`HTTP ${response.status} — file not found`);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      if(token !== viewerLoadToken){
        URL.revokeObjectURL(blobUrl);
        return;
      }
      viewerBlobUrl = blobUrl;
      pdfViewerDownload.href = blobUrl;
      const loadingTask = window.pdfjsLib.getDocument({url:blobUrl});
      const documentProxy = await loadingTask.promise;
      if(token !== viewerLoadToken) return;
      viewerPdfDoc = documentProxy;
      requestAnimationFrame(() => renderViewerPage(1));
    }catch(error){
      if(token === viewerLoadToken) showViewerLoadError(url, error);
    }finally{
      if(token === viewerLoadToken) pdfSpinner.style.display = 'none';
    }
  }

  function certificateNavigationStudents(){
    const grade = pdfNavGrade.value;
    return [...roster.values()].filter(student => {
      const result = birthCertCache.get(student.key);
      return result && result.url && (!grade || student.grade === grade);
    }).sort((a,b) =>
      a.grade.localeCompare(b.grade, undefined, {numeric:true}) ||
      a.name.localeCompare(b.name)
    );
  }

  function refreshCertificateNavigation(){
    const available = [...roster.values()].filter(student => {
      const result = birthCertCache.get(student.key);
      return result && result.url;
    });
    const grades = [...new Set(available.map(student => student.grade))]
      .sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
    const currentGrade = pdfNavGrade.value;
    pdfNavGrade.innerHTML = '<option value="">All grades</option>' +
      grades.map(grade => `<option value="${esc(grade)}">${esc(grade)}</option>`).join('');
    if(grades.includes(currentGrade)) pdfNavGrade.value = currentGrade;
    const students = certificateNavigationStudents();
    const index = students.findIndex(student => viewerCurrentStudent && student.key === viewerCurrentStudent.key);
    pdfNavCounter.textContent = index >= 0 ? `${index + 1} / ${students.length}` : '— / —';
    pdfNavPrev.disabled = index <= 0;
    pdfNavNext.disabled = index < 0 || index >= students.length - 1;
    pdfNavPrev.style.opacity = pdfNavPrev.disabled ? '.35' : '1';
    pdfNavNext.style.opacity = pdfNavNext.disabled ? '.35' : '1';
  }

  function closeCertificateViewer(){
    pdfViewerOverlay.classList.remove('open');
    viewerLoadToken++;
    if(viewerRenderTask){
      try{ viewerRenderTask.cancel(); }catch(error){ console.warn('Could not cancel PDF render:', error); }
      viewerRenderTask = null;
    }
    if(viewerBlobUrl){
      URL.revokeObjectURL(viewerBlobUrl);
      viewerBlobUrl = null;
    }
    viewerPdfDoc = null;
    viewerRendering = false;
    viewerCurrentStudent = null;
    viewerCurrentPage = 1;
    viewerRotation = 0;
    viewerZoom = 1;
    pdfCanvas.style.display = 'none';
    pdfError.style.display = 'none';
    pdfSpinner.style.display = 'none';
    pdfRotation.textContent = '0°';
    updateViewerZoomBadge();
    pdfViewerDownload.removeAttribute('href');
    updateViewerPageControls();
  }

  function openCertificateViewer(student){
    const result = birthCertCache.get(student.key);
    if(!result || !result.url) return;
    viewerCurrentStudent = student;
    if(pdfNavGrade.value && pdfNavGrade.value !== student.grade) pdfNavGrade.value = '';
    pdfViewerTitle.textContent = student.name;
    pdfViewerGrade.textContent = student.grade;
    pdfViewerImage.src = './Report-Cards/student_images/default.jpg';
    pdfViewerImage.alt = `${student.name} photo`;
    pdfViewerImage.onerror = () => {
      pdfViewerImage.onerror = null;
      pdfViewerImage.src = './Report-Cards/student_images/default.jpg';
    };
    if(loadPhoto){
      Promise.resolve(loadPhoto(student.name, student.grade)).then(src => {
        if(src && viewerCurrentStudent && viewerCurrentStudent.key === student.key){
          pdfViewerImage.src = src;
        }
      }).catch(error => console.warn(`Could not load photo for ${student.name}:`, error));
    }
    refreshCertificateNavigation();
    pdfViewerOverlay.classList.add('open');
    pdfViewerOverlay.focus();
    requestAnimationFrame(() => loadViewerPdf(result.url, student));
  }

  function moveCertificateViewer(direction){
    const students = certificateNavigationStudents();
    const index = students.findIndex(student => viewerCurrentStudent && student.key === viewerCurrentStudent.key);
    const next = students[index + direction];
    if(next) openCertificateViewer(next);
  }

  function filteredCertificateStudents(){
    const term = pdfBrowserSearch.value.trim().toLowerCase();
    const grade = pdfBrowserGrade.value;
    return [...roster.values()].filter(student => {
      const result = birthCertCache.get(student.key);
      if(!result || !result.url) return false;
      if(grade && student.grade !== grade) return false;
      const haystack = `${student.name} ${student.assessmentNo} ${student.grade}`.toLowerCase();
      return !term || haystack.includes(term);
    }).sort((a,b) => a.name.localeCompare(b.name));
  }

  function renderCertificateBrowser(){
    const students = filteredCertificateStudents();
    const found = [...roster.values()].filter(student => {
      const result = birthCertCache.get(student.key);
      return result && result.url;
    }).length;
    pdfBrowserCount.textContent = pdfScan.scanning
      ? `${students.length} shown · ${found} found · scanning ${pdfScan.scanned}/${pdfScan.total}`
      : `${students.length} shown · ${found} of ${roster.size} learners have PDFs`;
    pdfBrowserList.innerHTML = students.length
      ? students.map(student => `<button class="hc-pdf-browser-item" type="button" data-hc-pdf-open="${esc(student.key)}">
          <span><b>${esc(student.name)}</b><br><span class="hc-muted">${esc(student.grade)} · ${esc(student.assessmentNo)}</span></span>
          <span class="hc-chip">📄 View PDF</span>
        </button>`).join('')
      : `<div class="hc-muted" style="padding:18px 4px">${pdfScan.scanning ? 'Scanning for matching certificates…' : 'No certificate PDFs match these filters.'}</div>`;
  }

  async function scanBirthCertificates(refresh = false){
    if(pdfScan.scanning) return;
    const students = [...roster.values()];
    if(refresh) birthCertCache.clear();
    pdfScan.scanning = true;
    pdfScan.scanned = 0;
    pdfScan.total = students.length;
    render();
    const batchSize = 40;
    for(let start = 0; start < students.length; start += batchSize){
      const batch = students.slice(start, start + batchSize);
      await Promise.all(batch.map(async student => {
        const cached = birthCertCache.get(student.key);
        if(!refresh && cached && !cached.error){
          pdfScan.scanned++;
          return;
        }
        await checkBirthCertificate(student, refresh);
        pdfScan.scanned++;
      }));
      if(!root.isConnected){
        pdfScan.scanning = false;
        return;
      }
      render();
      renderCertificateBrowser();
      refreshCertificateNavigation();
    }
    pdfScan.scanning = false;
    render();
    renderCertificateBrowser();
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
        ${biodataCard(student)}
        ${birthCertificateCard(student)}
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
      return (!query || haystack.includes(query)) && !normaliseDob(contact.dob || student.biodata.dob);
    }).length;
    const complete = [...roster.values()].filter(student =>
      phoneList(contacts[student.key] || {}).some(item => !item.bad)
    ).length;
    const certificateCounts = [...roster.values()].reduce((counts, student) => {
      const status = certificateStatus(student);
      if(status === 'found') counts.found++;
      else if(status === 'missing') counts.missing++;
      else if(status === 'error') counts.errors++;
      else counts.pending++;
      return counts;
    }, {found:0,missing:0,errors:0,pending:0});
    const dueCount = rows.filter(student => isContactConfirmationDue(contacts[student.key] || {})).length;
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    if(currentPage > pageCount) currentPage = pageCount;
    const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    summary.textContent = `${rows.length} matching · ${missingDobCount} missing date of birth · ${complete} of ${roster.size} learners have a reachable number · ${dueCount} confirmations due`;
    certificateSummary.textContent = pdfScan.scanning
      ? `Certificates: ${certificateCounts.found} found · scanning ${pdfScan.scanned}/${pdfScan.total}`
      : `Certificates: ${certificateCounts.found} found · ${certificateCounts.missing} missing${certificateCounts.errors ? ` · ${certificateCounts.errors} check failed` : ''}`;
    if(pdfBrowserOverlay.classList.contains('open')) renderCertificateBrowser();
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
    list.innerHTML = `<table><thead><tr><th>Learner</th><th>Grade</th><th>ULI</th><th>Birth certificate</th><th>Primary contact</th><th>Pick-up</th><th>Last contact</th><th>Actions</th></tr></thead><tbody>${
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
            <div class="hc-avatar" data-hc-avatar="${esc(student.key)}" role="button" tabindex="0" aria-label="View ${esc(student.name)} photo">${esc(learnerInitials(student.name))}</div>
            <div><div class="hc-student">${esc(student.name)}${normaliseDob((contacts[student.key] || {}).dob || student.biodata.dob) ? '' : ' <span class="hc-status">⚠️ Missing DOB</span>'}</div><span class="hc-muted">${esc(student.assessmentNo)}</span></div>
          </div></td>
          <td>${esc(student.grade)}</td>
          <td>${esc(student.biodata.uli || '—')}</td>
          <td>${certificateStatusLabel(student)}</td>
          <td>${primaryHtml}</td>
          <td>${pickup.length ? `<span class="hc-chip">🚸 ${pickup.length} authorised</span>` : '<span class="hc-muted">None</span>'}</td>
          <td>${last && last.at ? `${esc(new Date(last.at).toLocaleDateString())} · ${esc(last.via || '')}` : '<span class="hc-muted">Not contacted</span>'}</td>
          <td class="hc-actions">
            <button class="btn btn-outline btn-sm" type="button" data-hc-action="toggle" data-student="${esc(student.key)}">${open ? '▴ Details' : '▾ Details'}</button>
          </td>
        </tr>${open ? `<tr><td colspan="8">${detailsHtml(student)}</td></tr>` : ''}`;
      }).join('')
    }</tbody></table>`;
    pageRows.forEach(student => {
      if(expanded.has(student.key) && !birthCertCache.has(student.key)){
        checkBirthCertificate(student);
      }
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
    avatar.classList.add('hc-avatar--zoom');
    avatar.dataset.hcPhotoSrc = src;
  }

  const photoBox = document.createElement('div');
  photoBox.className = 'hc-photo-box';
  photoBox.setAttribute('role', 'dialog');
  photoBox.setAttribute('aria-modal', 'true');
  photoBox.innerHTML = `<div class="hc-photo-card">
    <button type="button" class="hc-photo-close" aria-label="Close photo">×</button>
    <img data-hc-photo-img alt="">
    <div class="hc-photo-info"><div class="hc-photo-name" data-hc-photo-name></div><div class="hc-photo-meta" data-hc-photo-meta></div></div>
  </div>`;
  root.appendChild(photoBox);
  const photoBoxImg = photoBox.querySelector('[data-hc-photo-img]');
  const photoBoxName = photoBox.querySelector('[data-hc-photo-name]');
  const photoBoxMeta = photoBox.querySelector('[data-hc-photo-meta]');

  function closeLearnerPhoto(){
    photoBox.classList.remove('open');
    photoBoxImg.removeAttribute('src');
  }

  function openLearnerPhoto(student, src){
    const contact = contacts[student.key] || {};
    const age = learnerAge(contact.dob || student.biodata.dob);
    const ageText = age ? `${age.years} yrs${age.months ? ` ${age.months} mths` : ''}` : 'Age not recorded';
    photoBoxImg.src = src || './Report-Cards/student_images/default.jpg';
    photoBoxImg.alt = `${student.name} photo`;
    photoBoxImg.onerror = () => {
      photoBoxImg.onerror = null;
      photoBoxImg.src = './Report-Cards/student_images/default.jpg';
    };
    photoBoxName.textContent = student.name;
    photoBoxMeta.innerHTML = `<span>🎓 ${esc(student.grade || student.biodata.className || 'Class not set')}</span><span>🎂 ${esc(ageText)}</span>`;
    photoBox.classList.add('open');
    photoBox.querySelector('.hc-photo-close').focus();
  }

  photoBox.addEventListener('click', event => {
    if(event.target === photoBox || event.target.closest('.hc-photo-close')) closeLearnerPhoto();
  });
  document.addEventListener('keydown', event => {
    if(event.key === 'Escape' && photoBox.classList.contains('open')) closeLearnerPhoto();
  });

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
    const selectedPdfGrade = pdfBrowserGrade.value;
    gradeSelect.innerHTML = '<option value="">All assigned grades</option>' +
      grades.map(grade => `<option value="${esc(grade)}">${esc(grade)}</option>`).join('');
    pdfBrowserGrade.innerHTML = '<option value="">All assigned grades</option>' +
      grades.map(grade => `<option value="${esc(grade)}">${esc(grade)}</option>`).join('');
    if(grades.includes(selectedGrade)) gradeSelect.value = selectedGrade;
    if(grades.includes(selectedPdfGrade)) pdfBrowserGrade.value = selectedPdfGrade;
  }

  async function load(){
    if(!hasCachedContacts()){
      list.innerHTML = '<div class="empty-state"><div class="es-icon">⏳</div><div class="es-sub">Reading enrollment profiles…</div></div>';
    }
    const mutationVersionAtStart = contactMutationVersion;
    try{
      let profileRecords = {};
      let legacyRecords = {};
      if(admin){
        const [profileSnapshot, legacySnapshot] = await Promise.all([
          get(ref(db, CONTACTS_PATH)),
          get(ref(db, 'studentContacts'))
        ]);
        profileRecords = profileSnapshot.exists() ? profileSnapshot.val() || {} : {};
        const storedLegacy = legacySnapshot.exists() ? legacySnapshot.val() || {} : {};
        [...roster.values()].forEach(student => {
          const legacy = storedLegacy[legacyContactKey(student.assessmentNo)];
          if(legacy) legacyRecords[student.key] = legacy;
        });
      }else{
        const studentsToRead = [...roster.values()];
        const workers = Array.from({length:Math.min(12, studentsToRead.length)}, async () => {
          while(studentsToRead.length){
            const student = studentsToRead.shift();
            const [profileSnapshot, legacySnapshot] = await Promise.all([
              get(ref(db, `${CONTACTS_PATH}/${student.key}`)),
              get(ref(db, `studentContacts/${legacyContactKey(student.assessmentNo)}`))
            ]);
            if(profileSnapshot.exists()) profileRecords[student.key] = profileSnapshot.val() || {};
            if(legacySnapshot.exists()) legacyRecords[student.key] = legacySnapshot.val() || {};
          }
        });
        await Promise.all(workers);
      }
      if(mutationVersionAtStart !== contactMutationVersion){
        if(root.isConnected) setTimeout(load, 0);
        return;
      }
      const contactKeys = new Set([...Object.keys(profileRecords), ...Object.keys(legacyRecords)]);
      contacts = Object.fromEntries([...contactKeys].map(key => [
        key,
        contactProfileView(profileRecords[key], legacyRecords[key])
      ]));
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
      list.innerHTML = `<div class="empty-state"><div class="es-icon">⚠️</div><div class="es-title">Could not load contacts</div><div class="es-sub">${esc(error && error.message || error)}<br>Check the enrollmentProfiles database rule and try Refresh.</div></div>`;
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

  let pdfSchoolLogoPromise = null;

  function pdfSchoolLogoDataUrl(){
    if(pdfSchoolLogoPromise) return pdfSchoolLogoPromise;
    pdfSchoolLogoPromise = new Promise(resolve => {
      const image = new Image();
      image.onload = () => {
        try{
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          if(!context){ resolve(null); return; }
          context.drawImage(image, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        }catch(error){
          console.warn('Could not prepare school logo for Home Contacts PDF:', error);
          resolve(null);
        }
      };
      image.onerror = () => resolve(null);
      image.src = './images/logo.png';
    });
    return pdfSchoolLogoPromise;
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

  // ── Home Contacts PDF: same look as the Admission Receipt (navy/teal/gold
  // decor, grey info panel, navy table header, summary panel, signature + QR
  // footer), laid out landscape because the contacts table is wide.
  const HCPDF_NAVY = [14,63,95], HCPDF_TEAL = [14,154,135], HCPDF_GOLD = [244,180,26], HCPDF_ORANGE = [237,125,36];
  let pdfQrPromise = null;
  function pdfLoadQr(){
    if(typeof window.qrcode === 'function') return Promise.resolve(true);
    if(pdfQrPromise) return pdfQrPromise;
    pdfQrPromise = new Promise(resolve => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
      script.onload = () => resolve(typeof window.qrcode === 'function');
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
    return pdfQrPromise;
  }
  function pdfDrawQr(doc, text, x, y, size){
    if(typeof window.qrcode !== 'function') return false;
    try{
      const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
      const n = qr.getModuleCount(), cell = size / n;
      doc.setFillColor(0,0,0);
      for(let r = 0; r < n; r++) for(let c = 0; c < n; c++){
        if(qr.isDark(r, c)) doc.rect(x + c * cell, y + r * cell, cell + 0.03, cell + 0.03, 'F');
      }
      return true;
    }catch(error){ return false; }
  }
  // Edge decor, kept inside the 12 mm side margins so it never touches the table.
  function pdfDrawDecor(doc, pageWidth, pageHeight, firstPage){
    const poly = (pts, style) => {
      const rel = [];
      for(let i = 1; i < pts.length; i++) rel.push([pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]]);
      doc.lines(rel, pts[0][0], pts[0][1], [1,1], style, style !== 'S');
    };
    const W = pageWidth, H = pageHeight;
    doc.setFillColor(232,235,238);
    poly([[W,22],[W-9,31],[W-9,47],[W,55]], 'F');
    poly([[0,H-62],[6,H-52],[0,H-42]], 'F');
    doc.setFillColor(...HCPDF_NAVY);
    doc.rect(0, 0, 9, 9, 'F');
    poly([[W/2-20,0],[W/2+30,0],[W/2+26,3.4],[W/2-16,3.4]], 'F');
    poly([[0,62],[4,62],[7,73],[4,84],[0,84]], 'F');
    doc.rect(W-8, 60, 8, 7, 'F');
    doc.rect(W-8, H-52, 8, 8, 'F');
    doc.setFillColor(...HCPDF_TEAL);
    poly([[0,H-18],[9,H-9],[0,H]], 'F');
    poly([[W-16,H],[W,H-7],[W,H]], 'F');
    doc.setFillColor(...HCPDF_GOLD);
    doc.rect(W-10, 70, 10, 9, 'F');
    doc.rect(0, 152, 9, 9, 'F');
    doc.setFillColor(...HCPDF_ORANGE);
    doc.rect(W/2-26, 1.2, 2.6, 2.6, 'F');
    doc.rect(W-5, H-26, 3, 3, 'F');
    doc.setFillColor(...HCPDF_GOLD); doc.circle(4, 100, 2.6, 'F'); doc.circle(W-4, 90, 1.8, 'F');
    doc.setFillColor(...HCPDF_ORANGE); doc.circle(7, 108, 1.2, 'F');
    doc.setFillColor(...HCPDF_NAVY);
    for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++) doc.circle(2.5 + i * 2.2, 14 + j * 2.2, 0.28, 'F');
    for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++) doc.circle(W - 11 + i * 2.2, 100 + j * 2.2, 0.28, 'F');
    doc.setDrawColor(...HCPDF_TEAL); doc.setLineWidth(0.3);
    if(firstPage) poly([[W-47,16],[W-42,9],[W-32,9],[W-27,16],[W-32,23],[W-42,23],[W-47,16]], 'S');
    doc.setDrawColor(...HCPDF_GOLD); doc.setLineWidth(0.25);
    doc.line(1.5, 40, 9, 32); doc.line(W-8, 118, W-1, 110);
    doc.rect(10, H-9, 11, 5, 'S');
    doc.setFillColor(0,0,0);
    [7,5,6.5,3.6,6,2.8,5.5,7,4.2,6,2.4,6.5,5,7,3.2,6,4.6,7,2.8,5.5,6.5,3.6,7,5].forEach((w, i) => doc.rect(2.5, 92 + i * 2.2, w, 1.3, 'F'));
  }

  async function downloadPdf(){
    const rows = selectedRows().sort((a,b) =>
      a.grade.localeCompare(b.grade, undefined, {numeric:true}) ||
      a.name.localeCompare(b.name)
    );
    const filterState = {
      grade: gradeSelect.value,
      search: search.value.trim().replace(/\s+/g, ' '),
      dob: dobFilter.value,
      certificate: certificateFilter.value
    };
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
      const schoolLogo = await pdfSchoolLogoDataUrl();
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
      await pdfLoadQr();
      const NAVY = HCPDF_NAVY, TEAL = HCPDF_TEAL;
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const dobFilterLabel = {
        missing: 'Missing date of birth',
        recorded: 'Date of birth recorded'
      }[filterState.dob] || 'All date-of-birth records';
      const certificateFilterLabel = {
        with: 'Has certificate PDF',
        without: 'No certificate PDF'
      }[filterState.certificate] || 'All certificate statuses';
      const searchTerm = filterState.search;
      const now = new Date();
      const dmy = now.toLocaleDateString('en-GB');
      const stamp = now.toLocaleString('en-GB', {day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
      const preparedBy = (user && (user.displayName || user.email)) || '';
      const reportRef = `HC-${now.toISOString().slice(0,10).replace(/-/g,'')}-${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}-${rows.length}`;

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
      // Summary figures (same data as the table, counted once)
      const summary = rows.reduce((acc, student) => {
        const contact = contacts[student.key] || {};
        const hasContact = [contact.fn, contact.fp, contact.mn, contact.mp, contact.gn, contact.gp, contact.home].some(Boolean);
        if(hasContact) acc.withContacts++; else acc.noContacts++;
        if(pickupList(contact).length) acc.withPickup++;
        if(contact.lastContact && contact.lastContact.at) acc.contacted++;
        return acc;
      }, {withContacts:0, noContacts:0, withPickup:0, contacted:0});

      // Per-page chrome: full header + info panel on page 1, compact header after.
      const infoTop = 40, infoHeight = 28;
      const firstTableY = infoTop + infoHeight + 14;
      const compactTop = 22;
      const drawChrome = pageNo => {
        pdfDrawDecor(doc, pageWidth, pageHeight, pageNo === 1);
        if(pageNo === 1){
          if(schoolLogo) doc.addImage(schoolLogo, 'PNG', 14, 5, 25, 25);
          doc.setFont('helvetica','bold'); doc.setTextColor(...NAVY); doc.setFontSize(18);
          doc.text('KANYADET PRI & JUNIOR SCHOOL', pageWidth / 2, 13, {align:'center'});
          doc.setFont('helvetica','normal'); doc.setTextColor(90,90,90); doc.setFontSize(9);
          doc.text('P O BOX 45 40139 AKALA, KENYA', pageWidth / 2, 19.5, {align:'center'});
          doc.setFont('helvetica','bold'); doc.setTextColor(...TEAL); doc.setFontSize(12.5);
          doc.text('HOME CONTACTS REPORT', pageWidth / 2, 27, {align:'center'});
          doc.setFont('helvetica','normal'); doc.setTextColor(110,110,110); doc.setFontSize(8);
          doc.text('| Generated: ' + dmy, pageWidth / 2, 32, {align:'center'});
          doc.setFillColor(...TEAL); doc.rect(14, 35, pageWidth - 28, 0.5, 'F');
          doc.setFillColor(...NAVY); doc.rect(14, 34.8, 40, 1, 'F');

          // information panel
          doc.setFillColor(239,239,239); doc.rect(14, infoTop, pageWidth - 28, infoHeight, 'F');
          doc.setFont('helvetica','bold'); doc.setTextColor(30,30,30); doc.setFontSize(9.5);
          doc.text('REPORT INFORMATION', 19, infoTop + 6.5);
          const infoRows = [
            [['Learners', String(rows.length)], ['Generated', stamp]],
            [['Grade', filterState.grade || (admin ? 'All grades' : 'All assigned grades')], ['Search', searchTerm || 'None']],
            [['Date of birth', dobFilterLabel], ['Birth certificate', certificateFilterLabel]]
          ];
          if(preparedBy) infoRows[0].push(['Prepared by', preparedBy]);
          doc.setFontSize(8.5); doc.setTextColor(40,40,40);
          infoRows.forEach((pair, r) => pair.forEach(([k, v], c) => {
            const x = c === 0 ? 19 : (c === 1 ? 118 : 205), y = infoTop + 13 + r * 5.6;
            doc.setFont('helvetica','normal'); doc.text(k + ': ', x, y);
            const w = doc.getTextWidth(k + ': ');
            doc.setFont('helvetica','bold');
            const room = (c === 0 ? 92 : (c === 1 ? 84 : 70)) - w;
            const line = doc.splitTextToSize(String(v), room)[0];
            doc.text(line, x + w, y);
          }));

          doc.setFont('helvetica','bold'); doc.setTextColor(30,30,30); doc.setFontSize(11);
          doc.text('LEARNER CONTACTS', 14, infoTop + infoHeight + 8);
          doc.setFontSize(8.5); doc.setTextColor(...TEAL);
          doc.text(`${rows.length} LEARNER${rows.length === 1 ? '' : 'S'}`, pageWidth - 14, infoTop + infoHeight + 8, {align:'right'});
        }else{
          if(schoolLogo) doc.addImage(schoolLogo, 'PNG', 14, 4, 12, 12);
          doc.setFont('helvetica','bold'); doc.setTextColor(...NAVY); doc.setFontSize(11);
          doc.text('KANYADET PRI & JUNIOR SCHOOL', pageWidth / 2, 10, {align:'center'});
          doc.setFont('helvetica','bold'); doc.setTextColor(...TEAL); doc.setFontSize(8.5);
          doc.text('HOME CONTACTS REPORT  (continued)', pageWidth / 2, 15, {align:'center'});
          doc.setFillColor(...TEAL); doc.rect(14, 18, pageWidth - 28, 0.4, 'F');
          doc.setFillColor(...NAVY); doc.rect(14, 17.8, 30, 0.8, 'F');
        }
      };

      doc.autoTable({
        head: [['#', 'Photo', 'Learner', 'Grade', 'Contacts (Father, Mother, Guardian, Home)', 'Authorised pick-up persons', 'Contact status']],
        body,
        theme: 'plain',
        startY: firstTableY,
        rowPageBreak: 'avoid',
        margin: {left:14, right:14, top:compactTop, bottom:16},
        styles: {
          fontSize:7,
          cellPadding:2.2,
          overflow:'linebreak',
          valign:'top',
          textColor:[80,80,80]
        },
        headStyles: {fillColor:NAVY, textColor:[255,255,255], fontStyle:'bold', fontSize:7.5, cellPadding:{top:3, bottom:3, left:2.2, right:2.2}},
        alternateRowStyles: {fillColor:[239,239,239]},
        columnStyles: {
          0:{cellWidth:8},
          1:{cellWidth:19, minCellHeight:19, halign:'center'},
          2:{cellWidth:43},
          3:{cellWidth:18},
          4:{cellWidth:75},
          5:{cellWidth:57},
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
        didDrawPage: data => drawChrome(data.pageNumber)
      });

      // Closing block: summary panel, notes, signature + QR (own page if it will not fit)
      let y = doc.lastAutoTable.finalY + 8;
      if(y + 66 > pageHeight - 14){
        doc.addPage();
        drawChrome(doc.getNumberOfPages());
        y = compactTop + 6;
      }
      const sx = 14, sw = pageWidth - 28, sh = 24;
      doc.setFillColor(240,246,253); doc.setDrawColor(...NAVY); doc.setLineWidth(0.35);
      doc.rect(sx, y, sw, sh, 'FD');
      doc.setFillColor(...TEAL); doc.rect(sx - 0.2, y, 1.6, sh, 'F');
      doc.setFont('helvetica','bold'); doc.setTextColor(...NAVY); doc.setFontSize(10);
      doc.text('CONTACT SUMMARY', sx + 6, y + 7);
      const pill = 'CONFIDENTIAL';
      doc.setFontSize(8.5);
      const pw = doc.getTextWidth(pill) + 8;
      doc.setFillColor(...HCPDF_ORANGE); doc.roundedRect(sx + sw - pw - 6, y + 3.2, pw, 6.4, 3.2, 3.2, 'F');
      doc.setTextColor(255,255,255); doc.text(pill, sx + sw - pw / 2 - 6, y + 7.6, {align:'center'});
      [
        ['Learners listed', rows.length],
        ['With contacts on file', summary.withContacts],
        ['No contacts recorded', summary.noContacts],
        ['Pick-up persons registered', summary.withPickup],
        ['Contact logged', summary.contacted]
      ].forEach(([label, value], k) => {
        const x = sx + 6 + k * ((sw - 12) / 5);
        doc.setFont('helvetica','bold'); doc.setTextColor(20,20,20); doc.setFontSize(14);
        doc.text(String(value), x, y + 17);
        doc.setFont('helvetica','normal'); doc.setTextColor(70,70,70); doc.setFontSize(7.5);
        doc.text(label, x, y + 21.5);
      });
      y += sh + 8;

      doc.setFont('helvetica','bold'); doc.setTextColor(30,30,30); doc.setFontSize(10);
      doc.text('IMPORTANT NOTES', sx, y);
      doc.setFont('helvetica','italic'); doc.setTextColor(52,73,150); doc.setFontSize(8.5);
      doc.text(doc.splitTextToSize('This report lists the contact details the school holds for the learners shown under the filters above. It is confidential and for authorised school use only; please do not share or post it publicly. Downloads of this report are recorded in the school audit log.', sw), sx, y + 5);
      y += 17;

      // signature + QR footer (same arrangement as the admission receipt)
      doc.setFont('helvetica','bold'); doc.setTextColor(0,0,0); doc.setFontSize(9);
      doc.text('Prepared by:', 14, y); doc.text('School Office:', 150, y);
      doc.setFont('helvetica','normal'); doc.setFontSize(2.6); doc.setTextColor(120,120,120);
      const micro = ('KANYADET PRIMARY ' + reportRef + ' ').repeat(3);
      doc.text(micro, 14, y + 3); doc.text(micro, 150, y + 3);
      doc.setFontSize(7.5); doc.setTextColor(0,0,0);
      doc.text('Signature & Date: ' + dmy, 14, y + 8);
      doc.text('Signature & Stamp', 150, y + 8);
      const qrSize = 22, qrX = pageWidth - 14 - qrSize - 4;
      pdfDrawQr(doc, 'KANYADET-HOME-CONTACTS|' + reportRef, qrX, y - 6, qrSize);
      doc.setFont('helvetica','bold'); doc.setTextColor(...NAVY); doc.setFontSize(6.5);
      doc.text(reportRef, qrX + qrSize / 2, y + qrSize - 3, {align:'center'});

      // footer on every page (page numbers need the final count)
      const totalPages = doc.getNumberOfPages();
      for(let page = 1; page <= totalPages; page++){
        doc.setPage(page);
        doc.setFont('helvetica','normal'); doc.setFontSize(7.5); doc.setTextColor(140,140,140);
        doc.text(`${SCHOOL_NAME}  |  CONFIDENTIAL — FOR AUTHORISED SCHOOL USE  |  Generated: ${dmy}`, pageWidth / 2, pageHeight - 5, {align:'center'});
        doc.text(`Page ${page} of ${totalPages}`, pageWidth - 14, pageHeight - 5, {align:'right'});
      }
      const gradeSlug = filterState.grade
        ? filterState.grade.toLowerCase().replace(/[^a-z0-9]+/g, '-')
        : 'all-grades';
      const dobSlug = filterState.dob || 'all-dob';
      const certificateSlug = filterState.certificate || 'all-certificates';
      const searchSlugValue = searchTerm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0,32);
      const searchSlug = searchTerm ? `-search-${searchSlugValue || 'query'}` : '';
      doc.save(`home-contacts-${gradeSlug}-${dobSlug}-${certificateSlug}${searchSlug}-${new Date().toISOString().slice(0,10)}.pdf`);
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
  certificateFilter.addEventListener('change', () => { currentPage = 1; render(); });
  pdfBrowserSearch.addEventListener('input', renderCertificateBrowser);
  pdfBrowserGrade.addEventListener('change', renderCertificateBrowser);
  root.querySelector('[data-hc-pdf-browser]').addEventListener('click', () => {
    pdfBrowserOverlay.classList.add('open');
    renderCertificateBrowser();
    pdfBrowserSearch.focus();
  });
  root.querySelector('[data-hc-pdf-rescan]').addEventListener('click', () => scanBirthCertificates(true));
  root.querySelector('[data-hc-pdf-browser-close]').addEventListener('click', () => pdfBrowserOverlay.classList.remove('open'));
  root.querySelector('[data-hc-pdf-viewer-close]').addEventListener('click', closeCertificateViewer);
  [pdfBrowserOverlay,pdfViewerOverlay].forEach(overlay => overlay.addEventListener('click', event => {
    if(event.target !== overlay) return;
    if(overlay === pdfViewerOverlay) closeCertificateViewer();
    else overlay.classList.remove('open');
  }));
  pdfNavGrade.addEventListener('change', () => {
    const students = certificateNavigationStudents();
    const currentIndex = students.findIndex(student => viewerCurrentStudent && student.key === viewerCurrentStudent.key);
    if(currentIndex < 0 && students.length) openCertificateViewer(students[0]);
    else refreshCertificateNavigation();
  });
  pdfNavPrev.addEventListener('click', () => moveCertificateViewer(-1));
  pdfNavNext.addEventListener('click', () => moveCertificateViewer(1));
  pdfPagePrev.addEventListener('click', () => {
    if(viewerPdfDoc && !viewerRendering && viewerCurrentPage > 1) renderViewerPage(viewerCurrentPage - 1);
  });
  pdfPageNext.addEventListener('click', () => {
    if(viewerPdfDoc && !viewerRendering && viewerCurrentPage < viewerPdfDoc.numPages) renderViewerPage(viewerCurrentPage + 1);
  });
  pdfRotateCcw.addEventListener('click', () => {
    if(!viewerPdfDoc || viewerRendering) return;
    viewerRotation = (viewerRotation + 270) % 360;
    pdfRotation.textContent = `${viewerRotation}°`;
    renderViewerPage(viewerCurrentPage);
  });
  pdfRotateCw.addEventListener('click', () => {
    if(!viewerPdfDoc || viewerRendering) return;
    viewerRotation = (viewerRotation + 90) % 360;
    pdfRotation.textContent = `${viewerRotation}°`;
    renderViewerPage(viewerCurrentPage);
  });
  pdfZoomIn.addEventListener('click', () => {
    if(!viewerPdfDoc || viewerRendering) return;
    viewerZoom = Math.min(viewerZoom + viewerZoomStep, viewerMaxZoom);
    updateViewerZoomBadge();
    renderViewerPage(viewerCurrentPage);
  });
  pdfZoomOut.addEventListener('click', () => {
    if(!viewerPdfDoc || viewerRendering) return;
    viewerZoom = Math.max(viewerZoom - viewerZoomStep, viewerMinZoom);
    updateViewerZoomBadge();
    renderViewerPage(viewerCurrentPage);
  });
  pdfZoomReset.addEventListener('click', () => {
    if(!viewerPdfDoc || viewerRendering) return;
    viewerZoom = 1;
    updateViewerZoomBadge();
    renderViewerPage(viewerCurrentPage);
  });
  pdfContent.addEventListener('wheel', event => {
    if((!event.ctrlKey && !event.metaKey) || !viewerPdfDoc || viewerRendering) return;
    event.preventDefault();
    viewerZoom = event.deltaY < 0
      ? Math.min(viewerZoom + viewerZoomStep * .5, viewerMaxZoom)
      : Math.max(viewerZoom - viewerZoomStep * .5, viewerMinZoom);
    updateViewerZoomBadge();
    renderViewerPage(viewerCurrentPage);
  }, {passive:false});
  pdfCanvas.addEventListener('dblclick', event => {
    if(!viewerPdfDoc || viewerRendering) return;
    const zoomLevels = [1,1.5,2,3];
    const currentLevel = viewerZoom;
    const oldRect = pdfCanvas.getBoundingClientRect();
    const contentRect = pdfContent.getBoundingClientRect();
    if(!oldRect.width || !oldRect.height) return;
    const fractionX = (event.clientX - oldRect.left) / oldRect.width;
    const fractionY = (event.clientY - oldRect.top) / oldRect.height;
    viewerZoom = zoomLevels.find(level => level > currentLevel + .05) || 1;
    updateViewerZoomBadge();
    renderViewerPage(viewerCurrentPage).then(() => {
      const newRect = pdfCanvas.getBoundingClientRect();
      const targetX = newRect.width * fractionX - pdfContent.clientWidth / 2;
      const targetY = newRect.height * fractionY - pdfContent.clientHeight / 2;
      pdfContent.scrollTo({
        left:Math.max(0, targetX + pdfContent.scrollLeft + (newRect.left - contentRect.left)),
        top:Math.max(0, targetY),
        behavior:'smooth'
      });
    });
  });
  root.addEventListener('keydown', event => {
    if(!pdfViewerOverlay.classList.contains('open') || ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement && document.activeElement.tagName)) return;
    if(event.key === 'ArrowLeft'){ event.preventDefault(); moveCertificateViewer(-1); }
    else if(event.key === 'ArrowRight'){ event.preventDefault(); moveCertificateViewer(1); }
    else if(event.key === '+' || (event.key === '=' && event.shiftKey)){
      if(viewerPdfDoc && !viewerRendering){ viewerZoom = Math.min(viewerZoom + viewerZoomStep, viewerMaxZoom); updateViewerZoomBadge(); renderViewerPage(viewerCurrentPage); }
    }else if(event.key === '-'){
      if(viewerPdfDoc && !viewerRendering){ viewerZoom = Math.max(viewerZoom - viewerZoomStep, viewerMinZoom); updateViewerZoomBadge(); renderViewerPage(viewerCurrentPage); }
    }else if(event.key === '0'){
      if(viewerPdfDoc && !viewerRendering){ viewerZoom = 1; updateViewerZoomBadge(); renderViewerPage(viewerCurrentPage); }
    }else if(event.key === 'Escape') closeCertificateViewer();
  });
  if(typeof ResizeObserver === 'function'){
    new ResizeObserver(() => {
      if(viewerPdfDoc && !viewerRendering && pdfViewerOverlay.classList.contains('open')) renderViewerPage(viewerCurrentPage);
    }).observe(pdfContent);
  }
  pdfBrowserList.addEventListener('click', event => {
    const button = event.target.closest('[data-hc-pdf-open]');
    if(!button) return;
    const student = roster.get(button.dataset.hcPdfOpen);
    if(!student) return;
    pdfBrowserOverlay.classList.remove('open');
    openCertificateViewer(student);
  });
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
    const photoAvatar = event.target.closest('[data-hc-avatar]');
    if(photoAvatar){
      const student = roster.get(photoAvatar.dataset.hcAvatar);
      if(student) openLearnerPhoto(student, photoAvatar.dataset.hcPhotoSrc || photoCache.get(student.key) || '');
      return;
    }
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
    }else if(action === 'check-cert'){
      birthCertCache.delete(student.key);
      checkBirthCertificate(student, true);
      render();
    }else if(action === 'view-cert'){
      openCertificateViewer(student);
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
    const photoAvatar = event.target.closest && event.target.closest('[data-hc-avatar]');
    if(photoAvatar && event.target === photoAvatar && (event.key === 'Enter' || event.key === ' ')){
      event.preventDefault();
      const student = roster.get(photoAvatar.dataset.hcAvatar);
      if(student) openLearnerPhoto(student, photoAvatar.dataset.hcPhotoSrc || photoCache.get(student.key) || '');
      return;
    }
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
  scanBirthCertificates();
}