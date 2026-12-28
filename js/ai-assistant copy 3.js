// Kanyadet voice assistant for the Results Portal (same style as the home page). No API key.
// Public information only in this file: anyone can read it.
window.SCHOOL_FACTS = [
  [/who are you|your name|introduce (yourself|your self)|about yourself|what are you/, 'I am the Kanyadet assistant, a computer helper for the Results Portal of Kanyadet Primary and Junior School. I can guide you around, open pages and answer your questions.'],
  // Results Portal
  [/quick entry|enter (marks|scores)|score sheet/, 'Use Quick Entry in the Results Portal to enter scores on a score sheet.'],
  [/report card/, 'Report cards are generated and printed from the Results Portal.'],
  [/\bimport(s|ing)?\b|\bcsv\b|\bexcel\b/, 'The Results Portal imports CSV or Excel files. Advanced admins decide which teachers may import.'],
  [/(lock|frozen|read only).*(term|result)|term lock|can.?t edit/, 'An advanced admin can lock a term, which makes its records read only in the Results Portal.'],
  [/missing (marks|scores)/, 'The admin portal has a report completion tracker that lists learners with missing subject scores.'],
  [/live (editing|entry)|who is (entering|typing)/, 'Live Editing shows who is entering scores right now.'],
  [/compare (terms|exams)/, 'You can compare two terms side by side for a learner in the Results Portal.'],
  [/intervention/, 'Open Interventions in the sidebar to follow up learners who need support.'],
  [/shortcut|smart search/, 'Press Control K for smart search, or the question mark key to see keyboard shortcuts.'],
  [/signature|password/, 'Change your signature or password under My Profile.'],
  [/report.*(problem|bug|issue)/, 'Use Report a problem in the Results Portal.'],
  [/back ?up|restore/, 'Backup and restore is in Settings. Advanced admins can also download a full backup from the admin portal.'],
  // Admin portal
  [/admin portal|command cent/, 'The advanced admin portal brings together students, teachers, attendance, results, welfare, library, announcements and the calendar.'],
  [/attendance|register/, 'Mark daily attendance by grade in the Attendance section of the admin portal.'],
  [/admission/, 'Parents send admission requests through the Parent Portal, and admins review them in the admin portal.'],
  [/welfare|lunch/, 'Lunch contributions are tracked in the Lunch Manager, with a separate Food Budget page.'],
  [/textbook/, 'Textbook issues and returns are tracked in the Textbook Portal.'],
  [/\bfines?\b|overdue/, 'Library fines and overdue books are handled in the Library system.'],
  [/timetable|invigilat/, 'The Exam Timetable Planner handles exam schedules, invigilator duties and learner exam cards.'],
  [/graduat/, 'The Graduation page has the graduands list, roll call and printable lists.'],
  [/announcement|calendar|\bevents?\b/, 'Admins post announcements and school events in the admin portal.'],
  [/audit|who changed/, 'The audit trail records admin changes, showing who changed what and when.'],
  [/duplicate|assessment (no|number)|\bulis?\b/, 'The Bulk Updater fixes assessment numbers, names, ULIs and duplicate learners, with a preview before saving.'],
  [/(add|create).*teacher/, 'Advanced admins create teacher accounts in the admin portal.'],

  [/deputy/, 'The deputy headteacher is Mr Ambrose Ouma.'],
  [/senior teacher/, 'The senior teacher is Mr Fredrick Ghana.'],
  [/head ?teacher|principal/, 'The headteacher is Mr Aggrey Ajwang.'],
  [/(who|head).*exam/, 'The head of examinations is Mr Jerry Wycliff Owuor.'],
  [/(who|head).*(ict|computer)/, 'The head of ICT is Mr Wycliff Owino.'],
  [/where.*(school|you|located)|location/, 'Kanyadet Primary and Junior School is in Akala, Gem, Siaya County.'],
  [/when.*(start|found|established)|history|how old/, 'Kanyadet was founded in 1970.'],
  [/what grades|which grades|levels|classes/, 'The school covers pre-primary, lower primary, upper primary and junior school up to Grade 9.'],
  [/(parent|link).*(child|how)|how.*parent/, 'Parents sign in to the parent portal, then enter their child\u2019s name and UPI number.'],
  [/(how|help).*(sign ?in|log ?in)/, 'Sign in with the account the school office set up for you.'],
  [/library|\bborrow|book loan/, 'In the library system, learners borrow books for 14 days and teachers for 30 days.'],
  [/(what is|about).*(learner|student) portal/, 'The learner portal looks up a learner by grade and shows their progress card.'],
  [/(cbc|grading|performance level)|what (is|does) (ee|me|ae|be)/, 'CBC levels are exceeding, meeting, approaching and below expectations.'],
  [/what can you (do|answer)|help me/, 'I can open portal sections, work out percentages, give the time and reopening date, and answer questions about the school.']
];
// Open questions go to Gemini (free tier works on Spark). Paste your Fraud Defense (reCAPTCHA Enterprise) website key ID below.
const RECAPTCHA_SITE_KEY = '6LeRXeQtAAAAADeDY79UHOEnUQTLMim9K_VvVWw_';
const FB = {
    appId: "1:409708360032:web:a21d63e8cb5fa1ecabee05",
    apiKey:"AIzaSyA_41WpdMjHJOU5s3gQ9aieIayZRvUoRLE",
        authDomain:"kanyadet-school-admin.firebaseapp.com",
              projectId:"kanyadet-school-admin",
                      databaseURL:"https://kanyadet-school-admin-default-rtdb.firebaseio.com",
                                storageBucket:"kanyadet-school-admin.firebasestorage.app",
                                            messagingSenderId:"409708360032",
                                                          
};
let kaiChat;
async function askAI(q) {
  if (!kaiChat) {
    const [{ initializeApp }, check, ai] = await Promise.all(['app', 'app-check', 'ai'].map(n => import(`https://www.gstatic.com/firebasejs/12.5.0/firebase-${n}.js`)));
    const app = initializeApp(FB, 'kai');
    check.initializeAppCheck(app, { provider: new check.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    kaiChat = ai.getGenerativeModel(ai.getAI(app, { backend: new ai.GoogleAIBackend() }), {
      model: 'gemini-3.8-flash',
      systemInstruction: 'You are the Kanyadet assistant, a friendly female-voiced AI helper in the Results Portal of Kanyadet Primary and Junior School, Kenya (CBC). Answer any suitable question, including revision and lesson ideas. Give complete, well organised answers in plain text without markdown, and be brief for simple questions. You can run revision quizzes one question at a time, mark answers, draft CBC lesson plans, schemes of work, exercises and report comments, translate between English and Kiswahili, and explain photos of study material. You cannot see marks or records. If you do not know something about the school or portal, say so.'
    }).startChat();
  }
  const image = window.kaiImage;
  window.kaiImage = null;
  return (await kaiChat.sendMessage(image ? [q, image] : q)).response.text().replace(/[*#_`]/g, '');
}

(() => {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  let on = false, rec, talking = false;
  const btn = document.body.appendChild(Object.assign(document.createElement('button'), { type: 'button' }));
  btn.style.cssText = 'position:fixed;right:16px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:15000;width:52px;height:52px;border:0;border-radius:50%;font-size:22px;cursor:pointer;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d);box-shadow:0 10px 30px rgba(0,0,0,.3)';
  const esc = t => t.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  let muted = false, typed = false;
  const bubble = (text, me) => {
    const log = document.getElementById('kaiLog');
    if (!log) return;
    const d = Object.assign(document.createElement('div'), { className: 'kai-m' + (me ? ' me' : ''), textContent: text });
    if (!me && text.length > 200) d.append(document.createElement('br'), Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copy', onclick: () => navigator.clipboard.writeText(text) }));
    log.appendChild(d);
    // Show the start of long replies
    log.scrollTop = me ? log.scrollHeight : d.offsetTop - log.offsetTop;
  };
  const note = (text, ms = 5000) => document.getElementById('kaiBox')?.hidden === false ? bubble(text) : window.notify ? window.notify(esc(text), 'info', ms, false) : console.log(text);
  const stop = () => { const r = rec; rec = null; r?.abort(); };
  const paint = () => {
    btn.textContent = on ? '🔴' : '🎙️';
    btn.title = btn.ariaLabel = on ? 'Voice assistant is listening. Tap to turn off' : 'Turn on voice assistant';
  };
  const listen = () => {
    if (!Speech || !on || rec || talking || document.hidden) return;
    const r = rec = new Speech();
    r.lang = 'en-KE';
    r.continuous = true;
    r.onresult = e => {
      for (let k = e.resultIndex; k < e.results.length; k++) if (e.results[k].isFinal) hear(e.results[k][0].transcript);
    };
    r.onerror = e => { if (/not-allowed|audio-capture/.test(e.error)) { set(false); note('Microphone unavailable. Allow the microphone and try again'); } };
    r.onend = () => { if (rec === r) { rec = null; setTimeout(listen, 300); } };
    r.start();
  };
  const say = (text, after) => {
    // A long answer opens the chat window so that all of it can be read
    if (text.length > 350 && document.getElementById('kaiBox').hidden) toggle(true);
    note(text);
    if (muted) return after && setTimeout(after, 4000);
    if (!window.speechSynthesis) return after && setTimeout(after, 5000);
    talking = true; stop();
    // Long answers stay on screen; only the opening is read
    if (text.length > 350) {
      text = text.slice(0, 300).replace(/[^.!?\n]*$/, '') + ' The full answer is on your screen.';
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-GB';
    let finished = false;
    const done = () => { if (finished) return; finished = true; talking = false; listen(); after?.(); };
    u.onend = u.onerror = done;
    setTimeout(done, 1500 + text.length * 90);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };
  const A = 'https://kanyadet-school-admin.web.app/';
  const LINKS = { 'admin portal': '', 'lunch manager': 'lunch/lunch.html', 'food budget': 'lunch/food.html', 'library': 'Library%20system/library.html',
    'exam timetable': 'timetable-planner.html', 'teachers portal': 'teachers.html', 'student portal': 'Report-Cards/Individual-student-portal.html',
    'student search': 'Report-Cards/Admin-Individual-student-portal.html', 'biodata': 'students-search.html', 'students database': 'Report-Cards/Active-Students-Database.html' };
  // Every sidebar entry the signed-in person is allowed to see, plus the tools list
  const sections = () => [...document.querySelectorAll('.nav-item[data-label], #qlinks-toggle-btn')]
    .map(el => ({ name: el.dataset.label || 'Reports, portals and tools', el }))
    .filter(x => x.name !== 'Admin Portal' && x.el.style.display !== 'none' && !x.el.closest('[hidden]'));
  const plain = t => t.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  const findSection = spoken => {
    const q = plain(spoken.replace(/\b(section|page|tab)\b/g, ''));
    if (q.length < 3) return;
    const all = sections();
    return all.find(x => plain(x.name) === q) || all.find(x => plain(x.name).startsWith(q)) || all.find(x => plain(x.name).includes(q));
  };
  // Only "what is / define / explain" goes to Wikipedia, so people's names are never sent there
  const lookUp = async topic => {
    note('Looking it up… ' + topic, 3000);
    try {
      const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exsentences=2&gsrsearch=' + encodeURIComponent(topic);
      const data = await (await fetch(url, { signal: AbortSignal.timeout(7000) })).json();
      const page = Object.values(data.query?.pages || {})[0];
      say(page?.extract ? 'From Wikipedia. ' + page.extract : 'I do not know that yet');
    } catch (e) { say('I could not look that up'); }
  };
  // Guided tour: highlights each sidebar section and explains it
  const ABOUT = {
    'Dashboard': 'gives you the overview.', 'Students': 'holds the student records.', 'Results & Grades': 'is where results and grades are kept.',
    'Analytics': 'shows charts and trends.', 'Duplicates': 'helps you find duplicate records.', 'Grading System': 'explains the grading scale.',
    'Report Cards': 'is for report cards.', 'Import Data': 'brings in CSV or Excel files.', 'Quick Entry': 'is for entering scores fast.',
    'Announcements': 'shows school announcements.', 'My Profile': 'holds your details, signature and password.', 'Settings': 'controls the portal.', 'Audit Log': 'records who changed what.',
    'Home Contacts': 'holds learners’ home contacts.', 'KPSEA Results': 'shows the Grade 6 national assessment results.',
    'KJSEA Results': 'shows the Grade 9 national assessment results.', 'Live Editing': 'shows who is entering scores right now.',
    'Progress Records': 'follows progress over time.', 'Teacher Performance': 'summarises results by teacher.',
    'Interventions': 'is for following up learners who need support.', 'Messages': 'is where you read and send messages.'
  };
  let tour = 0, marked;
  const unmark = () => { if (marked) marked.style.outline = ''; marked = null; };
  const endTour = () => { tour++; unmark(); window.speechSynthesis?.cancel(); talking = false; listen(); };
  const startTour = () => {
    const stops = sections(), id = ++tour;
    if (!stops.length) return say('Please sign in first, then ask me to guide you.');
    const step = i => {
      if (id !== tour) return;
      unmark();
      if (i >= stops.length) return say('That is the end of the tour. Press Control K to search, or ask me to open any section.');
      const { name, el } = stops[i];
      marked = el;
      el.style.outline = '3px solid #ffb84d';
      el.scrollIntoView({ block: 'nearest' });
      say(`${name} ${ABOUT[name] || 'is in your sidebar.'}`, () => setTimeout(() => step(i + 1), 800));
    };
    say('Here is your tour. Open the sidebar to follow along, and press Escape to stop.', () => step(0));
  };
  addEventListener('keydown', e => { if (e.key === 'Escape' && marked) endTour(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-kai-tour]')) { e.preventDefault(); startTour(); } });

  // Learner questions are answered by the portal's own search, so its access rules apply.
  // A chosen record is read aloud; it is never sent to Gemini or Wikipedia.
  const LEARNER = /^(?:please |can you |could you )*(?:find|search(?: for)?|look up|(?:what (?:is|are) |show(?: me)? |give me )?(?:the )?(?:marks|results?|details|information|info) (?:for|of|about|on)|(?:student|learner|pupil)(?: named| called)?|who is(?! the | a | an | your | (?:deputy|senior teacher|head|headteacher|principal|in charge)\b))\s+(.+)/;
  let choices = [];
  const NUMBERS = { one: 1, won: 1, first: 1, two: 2, to: 2, too: 2, second: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4, five: 5, fifth: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  // Explains a learner's results with plain rules, using the portal's own functions and teacher scope. No AI.
  const explain = id => {
    if (typeof _getScopedData !== 'function') return '';
    const data = _getScopedData(), found = data.find(r => r.id === id);
    if (!found) return '';
    const key = r => String(r['Assessment No'] || r['Official Student Name'] || '').trim().toLowerCase();
    const order = r => _qeCompoundOrderKey(getRecordTerm(r));
    const all = data.filter(r => key(r) === key(found)).sort((a, b) => order(a).localeCompare(order(b)));
    const rec = all[all.length - 1], term = getRecordTerm(rec), st = calcStats(rec);
    const before = all.filter(r => getRecordTerm(r) !== term).pop();
    const scores = r => getSubjectsWithAbs(r).filter(x => !isAbsSubject(r, x) && !isNaN(parseFloat(r[x]))).map(x => [x, parseFloat(r[x])]);
    const list = a => a.map(([x, v]) => `${x} ${v}`).join(', ');
    const now = scores(rec).sort((a, b) => b[1] - a[1]);
    if (!now.length) return `${rec['Official Student Name']}, ${term}. No scores are recorded yet.`;
    const n = Math.min(2, Math.floor(now.length / 2));
    const out = [`${rec['Official Student Name']}, ${term}. Average ${st.avg} percent, ${st.label}.`];
    if (n) out.push(`Strongest: ${list(now.slice(0, n))}.`, `Needs most support: ${list(now.slice(-n).reverse())}.`);
    else out.push(`Score: ${list(now)}.`);
    const low = now.filter(([, v]) => gradeInfo(v).level.startsWith('BE')).map(([x]) => x);
    if (low.length) out.push(`Below expectations in ${low.join(', ')}.`);
    const missed = getSubjectsWithAbs(rec).filter(x => isAbsSubject(rec, x) === 'ABS');
    if (missed.length) out.push(`Absent for ${missed.join(', ')}.`);
    if (before) {
      const old = new Map(scores(before));
      const moves = now.filter(([x]) => old.has(x)).map(([x, v]) => [x, Math.round(v - old.get(x))]).sort((a, b) => b[1] - a[1]);
      const diff = Math.round(st.avg - calcStats(before).avg);
      out.push(`Compared with ${getRecordTerm(before)}, the average ${diff ? `went ${diff > 0 ? 'up' : 'down'} by ${Math.abs(diff)}` : 'stayed the same'}.`);
      if (moves[0]?.[1] > 0) out.push(`Biggest gain: ${moves[0][0]}, up ${moves[0][1]}.`);
      const last = moves[moves.length - 1];
      if (last?.[1] < 0) out.push(`Biggest drop: ${last[0]}, down ${-last[1]}.`);
    }
    return out.join(' ');
  };
  // For a few seconds after a find, nothing may re-open the search window or clear its results
  let keepUntil = 0, kept = '', guarded = false;
  const guardSearch = () => {
    if (guarded) return;
    guarded = true;
    const open = window.openSmartSearch, run = window.runSmartSearch;
    window.openSmartSearch = (...args) => { if (Date.now() >= keepUntil) return open(...args); };
    window.runSmartSearch = q => {
      if (q || Date.now() >= keepUntil) return run(q);
      const box = document.getElementById('smart-search-input');
      if (box) box.value = kept;
    };
    // Typing in the box yourself releases it at once
    document.getElementById('smart-search-input')?.addEventListener('keydown', () => { keepUntil = 0; });
  };
  const LEVELS = { EE: 'exceeding expectations', ME: 'meeting expectations', AE: 'approaching expectations', BE: 'below expectations' };
  const openChoice = item => {
    const [, info, avg, level] = item.children;
    const [name, details] = [...info.children].map(c => c.textContent.trim());
    const band = level?.textContent.trim() || '';
    choices = [];
    const report = explain(item.dataset.id);
    item.click();
    say(report || `${name}. ${details.replace(/·/g, ',')}. Average ${avg.textContent.trim()}. ${LEVELS[band.slice(0, 2)] || band}.`);
  };
  const findLearner = name => {
    choices = [];
    if (!window.openSmartSearch) return say('Please sign in first.');
    keepUntil = 0;
    guardSearch();
    window.openSmartSearch();
    const box = document.getElementById('smart-search-input'), modal = document.getElementById('search-modal');
    if (!box || !modal?.classList.contains('on')) return say('Learner search is not available on this account.');
    box.value = name.replace(/(’|')s\b/g, '').replace(/^(the )?(marks|results?|details|information|info) (for|of|about|on) /, '').replace(/ (in|for) (grade|class|term|this|last)\b.*$/, '').replace(/^(student|learner|pupil) /, '').trim();
    window.runSmartSearch(box.value);
    kept = box.value;
    keepUntil = Date.now() + 4000;
    const found = [...document.querySelectorAll('#search-results .search-result-item')];
    if (!found.length) return say('I found no learner by that name. Check the spelling in the search box.');
    if (found.length === 1) return openChoice(found[0]);
    choices = found;
    found.forEach((item, i) => {
      const badge = Object.assign(document.createElement('b'), { textContent: i + 1 });
      badge.style.cssText = 'flex-shrink:0;width:24px;height:24px;border-radius:50%;background:#ffb84d;color:#132238;display:grid;place-items:center';
      // Added last and moved to the front by order, so the reading positions stay the same
      badge.style.order = '-1';
      item.appendChild(badge);
    });
    say(`I found ${found.length} records. Say the number of the one you want.`);
  };

  // ===== Quick Entry by voice or typing =====
  // Values go into the portal's own boxes, so its validation, permissions, locks and draft saving apply.
  // Nothing is written without a "yes", and submitting is always left to the teacher.
  let pending = null;
  const sheetBoxes = () => [...document.querySelectorAll('#qe-table-card input[data-student][data-subject]')];
  const titleName = box => box.closest('tr')?.dataset.name.replace(/\b\w/g, c => c.toUpperCase()) || 'this learner';
  const scoreCommand = q => {
    const m = q.match(/^(?:please |can you )*(enter|add|set|change|edit|update|correct|put)\b(.*)$/);
    if (!m || /question|quiz|lesson|exercise|remark|comment/.test(q)) return false;
    const values = q.match(/\d+(?:\.\d+)?|\babsent\b/g);
    if (!values) return false;
    const value = values[values.length - 1], boxes = sheetBoxes();
    if (!boxes.length) {
      if (!/score|mark/.test(q)) return false;
      say('Open Quick Entry and choose the grade and term first.');
      return true;
    }
    const words = m[2].replace(/(’|')s\b/g, '').replace(value, ' ').split(/[^a-z0-9’'.-]+/i).filter(Boolean);
    // Which subject was named? Accept the full name or the start of one of its words ("math", "science")
    const subjects = [...new Set(boxes.map(b => b.dataset.subject))];
    const fits = (word, subject) => word.length >= 3 && subject.toLowerCase().split(/[^a-z]+/).some(part => part && part.startsWith(word.replace(/^maths$/, 'math')));
    const ranked = subjects.map(x => [x, words.filter(w => fits(w, x)).length + (plain(q).includes(plain(x)) ? 5 : 0)]).sort((a, b) => b[1] - a[1]);
    if (!ranked[0]?.[1]) { if (!/score|mark/.test(q)) return false; say('Which subject? Say it with the name and the score.'); return true; }
    if (ranked[1]?.[1] === ranked[0][1]) { say('More than one subject fits. Say the full subject name.'); return true; }
    const subject = ranked[0][0];
    const skip = /^(a|an|the|to|for|in|of|on|as|score|scores|mark|marks|learner|student|pupil|out)$/;
    const name = words.filter(w => !skip.test(w) && !fits(w, subject));
    const matches = boxes.filter(b => b.dataset.subject === subject && name.length && name.every(w => b.closest('tr')?.dataset.name.includes(w)));
    if (!matches.length) { say('I cannot find that learner on this sheet. Check the spelling, or search the sheet for the name.'); return true; }
    if (matches.length > 1) { say(`${matches.length} learners match. Say the fuller name.`); return true; }
    const box = matches[0];
    if (box.disabled || box.readOnly) { say(`${subject} is locked for you on this sheet.`); return true; }
    pending = { box, subject, name: titleName(box), value: value === 'absent' ? 'ABS' : value };
    box.scrollIntoView({ block: 'center', inline: 'center' });
    box.style.outline = '3px solid #ffb84d';
    say(`${box.value ? `Change ${subject} for ${pending.name} from ${box.value} to` : `Enter ${subject} for ${pending.name} as`} ${value}? Say yes or no.`);
    return true;
  };
  const confirmScore = q => {
    if (!pending) return false;
    const yes = /^(yes|yeah|yep|confirm|correct|ndio)\b/.test(q), no = /^(no|cancel|stop|hapana)\b/.test(q);
    const { box, subject, name, value } = pending;
    pending = null;
    box.style.outline = '';
    if (no) { say('Cancelled. Nothing was changed.'); return true; }
    if (!yes) return false; // any other request drops the change
    if (!box.isConnected || box.disabled) { say('The sheet has changed. Please say the score again.'); return true; }
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    say(box.value === value ? `Done. ${subject} for ${name} is ${value === 'ABS' ? 'absent' : value}. Check it, then submit when you are ready.`
      : 'The portal did not accept that value. Please check the box.');
    return true;
  };

  // ===== Guided entry: one subject, learner by learner, down the sheet =====
  let run = null, focused = null;
  document.addEventListener('focusin', e => { if (e.target.matches?.('#qe-table-card input[data-subject]')) focused = e.target; });
  const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const column = subject => sheetBoxes().filter(b => b.dataset.subject === subject && !b.disabled && !b.readOnly);
  const mark = box => { if (run?.box) run.box.style.outline = ''; if (box) { box.style.outline = '3px solid #ffb84d'; box.scrollIntoView({ block: 'center', inline: 'center' }); } };
  const endRun = text => { mark(null); run = null; say(text); };
  const prompt = (i, before = '') => {
    const boxes = column(run.subject);
    if (i >= boxes.length) return endRun(`${before}That is the last learner. ${left(boxes)} Check the sheet, then submit when you are ready.`);
    const box = boxes[Math.max(0, i)];
    mark(box);
    run.box = box;
    // The subject is named once; after that only the learner, so entry stays quick
    say(`${before}${titleName(box)}${run.asked ? '' : `, ${run.subject} score`}?${box.value ? ` It is now ${box.value}.` : ''}`);
    run.asked = true;
  };
  let asking = false;
  const startRun = q => {
    const wanted = /\b(enter|entering|start|begin|continue|record|input|fill)\b/.test(q) && /\b(score|scores|mark|marks|entry|entering)\b/.test(q)
      && !/\d|^(how|what|where|why)\b|quiz|question|lesson|exercise/.test(q);
    const answering = asking;
    asking = false;
    if (!wanted && !answering) return false;
    const boxes = sheetBoxes();
    if (!boxes.length) {
      findSection('quick entry')?.el.click();
      say('Choose the grade and term, wait for the sheet, then say enter scores again.');
      return true;
    }
    const all = [...new Set(boxes.map(b => b.dataset.subject))];
    const words = q.split(/\s+/).filter(w => w.length >= 3 && !/^(start|enter|the|for|quick|entry|entering|score|scores|mark|marks|begin|continue|record|input|fill|please)$/.test(w));
    const named = all.filter(x => plain(q).includes(plain(x)) || words.some(w => x.toLowerCase().split(/[^a-z]+/).some(part => part.startsWith(w.replace(/^maths$/, 'math')))));
    const here = focused?.isConnected ? focused : null;
    const subject = named.length === 1 ? named[0] : !words.length && here?.dataset.subject;
    if (!subject) {
      // An unrelated reply to "which subject" is handled as a normal request
      if (answering && !wanted) return false;
      asking = true;
      say(`Which subject? ${all.join(', ')}.`);
      return true;
    }
    const list = column(subject);
    if (!list.length) { say(`${subject} is locked for you on this sheet.`); return true; }
    pending = null;
    mark(null);
    run = { subject, box: null };
    // Begin at the box you are on, otherwise at the first blank one
    const from = list.indexOf(here);
    prompt(from >= 0 ? from : Math.max(0, list.findIndex(b => b.value === '')), 'Say each score, or skip, back, undo or stop. ');
    return true;
  };
  // Turns speech such as "forty five, 67, absent" into scores; null if any word is not a score
  const UNITS = [...SMALL, 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const toValues = text => {
    const words = text.replace(/^(score |it is |its )/, '').split(/[\s-]+/).filter(w => w && w !== 'and');
    const out = [];
    for (let k = 0; k < words.length; k++) {
      const w = words[k], ten = TENS.indexOf(w), unit = UNITS.indexOf(w);
      if (/^\d+(\.\d+)?$/.test(w)) out.push(w);
      else if (w === 'absent' || (w === 'a' && words.length === 1)) out.push('ABS');
      else if (w === 'exempt') out.push('EXC');
      else if ((w === 'a' || w === 'one') && words[k + 1] === 'hundred') { out.push('100'); k++; }
      else if (w === 'hundred') out.push('100');
      else if (ten >= 0) {
        const next = UNITS.indexOf(words[k + 1]);
        out.push(String((ten + 2) * 10 + (next > 0 && next < 10 ? (k++, next) : 0)));
      } else if (unit >= 0) out.push(String(unit));
      else return null;
    }
    return out.length ? out : null;
  };
  const write = (box, value) => {
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return box.value === value;
  };
  const left = boxes => { const n = boxes.filter(b => b.value === '').length; return n ? `${n} still blank.` : 'No blanks left.'; };
  const runStep = q => {
    if (!run) {
      // A score box is already selected: a bare number (or "absent") goes straight into it
      const bare = q !== 'a' && toValues(q)?.length === 1;
      if (!bare || pending || choices.length || !focused?.isConnected || focused.disabled || focused.readOnly) return false;
      run = { subject: focused.dataset.subject, box: focused };
    }
    const boxes = column(run.subject), i = boxes.indexOf(run.box);
    if (/^(stop|finish|done|cancel|exit)\b/.test(q)) { endRun(`Stopped. ${left(boxes)} Your entries are kept as a draft.`); return true; }
    if (i < 0) { endRun('The sheet has changed. Start entering again.'); return true; }
    if (/^(skip|next|pass)\b/.test(q)) { prompt(i + 1); return true; }
    if (/^(back|previous|go back)\b/.test(q)) { prompt(i - 1); return true; }
    if (/^(repeat|again|who)\b/.test(q)) { prompt(i); return true; }
    if (/^(how many|what is left)\b/.test(q)) { say(left(boxes)); return true; }
    if (/^undo\b/.test(q)) {
      const last = run.history?.pop();
      if (!last) { say('Nothing to undo.'); return true; }
      last.forEach(([box, old]) => { if (box.isConnected && !box.disabled) write(box, old); });
      prompt(boxes.indexOf(last[0][0]), 'Undone. ');
      return true;
    }
    const jump = q.match(/^jump to (.+)/);
    if (jump) {
      const words = jump[1].split(/\s+/);
      const found = boxes.filter(b => words.every(w => b.closest('tr')?.dataset.name.includes(w)));
      if (found.length === 1) prompt(boxes.indexOf(found[0]));
      else say(found.length ? 'More than one learner matches. Say the fuller name.' : 'I cannot find that learner on this sheet.');
      return true;
    }
    if (/^(open|go to)\b/.test(q)) { mark(null); run = null; return false; }
    const values = toValues(q);
    if (!values) { say('Say a score, absent, exempt, skip, back, undo or stop.'); return true; }
    if (values.length > boxes.length - i) { say(`Only ${boxes.length - i} learners are left. Say the scores again.`); return true; }
    // Check them all before writing any, so one wrong score does not shift the rest
    const bad = values.findIndex((v, k) => Number(v) > (Number(boxes[i + k].getAttribute('max')) || 100));
    if (bad >= 0) { say(`${values[bad]} is more than ${Number(boxes[i + bad].getAttribute('max')) || 100}. Nothing entered. Say it again.`); return true; }
    const done = [];
    for (const [k, value] of values.entries()) {
      const box = boxes[i + k], old = box.value;
      if (!write(box, value)) break;
      done.push([box, old]);
    }
    if (done.length) (run.history ||= []).push(done);
    if (done.length < values.length) { prompt(i + done.length, 'The portal did not accept that. '); return true; }
    const spoken = values.map(v => v === 'ABS' ? 'Absent' : v === 'EXC' ? 'Exempt' : v).join(', ');
    prompt(i + values.length, `${spoken}. `);
    return true;
  };

  let original = '';
  // Say why the AI failed, and show the technical message in the chat for troubleshooting
  const aiFailed = e => {
    console.warn('AI:', e);
    const detail = String(e?.message || e);
    const why = /429|quota|exhausted|rate.?limit/i.test(detail) ? 'The free AI limit is used up for now. Wait a minute, or try tomorrow.'
      : /app.?check|recaptcha|401|403|permission|unauthori/i.test(detail) ? 'The security check refused the request. Check the App Check setup and the domain on the key.'
      : /404|not found|not supported/i.test(detail) ? 'The AI model was not found.'
      : /503|500|overload|unavailable/i.test(detail) ? 'The AI service is busy. Try again shortly.'
      : /fetch|network|offline|import/i.test(detail) ? 'I could not reach the AI service. Check your internet.'
      : 'I could not answer just now.';
    talking = false;
    say(why);
    toggle(true);
    bubble('Technical detail: ' + detail.slice(0, 400));
  };
  const act = q => {
    if (runStep(q) || startRun(q) || confirmScore(q) || scoreCommand(q)) return;
    // Learner requests come before the AI, so a long one never sends a name to Gemini
    const learner = !window.kaiImage && !/\b(quiz|lesson|exercises?|questions?|activit(y|ies)|scheme)\b/.test(q) && (q.match(/^(?:how is|how has|explain|tell me about) (?!(?:the|our|my|a|an|this) )(.+?)(?:'s|’s)? (?:doing|performing|performed|performance)\b/) || q.match(LEARNER));
    if (learner) return findLearner(learner[1]);
    if (RECAPTCHA_SITE_KEY && (window.kaiImage || q.split(/\s+/).length > 12)) {
      note('Thinking…', 3000);
      stop(); talking = true;
      return askAI(original).then(say, aiFailed);
    }
    if (choices.length) {
      const word = q.replace(/^(open |select |choose )?(the )?(number |option )?/, '').replace(/ (one|record|please)$/, '');
      const n = /^\d+$/.test(word) ? +word : NUMBERS[word];
      // Ignore the list once the search window has been closed
      if (!document.getElementById('search-modal')?.classList.contains('on') || !choices[0].isConnected) choices = [];
      else if (/^(cancel|stop)\b/.test(q)) { choices = []; window.closeSmartSearch?.(); return say('Cancelled'); }
      else if (n) return choices[n - 1] ? openChoice(choices[n - 1]) : say(`Say a number from 1 to ${choices.length}`);
    }
    if (/(guide me|tour|walk me through|show me around|how.*use.*portal)/.test(q)) return startTour();
    if (/^(stop|cancel)\b/.test(q) && !/listening/.test(q)) return endTour();
    if (/(stop listening|go to sleep|turn off)/.test(q)) { set(false); return say('Goodbye'); }
    if (/what(’|'| i)?s? (the )?time\b|what time is it|time now/.test(q)) return say('It is ' + new Date().toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit' }));
    if (/reopen|school open/.test(q)) {
      const days = Math.ceil((new Date(2027, 0, 4) - Date.now()) / 86400000);
      return say(days > 0 ? `Schools reopen in ${days} ${days === 1 ? 'day' : 'days'}` : 'Schools reopened on 4 January 2027');
    }
    const sum = q.match(/(\d+(?:\.\d+)?)\s*(?:\/|out of|over)\s*(\d+(?:\.\d+)?)/);
    if (sum && +sum[2] > 0) return say(`That is ${(100 * sum[1] / sum[2]).toFixed(1)} percent`);
    if (/scroll down|go down/.test(q)) return scrollBy({ top: innerHeight * 0.8, behavior: 'smooth' });
    if (/scroll up|go up/.test(q)) return scrollBy({ top: -innerHeight * 0.8, behavior: 'smooth' });
    const asked = /^(please |can you )*(open|go to|switch to|show( me)?|take me to)\s+(the )?/;
    if (asked.test(q)) {
      const name = q.replace(asked, '').trim();
      const item = findSection(name);
      if (!item) {
        const page = name.length > 2 && Object.keys(LINKS).find(k => k.includes(name) || name.includes(k));
        if (!page) return say('I could not find that section');
        // A voice command cannot open a new tab by itself, so show a link to tap
        return window.notify?.(`<a href="${A + LINKS[page]}" target="_blank" rel="noopener">Tap to open ${page}</a>`, 'info', 8000, false);
      }
      item.el.click();
      return say('Opening ' + item.name);
    }
    const known = window.SCHOOL_FACTS.find(f => f[0].test(q));
    if (known) return say(known[1]);
    if (!typed && !/^(who|what|when|where|why|how|which|can you|could you|define|explain|tell|give|help|please|translate|start a)\b/.test(q)) return;
    if (RECAPTCHA_SITE_KEY) {
      note('Thinking…', 3000);
      stop(); talking = true;
      return askAI(original).then(say, aiFailed);
    }
    const topic = q.match(/^(?:what is|what are|define|explain)\s+(?:a |an |the )?(.+)/);
    if (topic && !/\b(our|my|kanyadet|teacher|learner|pupil|student|parent)\b/.test(q)) return lookUp(topic[1]);
    say('I cannot answer that yet. My AI answers are not switched on.');
  };
  const hear = raw => {
    const q = raw.toLowerCase().replace(/[,?!]|\.(?!\d)/g, '').trim().replace(/^(hey|hi|okay|ok) assist\w*\s*/, '');
    original = raw;
    // Show what was heard, so a misheard word is easy to spot
    if (!typed && q && document.getElementById('kaiBox')?.hidden === false) bubble(q, true);
    // Skip long background talk
    if (q && (typed || (run && toValues(q)) || q.split(/\s+/).length <= 9 || /^(who|what|when|where|why|how|which|can|could|is|are|do|does|define|explain|tell|give|help|introduce|guide|open|please)\b/.test(q))) act(q);
  };
  const set = value => { on = value; paint(); on ? listen() : stop(); };
  btn.onclick = () => { if (marked) return endTour(); set(!on); try { on ? localStorage.removeItem('kaiMicOff') : localStorage.setItem('kaiMicOff', '1'); } catch (e) {} if (on) say('I am listening. Just speak'); };
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : listen());
  paint();
  if (!Speech) btn.hidden = true;

  // ===== Chat window: typing, photos, quizzes and lesson help =====
  document.head.insertAdjacentHTML('beforeend', `<style>
#kaiOpen{position:fixed;right:16px;bottom:calc(146px + env(safe-area-inset-bottom,0px));z-index:15000;width:52px;height:52px;border:0;border-radius:50%;font-size:22px;cursor:pointer;background:#0f4c81;box-shadow:0 10px 30px rgba(0,0,0,.3)}
#kaiBox{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:15001;width:min(410px,calc(100vw - 24px));height:min(620px,calc(100dvh - 90px));display:flex;flex-direction:column;overflow:hidden;border-radius:20px;background:#fff;color:#132238;box-shadow:0 24px 60px rgba(0,0,0,.35);font-size:14px}
#kaiBox[hidden]{display:none}
#kaiBox header{display:flex;gap:8px;align-items:center;padding:12px 14px;color:#fff;font-weight:800;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d)}
#kaiBox header span{flex:1}
#kaiBox header button{border:0;border-radius:999px;padding:6px 10px;background:rgba(255,255,255,.22);color:#fff;cursor:pointer}
#kaiLog{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.kai-m{max-width:88%;align-self:flex-start;padding:10px 13px;border-radius:14px;background:#eef4fa;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5}
.kai-m.me{align-self:flex-end;background:#0f4c81;color:#fff}
#kaiChips{display:flex;gap:6px;overflow-x:auto;padding:0 12px 8px;flex-shrink:0}
#kaiChips button,.kai-m button{white-space:nowrap;border:1px solid #cbd9e8;border-radius:999px;padding:5px 11px;background:#fff;color:#0f4c81;cursor:pointer}
#kaiForm{display:flex;gap:6px;padding:10px;border-top:1px solid #e3ebf3}
#kaiForm input[type=text]{flex:1;min-width:0;border:1px solid #cbd9e8;border-radius:12px;padding:10px;font:inherit;background:#fff;color:#132238}
#kaiForm label,#kaiForm>button{display:grid;place-items:center;border:0;border-radius:12px;padding:0 12px;background:#0f4c81;color:#fff;cursor:pointer}
@media print{#kaiBox,#kaiOpen{display:none}}
</style>`);
  document.body.insertAdjacentHTML('beforeend', `<button type="button" id="kaiOpen" aria-label="Open assistant chat">💬</button>
<div id="kaiBox" role="dialog" aria-label="Assistant chat" hidden>
<header><span>Kanyadet Assistant</span><button type="button" id="kaiMute">🔊</button><button type="button" id="kaiNew">New</button><button type="button" id="kaiClose" aria-label="Close">×</button></header>
<div id="kaiLog" aria-live="polite"></div><div id="kaiChips"></div>
<form id="kaiForm"><label title="Attach a photo of study material">📷<input type="file" id="kaiFile" accept="image/*" hidden></label><input type="text" id="kaiIn" autocomplete="off" placeholder="Ask or type a command…" aria-label="Your question"><button>Send</button></form></div>`);
  const $ = id => document.getElementById(id);
  const toggle = open => { $('kaiBox').hidden = !open; $('kaiOpen').hidden = open; if (open) $('kaiIn').focus(); };
  const send = text => {
    bubble(text, true);
    typed = true;
    hear(text);
    typed = false;
  };
  $('kaiOpen').onclick = () => toggle(true);
  $('kaiClose').onclick = () => toggle(false);
  $('kaiNew').onclick = () => { kaiChat = null; window.kaiImage = null; $('kaiLog').textContent = ''; speechSynthesis?.cancel(); };
  $('kaiMute').onclick = () => { muted = !muted; if (muted) speechSynthesis?.cancel(); $('kaiMute').textContent = muted ? '🔇' : '🔊'; };
  $('kaiForm').onsubmit = e => { e.preventDefault(); const text = $('kaiIn').value.trim(); $('kaiIn').value = ''; if (text) send(text); };
  $('kaiFile').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4e6) return bubble('That photo is too large. Use one under 4 MB.');
    const reader = new FileReader();
    reader.onload = () => {
      window.kaiImage = { inlineData: { mimeType: file.type, data: reader.result.split(',')[1] } };
      bubble('Photo attached. Type your question about it. Do not send photos showing learners or their names.');
    };
    reader.readAsDataURL(file);
  };
  [['Portal tour', 'guide me through the portal'], ['Revision quiz', 'Start a revision quiz. Ask me the grade and subject, then ask one question at a time and mark my answers.'],
   ['Lesson plan', 'Help me draft a CBC lesson plan. Ask me for the grade, learning area and strand.'], ['Exercises', 'Create practice exercises with answers. Ask me the grade and topic.'],
   ['Report comments', 'Write sample teacher remarks for a learner at each of the four CBC performance levels.'], ['Kiswahili', 'Tafadhali zungumza nami kwa Kiswahili.']]
    .forEach(([label, text]) => $('kaiChips').appendChild(Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: () => send(text) })));
  bubble('Hello! Type or tap the microphone. I can guide you, open sections, find learners, quiz you and draft lesson material. In Quick Entry, try: start entering English.');

  // Greets whoever is signed in to the portal and turns the microphone on.
  // She knows the person from their sign-in, not from the sound of their voice.
  let greeted = '';
  const read = (store, key) => { try { return window[store].getItem(key); } catch (e) { return null; } };
  const greet = name => {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const wantsMic = Speech && !read('localStorage', 'kaiMicOff');
    const text = `${part}, ${name}. I am your Kanyadet assistant.${wantsMic ? ' Just speak.' : ''}`;
    // The microphone starts listening after the greeting, so she does not hear herself
    const start = () => { if (wantsMic && greeted) set(true); };
    const begin = () => {
      if (!wantsMic) return say(text);
      // Unlocks audio inside the click (needed on iPhone)
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));
      // Ask for the microphone first, then introduce
      Promise.resolve(navigator.mediaDevices?.getUserMedia({ audio: true }))
        .then(s => s?.getTracks().forEach(t => t.stop()))
        .catch(() => {})
        .finally(() => { if (greeted === name) say(text, start); });
    };
    if (navigator.userActivation?.hasBeenActive) return begin();
    // Nothing is shown or heard until the first click on the screen
    const first = e => {
      removeEventListener('click', first, true);
      if (greeted !== name) return;
      if (e.target === btn) {
        if (!wantsMic) return; // the button turns the mic on itself
        e.stopPropagation(); // do not toggle it as well
      }
      begin();
    };
    addEventListener('click', first, true);
  };
  setInterval(() => {
    const name = window._currentUser?.name || '';
    if (name === greeted) return;
    greeted = name;
    if (name) greet(name);
    else set(false); // signed out: stop listening
  }, 1500);
})();