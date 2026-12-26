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
// Open questions go to Gemini (free tier works on Spark). Paste your reCAPTCHA Enterprise site key to switch it on.
const RECAPTCHA_SITE_KEY = '';
const FB = {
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
      systemInstruction: 'You are the Kanyadet assistant, a friendly female-voiced AI helper in the Results Portal of Kanyadet Primary and Junior School, Kenya (CBC). Answer any suitable question, including revision and lesson ideas. Your answer is read aloud: use at most three short sentences and no markdown. You cannot see marks or records. If you do not know something about the school or portal, say so.'
    }).startChat();
  }
  return (await kaiChat.sendMessage(q)).response.text().replace(/[*#_`]/g, '');
}

(() => {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) return;
  let on = false, rec, talking = false;
  const btn = document.body.appendChild(Object.assign(document.createElement('button'), { type: 'button' }));
  btn.style.cssText = 'position:fixed;right:16px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:15000;width:52px;height:52px;border:0;border-radius:50%;font-size:22px;cursor:pointer;background:linear-gradient(135deg,#0f4c81,#3f8fc5,#ffb84d);box-shadow:0 10px 30px rgba(0,0,0,.3)';
  const esc = t => t.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  const note = (text, ms = 5000) => window.notify ? window.notify(esc(text), 'info', ms, false) : console.log(text);
  const stop = () => { const r = rec; rec = null; r?.abort(); };
  const paint = () => {
    btn.textContent = on ? '🔴' : '🎙️';
    btn.title = btn.ariaLabel = on ? 'Voice assistant is listening. Tap to turn off' : 'Turn on voice assistant';
  };
  const listen = () => {
    if (!on || rec || talking || document.hidden) return;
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
    note(text);
    if (!window.speechSynthesis) return after && setTimeout(after, 5000);
    talking = true; stop();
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
  const LEARNER = /^(?:please |can you )*(?:find|search(?: for)?|look up|(?:what (?:is|are) |show(?: me)? |give me )?(?:the )?(?:marks|results?|details|information|info) (?:for|of|about|on)|(?:student|learner|pupil)(?: named| called)?|who is(?! the | a | an | your ))\s+(.+)/;
  let choices = [];
  const NUMBERS = { one: 1, won: 1, first: 1, two: 2, to: 2, too: 2, second: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4, five: 5, fifth: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const LEVELS = { EE: 'exceeding expectations', ME: 'meeting expectations', AE: 'approaching expectations', BE: 'below expectations' };
  const openChoice = item => {
    const [, info, avg, level] = item.children;
    const [name, details] = [...info.children].map(c => c.textContent.trim());
    const band = level?.textContent.trim() || '';
    choices = [];
    item.click();
    say(`${name}. ${details.replace(/·/g, ',')}. Average ${avg.textContent.trim()}. ${LEVELS[band.slice(0, 2)] || band}.`);
  };
  const findLearner = name => {
    choices = [];
    if (!window.openSmartSearch) return say('Please sign in first.');
    window.openSmartSearch();
    const box = document.getElementById('smart-search-input'), modal = document.getElementById('search-modal');
    if (!box || !modal?.classList.contains('on')) return say('Learner search is not available on this account.');
    box.value = name.replace(/(’|')s\b/g, '').replace(/^(student|learner|pupil) /, '').trim();
    window.runSmartSearch(box.value);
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

  const act = q => {
    if (choices.length) {
      const word = q.replace(/^(open |select |choose )?(the )?(number |option )?/, '').replace(/ (one|record|please)$/, '');
      const n = /^\d+$/.test(word) ? +word : NUMBERS[word];
      // Ignore the list once the search window has been closed
      if (!document.getElementById('search-modal')?.classList.contains('on') || !choices[0].isConnected) choices = [];
      else if (/^(cancel|stop)\b/.test(q)) { choices = []; window.closeSmartSearch?.(); return say('Cancelled'); }
      else if (n) return choices[n - 1] ? openChoice(choices[n - 1]) : say(`Say a number from 1 to ${choices.length}`);
    }
    const learner = q.match(LEARNER);
    if (learner) return findLearner(learner[1]);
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
    if (RECAPTCHA_SITE_KEY) {
      note('Thinking…', 3000);
      stop(); talking = true;
      return askAI(q).then(say, e => { console.warn('AI:', e); say('I could not answer just now. Please try again.'); });
    }
    const topic = q.match(/^(?:what is|what are|define|explain)\s+(?:a |an |the )?(.+)/);
    if (topic && !/\b(our|my|kanyadet|teacher|learner|pupil|student|parent)\b/.test(q)) return lookUp(topic[1]);
    say('I cannot answer that yet. My AI answers are not switched on.');
  };
  const hear = raw => {
    const q = raw.toLowerCase().replace(/[,?!]|\.(?!\d)/g, '').trim().replace(/^(hey|hi|okay|ok) assist\w*\s*/, '');
    // Skip long background talk
    if (q && (q.split(/\s+/).length <= 9 || /^(who|what|when|where|why|how|which|can|could|is|are|do|does|define|explain|tell|give|help|introduce|guide|open|please)\b/.test(q))) act(q);
  };
  const set = value => { on = value; paint(); on ? listen() : stop(); };
  btn.onclick = () => { if (marked) return endTour(); set(!on); if (on) say('I am listening. Just speak'); };
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : listen());
  paint();

  // Introduce herself once per visit. Browsers only allow speech after a tap or key press.
  const INTRO = 'Hello, I am your Kanyadet assistant. I can open portal pages, answer school questions and work out percentages. Tap the microphone to talk to me.';
  let met = false;
  try { met = !!sessionStorage.getItem('kaiMet'); } catch (e) {}
  if (met) return;
  setTimeout(() => {
    window.notify ? window.notify(esc(INTRO) + ' <a href="#" data-kai-tour>Guide me through the portal</a>', 'info', 12000, false) : note(INTRO);
    const speak = e => {
      removeEventListener('pointerdown', speak, true);
      removeEventListener('keydown', speak, true);
      try { sessionStorage.setItem('kaiMet', '1'); } catch (err) {}
      if (e.target !== btn && window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(INTRO);
        u.lang = 'en-GB';
        speechSynthesis.speak(u);
      }
    };
    addEventListener('pointerdown', speak, true);
    addEventListener('keydown', speak, true);
  }, 2500);
})();
