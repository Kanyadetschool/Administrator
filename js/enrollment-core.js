/**
 * enrollment-core.js — the ONE definition of "who is a student".
 *
 * Pure functions (no DOM, no Firebase calls). Given the snapshot of the Results path
 * (which holds the enrollment registry under ENROLLMENT_NODE plus every score record),
 * enrollmentRows() returns one row per learner, deduplicated on enrollmentMatchKey
 * (so 2026/001 and 2026001 are one learner). Enrollment, the Results portal dashboard
 * and the Admin dashboard all count learners through this file, so they cannot drift apart.
 */

export const ENROLLMENT_NODE = '__enrollment_registry_v1__';

/* ── Grade from the latest exam record ───────────────────────────────────────
   Exam identities look like "Grade 4-2026-B2-End-Term 2". "Latest" uses the
   same ordering as the Results Portal (year -> cycle letter -> cycle number ->
   term). The learner's grade is simply the grade on that latest record; it is
   never moved up automatically. */


export function enrollmentAssessmentNo(record){
  return String(record && (
    record['Assessment No'] || record.AssessmentNo || record.assessmentNo || record.assessmentNumber || ''
  )).trim();
}

export function enrollmentKey(value){
  return encodeURIComponent(String(value || '').trim()).replace(/[.!'()*]/g, char =>
    '%' + char.charCodeAt(0).toString(16).toUpperCase()
  );
}

// Identity used to decide whether two Assessment Nos are the same learner:
// ignores case, "/", "-", dots and spaces, so 2026/001 and 2026001 match.
export function enrollmentMatchKey(value){
  const text = String(value || '').trim();
  return text.toLowerCase().replace(/[^a-z0-9]/g, '') || enrollmentKey(text);
}

export function examSortKey(compound){
  const c = String(compound || '');
  const year = (c.match(/(\d{4})/) || ['', '0'])[1];
  const cyc = c.match(/-([A-Za-z])(\d+)-/);
  const letter = cyc ? cyc[1].toUpperCase() : 'A';
  const num = cyc ? parseInt(cyc[2], 10) : 0;
  const term = (c.match(/Term\s*(\d+)/i) || ['', '0'])[1];
  return `${year}_${letter}_${String(num).padStart(2, '0')}_${String(term).padStart(2, '0')}`;
}

export function examGradeInfo(record){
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

export function applyLatestExamGrade(row, exam){
  if(!exam) return row;
  const grade = `Grade ${exam.gradeNum}`;
  const stored = String(row.Class || '').trim();
  const stream = stored.match(/^Grade\s*\d+\s+(.+)$/i);
  row._storedGrade = row.Grade || row.Class || '';
  row.Grade = grade;
  row.Class = stream ? `${grade} ${stream[1]}` : grade;
  row._gradeSource = 'exam';
  row._gradeExam = exam.label;
  row._gradeExamYear = exam.year || 0;
  row._gradeBase = grade;
  return row;
}

export function enrollmentOnlyRecord(record){
  return !!record && !!(
    record.recordType === 'enrollment' ||
    (record.enrolledFromAdmissionKey && !String(record.Term || '').trim())
  );
}

export function enrollmentRows(root){
  const rows = new Map();
  const addStored = (record, storage, storageKey) => {
    const assessmentNo = enrollmentAssessmentNo(record) || String(storageKey || '').trim();
    const key = enrollmentKey(assessmentNo);
    if(!key) return;
    const matchKey = enrollmentMatchKey(assessmentNo);
    const next = {
      ...record,
      key,
      'Assessment No': assessmentNo,
      _storage: storage,
      _storageKey: storageKey,
      _pendingBackfill: false
    };
    const prev = rows.get(matchKey);
    if(!prev){
      rows.set(matchKey, next);
      return;
    }
    // Same learner saved under two spellings (e.g. 2026/001 and 2026001): show one row,
    // prefer the confirmed / active record, and keep the other in _duplicates for cleanup.
    const rank = r => (r.enrollmentProfileConfirmed === true ? 4 : 0) +
      ((r.enrollmentStatus || 'active') !== 'needs_review' ? 2 : 0) + (r._storage === 'registry' ? 1 : 0);
    const [keep, drop] = rank(next) > rank(prev) ? [next, prev] : [prev, next];
    const { _duplicates: droppedDupes = [], ...dropRow } = drop;
    keep._duplicates = [...(keep._duplicates || []), ...droppedDupes, dropRow];
    rows.set(matchKey, keep);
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
  const spellings = new Map();
  let missingAssessmentNo = 0;
  Object.entries(root || {}).forEach(([id, record]) => {
    if(id === ENROLLMENT_NODE || !record || typeof record !== 'object' || enrollmentOnlyRecord(record)) return;
    const assessmentNo = enrollmentAssessmentNo(record);
    if(!assessmentNo){
      missingAssessmentNo++;
      return;
    }
    const key = enrollmentMatchKey(assessmentNo);
    let profile = scoreProfiles.get(key);
    if(!profile){
      profile = {
        key: enrollmentKey(assessmentNo),
        'Assessment No': assessmentNo,
        _pendingBackfill: true,
        recordType: 'enrollment',
        enrollmentStatus: 'needs_review'
      };
      scoreProfiles.set(key, profile);
    }
    const tally = spellings.get(key) || new Map();
    tally.set(assessmentNo, (tally.get(assessmentNo) || 0) + 1);
    spellings.set(key, tally);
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
  // The Results portal's spelling of each Assessment No is the reference (most used wins).
  const resultsNumbers = new Map();
  spellings.forEach((tally, key) => {
    resultsNumbers.set(key, Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0][0]);
  });
  rows.forEach((row, key) => {
    // A year-end promotion (promotedForYear) is the OVERALL determiner of the learner's grade: once promoted, the grade
    // is never re-derived from exam records. Only learners with no promotion take their grade from their latest exam.
    const exam = latestExam.get(key);
    // BUT an exam sat in the promoted year or later is newer than the promotion, so it takes over: the learner's real
    // grade is what they actually sat (this also stops a stale +1 showing for a learner whose exams already say otherwise).
    const promotedYear = Number(row.promotedForYear) || 0;
    // A graduate has finished (Grade 9 done): never link them to an exam term again, whatever exam records exist.
    // Only while still inactive: a reinstated graduate (a repeater) goes back to taking their grade from their exams,
    // but keeps the graduatedYear/graduatedAt stamp as history.
    const graduated = promotedYear > 0 && !!row.graduatedAt && Number(row.graduatedYear) > 0 && learnerStatus(row) === 'inactive';
    if(graduated){
      row._graduated = true;
      row._storedGrade = row.Grade || ''; row._storedClass = row.Class || ''; // raw values, so the manager can repair them
      // Show a clean "Grade 9", never an exam label that leaked into the stored grade/class.
      const g = cleanClass(row.Grade || row.promotedFrom || row.Class);
      if(g){ row.Grade = shortGrade(g) || g; row.Class = cleanClass(row.Class) || row.Grade; }
    }else if(promotedYear > 0){
      if(exam && exam.year && exam.year >= promotedYear){
        row._examInPromotedYear = true; // used by Undo promotion
        applyLatestExamGrade(row, exam);
      }
    }else applyLatestExamGrade(row, exam);
    if(resultsNumbers.has(key)) row._resultsNo = resultsNumbers.get(key);
  });
  return { rows: Array.from(rows.values()), missingAssessmentNo, resultsNumbers, resultsSpellings: spellings };
}


/** The one stored form of an Assessment No: "/" and "-" removed (2026/001 -> 2026001). Use at every write. */
export function canonicalAssessmentNo(value){
  const text = String(value || '').trim();
  return text.replace(/[\/\-]/g, '') || text;
}

/** Match keys of learners marked inactive in Enrollment — used to keep them off new exam rosters. */
export function inactiveMatchKeys(root){
  const out = new Set();
  enrollmentRows(root || {}).rows.forEach(row => {
    if(learnerStatus(row) === 'inactive') out.add(enrollmentMatchKey(row['Assessment No']));
  });
  return out;
}

/** Status of one enrollment row: 'active' | 'needs_review' | 'inactive'. */
export function learnerStatus(row){
  return row.enrollmentStatus || (row._pendingBackfill ? 'needs_review' : 'active');
}

/**
 * Headline numbers for a dashboard.
 *   root       — the full Results-path snapshot value (registry + score records)
 *   canSeeGrade — optional (gradeText) => boolean, to scope a class teacher to their grades
 * Returns { active, needsReview, inactive, total } — "active" is THE student count.
 */
export function summarizeLearners(root, { canSeeGrade } = {}){
  const { rows } = enrollmentRows(root || {});
  const out = { active: 0, needsReview: 0, inactive: 0, total: 0 };
  rows.forEach(row => {
    if(canSeeGrade && !canSeeGrade(row.Grade || row.Class)) return;
    const s = learnerStatus(row);
    out.total++;
    if(s === 'needs_review') out.needsReview++;
    else if(s === 'inactive') out.inactive++;
    else out.active++;
  });
  return out;
}

/* Clean class label: keeps "Grade N" plus a real stream ("Grade 7 East"), and drops an exam identity that leaked
   into a grade/class field ("Grade 9-2026-C1-End-Term 1" -> "Grade 9"). Returns the input trimmed when it has no grade. */
export function cleanClass(value){
  const text = String(value == null ? '' : value).trim();
  const m = text.match(/^Grade\s*(\d+)(.*)$/i);
  if(!m) return text;
  const rest = m[2].trim();
  const stream = (!rest || /^[-–—_/]/.test(rest) || /^\d{4}\b/.test(rest) || /\b(term|cycle|exam)\b/i.test(rest)) ? '' : rest;
  return `Grade ${parseInt(m[1], 10)}${stream ? ' ' + stream : ''}`;
}

/* "Grade 7 East" -> "Grade 7" ('' when there is no grade). */
export function shortGrade(value){
  const m = String(value || '').match(/\bGrade\s*\d+\b/i);
  return m ? m[0].replace(/\s+/g, ' ').trim() : '';
}

/** matchKey -> current "Grade N" for every learner Enrollment knows (promotion-aware). */
export function learnerGradeByKey(root){
  const out = new Map();
  enrollmentRows(root || {}).rows.forEach(row => {
    const g = shortGrade(row.Grade || row.Class);
    if(g) out.set(enrollmentMatchKey(row['Assessment No']), g);
  });
  return out;
}

/** Data-health report: the problems that make two screens disagree. */
export function reconcileReport(root){
  const res = enrollmentRows(root || {});
  const unregistered = [], noScores = [], spelled = [];
  res.rows.forEach(row => {
    if(row._pendingBackfill) unregistered.push(row);
    else if(learnerStatus(row) === 'active' && !res.resultsNumbers.has(enrollmentMatchKey(row['Assessment No']))) noScores.push(row);
  });
  res.resultsSpellings.forEach((tally, key) => {
    if(tally.size > 1) spelled.push({ key, spellings: Array.from(tally.entries()).sort((a, b) => b[1] - a[1]) });
  });
  return { unregistered, noScores, spelled, missingAssessmentNo: res.missingAssessmentNo, total: res.rows.length };
}

/**
 * Results records whose Assessment No still carries "/" or "-". Returns { changes, conflicts }.
 * A change is skipped (reported as a conflict) when the cleaned number would land on a DIFFERENT learner's
 * number (different name) — e.g. "1-23" and "12-3" must never be merged by accident.
 */
/**
 * Is this exam record in a LOCKED term? Same rule as _lockKeyFor()/isTermLocked() in the Results portal:
 * the lock key is the exam name without its -INDxx suffix, lower-cased with single spaces and URL-encoded,
 * falling back to the older as-typed key. `locks` is the value of the termLocks node.
 */
export function isRecordTermLocked(rec, locks){
  if(!locks || typeof locks !== 'object') return false;
  const raw = (String((rec && (rec['Grade'] || rec['Term'])) || '').replace(/-IND\d+\s*$/i, '').trim()) || 'Unknown';
  const norm = encodeURIComponent(raw.replace(/\s+/g, ' ').toLowerCase());
  const legacy = encodeURIComponent(raw);
  const key = locks[norm] ? norm : (locks[legacy] ? legacy : norm);
  return !!(locks[key] && locks[key].locked);
}

export function cleanResultsPlan(root, locks){
  const entries = [];
  Object.entries(root || {}).forEach(([id, rec]) => {
    if(id === ENROLLMENT_NODE || !rec || typeof rec !== 'object' || enrollmentOnlyRecord(rec)) return;
    const no = String(rec['Assessment No'] || '').trim();
    if(!no) return;
    const clean = canonicalAssessmentNo(no);
    const name = String(rec['Official Student Name'] || rec.Name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    entries.push({ id, rec, from: no, to: clean, name, display: rec['Official Student Name'] || rec.Name || 'Unnamed' });
  });
  const namesByClean = new Map();
  entries.forEach(e => {
    const k = e.to.toLowerCase();
    const set = namesByClean.get(k) || new Set();
    if(e.name) set.add(e.name);
    namesByClean.set(k, set);
  });
  const changes = [], conflicts = [];
  let lockedSkipped = 0;
  entries.forEach(e => {
    if(e.to === e.from || !/[A-Za-z0-9]/.test(e.to)) return;
    if(isRecordTermLocked(e.rec, locks)){ lockedSkipped++; return; } // Term Lock = read-only
    if((namesByClean.get(e.to.toLowerCase()) || new Set()).size > 1) conflicts.push(e);
    else changes.push(e);
  });
  return { changes, conflicts, lockedSkipped };
}

/** Year-end promotion plan: every ACTIVE learner moves up one grade; the top grade graduates (becomes inactive). */
export function planPromotion(root, newYear, topGrade = 9, mapping = {}){
  const items = [];
  enrollmentRows(root || {}).rows.forEach(row => {
    if(row._pendingBackfill || learnerStatus(row) !== 'active') return;
    if(Number(row.promotedForYear) === Number(newYear)) return; // already promoted for this year
    // Already sat an exam in the new year => their grade is already the new year's grade; adding 1 would double-promote.
    if(row._gradeSource === 'exam' && Number(row._gradeExamYear) >= Number(newYear)) return;
    const from = shortGrade(row.Grade || row.Class);
    if(!from) return;
    const n = parseInt(from.replace(/\D+/g, ''), 10);
    const sub = row._storage === 'legacy' ? String(row._storageKey) : `${ENROLLMENT_NODE}/${row._storageKey}`;
    // Editable destination per source grade (mapping[from]): 'Grade N' | 'graduate' | 'skip'. Default = next grade; top grade graduates.
    const pick = mapping && mapping[from];
    if(pick === 'skip') return;
    if(pick === 'graduate' || (!pick && n >= topGrade)){ items.push({ row, sub, from, graduate: true }); return; }
    const to = pick && /\d/.test(pick) ? `Grade ${parseInt(String(pick).replace(/\D+/g, ''), 10)}` : `Grade ${n + 1}`;
    const cls = cleanClass(row.Class).replace(/^Grade\s*\d+/i, to) || to;
    items.push({ row, sub, from, to, cls });
  });
  return items;
}

/** Flat Firebase multi-path update for a promotion plan. resultsPath is the Results path (no trailing slash). */
export function promotionUpdates(items, newYear, resultsPath, now = Date.now()){
  const u = {};
  items.forEach(it => {
    const p = `${resultsPath}/${it.sub}`;
    u[`${p}/promotedForYear`] = Number(newYear);
    u[`${p}/promotedFrom`] = it.from;
    u[`${p}/promotedAt`] = now;
    if(it.graduate){
      // Keep the learner on their final grade (clean "Grade 9", no exam label) - graduates are not re-linked to exams.
      u[`${p}/Grade`] = it.from;
      u[`${p}/enrollmentGrade`] = it.from;
      u[`${p}/Class`] = cleanClass(it.row && it.row.Class).replace(/^Grade\s*\d+/i, it.from) || it.from;
      u[`${p}/enrollmentStatus`] = 'inactive';
      // A repeater who graduates again keeps the earlier graduation in previousGraduatedYears.
      const prev = new Set((Array.isArray(it.row && it.row.previousGraduatedYears) ? it.row.previousGraduatedYears : []).map(Number));
      const oldYear = Number(it.row && it.row.graduatedYear) || 0;
      if(oldYear && oldYear !== Number(newYear) - 1) prev.add(oldYear);
      if(prev.size) u[`${p}/previousGraduatedYears`] = Array.from(prev).sort((a, b) => a - b);
      u[`${p}/graduatedYear`] = Number(newYear) - 1;
      u[`${p}/graduatedAt`] = now;
    }else{
      u[`${p}/Grade`] = it.to;
      u[`${p}/enrollmentGrade`] = it.to;
      u[`${p}/Class`] = it.cls;
    }
  });
  return u;
}

/** Years that have a promotion on file (newest first) — drives the Undo button. */
export function promotionYears(root){
  const ys = new Set();
  enrollmentRows(root || {}).rows.forEach(r => { const y = Number(r.promotedForYear); if(y) ys.add(y); });
  return Array.from(ys).sort((a, b) => b - a);
}

/**
 * Undo plan for one promotion year. Learners who have ALREADY sat an exam in that new year are skipped
 * (their grade is now set by that exam, so rolling it back would be wrong). Returns { items, skipped }.
 */
export function planUndoPromotion(root, year){
  const items = [], skipped = [];
  enrollmentRows(root || {}).rows.forEach(row => {
    if(Number(row.promotedForYear) !== Number(year)) return;
    if(row._examInPromotedYear){ skipped.push(row); return; }
    const from = shortGrade(row.promotedFrom);
    if(!from){ skipped.push(row); return; }
    const sub = row._storage === 'legacy' ? String(row._storageKey) : `${ENROLLMENT_NODE}/${row._storageKey}`;
    const graduated = !!row.graduatedAt && Number(row.graduatedYear) === Number(year) - 1;
    const cls = cleanClass(row.Class).replace(/^Grade\s*\d+/i, from) || from;
    items.push({ row, sub, from, graduated, cls });
  });
  return { items, skipped };
}

export function undoPromotionUpdates(items, resultsPath){
  const u = {};
  items.forEach(it => {
    const p = `${resultsPath}/${it.sub}`;
    u[`${p}/promotedForYear`] = null;
    u[`${p}/promotedFrom`] = null;
    u[`${p}/promotedAt`] = null;
    if(it.graduated){
      u[`${p}/enrollmentStatus`] = 'active';
      u[`${p}/graduatedYear`] = null;
      u[`${p}/graduatedAt`] = null;
    }else{
      u[`${p}/Grade`] = it.from;
      u[`${p}/enrollmentGrade`] = it.from;
      u[`${p}/Class`] = it.cls;
    }
  });
  return u;
}

/* ════════════════════════════════════════════════════════════════════════════
   LEARNING AREAS — the ONE definition of "which subject columns does a grade get".

   Learning areas are defined per SCHOOL LEVEL (band), not per class and not by whatever
   happens to be on old score records:
       lowerPrimary  Grades 1–3
       upperPrimary  Grades 4–6
       juniorSchool  Grades 7–9
   Stored (flat keyed objects, so two admins editing at once never overwrite each other):
       learningAreas/{bandId}/{areaId} = { name, code, order, active, createdAt, createdBy, updatedAt, updatedBy }
   Everything here is pure (no DOM / Firebase) — the Results portal, Quick Entry, mark-sheet
   download, reminders and admin screens all read through these functions.
   ════════════════════════════════════════════════════════════════════════════ */

export const LEARNING_AREAS_NODE = 'learningAreas';

export const LEARNING_BANDS = [
  { id: 'lowerPrimary', label: 'Lower Primary', short: 'Lower Primary', from: 1, to: 3 },
  { id: 'upperPrimary', label: 'Upper Primary', short: 'Upper Primary', from: 4, to: 6 },
  { id: 'juniorSchool', label: 'Junior School', short: 'Junior School', from: 7, to: 9 }
];

/** 'Grade 5' / 'Grade 5 East' / 5 / '5' -> 'upperPrimary' ('' when the grade is outside 1–9). */
export function bandForGrade(value){
  const m = String(value == null ? '' : value).match(/^\s*(?:Grade\s*)?(\d{1,2})(?!\d)/i);
  if(!m) return '';
  const n = parseInt(m[1], 10);
  const band = LEARNING_BANDS.find(b => n >= b.from && n <= b.to);
  return band ? band.id : '';
}

export function bandInfo(bandId){
  return LEARNING_BANDS.find(b => b.id === bandId) || null;
}

export function gradesInBand(bandId){
  const b = bandInfo(bandId);
  if(!b) return [];
  const out = [];
  for(let n = b.from; n <= b.to; n++) out.push(`Grade ${n}`);
  return out;
}

/** Display form of a learning-area name: trimmed, single spaces. */
export function cleanAreaName(name){
  return String(name || '').replace(/\s+/g, ' ').trim();
}

/** Identity used to detect duplicates ("Maths" vs "maths " are the same name; case/space-insensitive). */
export function areaNameKey(name){
  return cleanAreaName(name).toLowerCase();
}

/** Stable id for a new area: slug of the name + a short suffix, safe as a Firebase key. */
export function newAreaId(name){
  const slug = cleanAreaName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'area';
  return `${slug}-${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
}

/** Short column code, e.g. "Mathematics" -> "MAT", "Social Studies" -> "SST". Used for narrow/mobile headers. */
export function suggestAreaCode(name){
  const words = cleanAreaName(name).split(' ').filter(w => !/^(and|&|of|the)$/i.test(w));
  if(!words.length) return '';
  if(words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.map(w => w[0]).join('').slice(0, 4).toUpperCase();
}

/**
 * Ordered list of learning areas for one band.
 *   config — value of the learningAreas node ({bandId: {areaId: {...}}}) — may be null/partial
 *   opts.includeRetired — also return areas switched off (active:false); default false
 * Each item: { id, name, code, order, active }
 */
export function learningAreaList(config, bandId, { includeRetired = false } = {}){
  const node = config && config[bandId];
  if(!node || typeof node !== 'object') return [];
  return Object.entries(node)
    .filter(([, a]) => a && typeof a === 'object' && cleanAreaName(a.name))
    .map(([id, a]) => ({
      id,
      name: cleanAreaName(a.name),
      code: String(a.code || '').trim() || suggestAreaCode(a.name),
      order: Number.isFinite(Number(a.order)) ? Number(a.order) : 9999,
      active: a.active !== false
    }))
    .filter(a => includeRetired || a.active)
    .sort((x, y) => x.order - y.order || x.name.localeCompare(y.name));
}

/** Active learning-area NAMES for a grade ("Grade 5 East" is fine), in the configured order. [] when not configured. */
export function learningAreaNames(config, grade){
  const band = bandForGrade(grade);
  return band ? learningAreaList(config, band).map(a => a.name) : [];
}

/** True once at least one band has an active learning area — i.e. the school has set this up. */
export function learningAreasConfigured(config){
  return LEARNING_BANDS.some(b => learningAreaList(config, b.id).length > 0);
}

/** Position of a subject name in the configured order for a grade (unknown names sort last). */
export function learningAreaOrder(config, grade){
  const names = learningAreaNames(config, grade);
  const idx = new Map(names.map((n, i) => [areaNameKey(n), i]));
  return name => idx.has(areaNameKey(name)) ? idx.get(areaNameKey(name)) : 9999;
}

/** Sort subject names: configured learning areas first (in order), anything else after, alphabetically. */
export function sortByLearningAreaOrder(config, grade, names){
  const rank = learningAreaOrder(config, grade);
  return Array.from(names).sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
}

/**
 * Starter lists following the CBC structure by level. They are only a STARTING POINT that an admin
 * loads once with one click and then edits — always check them against the school's own timetable.
 */
export const DEFAULT_LEARNING_AREAS = {
  lowerPrimary: [
    'Mathematics', 'English', 'Kiswahili', 'Indigenous Language', 'Environmental Activities',
    'Religious Education', 'Creative Activities'
  ],
  upperPrimary: [
    'Mathematics', 'English', 'Kiswahili', 'Science and Technology', 'Social Studies',
    'Agriculture and Nutrition', 'Creative Arts', 'Religious Education'
  ],
  juniorSchool: [
    'Mathematics', 'English', 'Kiswahili', 'Integrated Science', 'Social Studies', 'Pre-Technical Studies',
    'Agriculture', 'Health Education', 'Creative Arts and Sports', 'Religious Education'
  ]
};

/**
 * Build a Firebase multi-path update that adds the given names to a band (skipping ones already present,
 * case/space-insensitive) and numbers them after the current last item.
 *   basePath — path of the learningAreas node, no trailing slash
 */
export function addLearningAreasUpdates(config, bandId, names, basePath, by = '', now = Date.now()){
  const existing = learningAreaList(config, bandId, { includeRetired: true });
  const have = new Set(existing.map(a => areaNameKey(a.name)));
  let order = existing.reduce((m, a) => Math.max(m, a.order === 9999 ? 0 : a.order), 0);
  const updates = {}, added = [];
  names.forEach(raw => {
    const name = cleanAreaName(raw);
    const k = areaNameKey(name);
    if(!name || have.has(k)) return;
    have.add(k);
    order += 10;
    const id = newAreaId(name);
    updates[`${basePath}/${bandId}/${id}`] = {
      name, code: suggestAreaCode(name), order, active: true,
      createdAt: now, createdBy: by, updatedAt: now, updatedBy: by
    };
    added.push(name);
  });
  return { updates, added };
}

/** Re-number a band's areas 10,20,30… in the given id order (drag/↑↓ reorder). */
export function reorderLearningAreaUpdates(bandId, orderedIds, basePath, by = '', now = Date.now()){
  const u = {};
  orderedIds.forEach((id, i) => {
    u[`${basePath}/${bandId}/${id}/order`] = (i + 1) * 10;
    u[`${basePath}/${bandId}/${id}/updatedAt`] = now;
    u[`${basePath}/${bandId}/${id}/updatedBy`] = by;
  });
  return u;
}