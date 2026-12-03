// Presenter screen: create a session, show the QR, run the questions, reveal, leaderboard.
import { connect, isLocal, setupHelp, SetupError, params } from './backend.js';
import {
  $, $$, esc, loadIndex, loadSet, flatten, joinUrl, prettyBase, qrSvg, LETTERS, ranked, ordinal,
  confetti, download, csvRow,
} from './common.js';

const view = $('#view'), controls = $('#controls'), statusEl = $('#status'), corner = $('#corner');
// host   – the full presenter screen (big display)
// remote – the same controls laid out for your phone, while the slides stay on the shared screen
// screen – read-only mirror for a Web Viewer box on a slide: nothing to click
const MODE = window.RQ_MODE || params.get('mode') || 'host';
const REMOTE = MODE === 'remote', SCREEN = MODE === 'screen';
if (REMOTE) document.body.classList.add('remote');
if (SCREEN) document.body.classList.add('screen');
const SAVED = 'rq-host-' + (isLocal ? 'local' : 'live');
let api, code = '', set = null, Q = [], dur = 20;
let state = null, players = {}, board = {}, answers = {};
let unsub = [], ansUnsub = null, ansKey = '', tickTimer = null, allTimer = null, revealing = false;
let showCorner = true, lastFinalConfetti = '', connected = true;

const P = (sub = '') => `quiz/s/${code}${sub ? '/' + sub : ''}`;
const nPlayers = () => (SCREEN ? (state && state.np) || 0 : Object.keys(players).length);
const nAnswers = () => (SCREEN ? (state && state.n) || 0 : Object.keys(answers).length);
const isPerm = e => /permission|denied/i.test(String((e && (e.code || e.message)) || ''));

// ── start-up ────────────────────────────────────────────────────────────────
start();

async function start() {
  renderStatus();
  view.innerHTML = '<div class="setup"><h1>Connecting…</h1></div>';
  try {
    api = await connect(SCREEN ? 'screen' : 'host');
  } catch (e) {
    return showProblem(e);
  }
  api.onConnection(c => { connected = c; renderStatus(); });
  if (!(await api.waitConnected(12000))) return showProblem(new SetupError('offline'));
  if (SCREEN) return watchAsScreen();
  const saved = readSaved();
  if (saved && saved.code) {
    try {
      const s = await api.get(`quiz/s/${saved.code}`);
      if (s && s.host === api.uid) return openSession(saved.code, s);
    } catch (e) { /* not ours or gone */ }
  }
  renderSetup();
}

function readSaved() { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } }

function renderStatus() {
  const bits = [];
  if (isLocal) bits.push('<span class="chip"><span class="dot test"></span>Local test mode</span>');
  else if (api) bits.push(`<span class="chip"><span class="dot ${connected ? '' : 'off'}"></span>${connected ? 'Live' : 'Reconnecting…'}</span>`);
  if (code) bits.push(`<span class="chip">Code <b>${code}</b></span>`, `<span class="chip">${nPlayers()} joined</span>`);
  statusEl.innerHTML = bits.join('');
}

// ── set-up screens ──────────────────────────────────────────────────────────
function showProblem(err) {
  const [title, text] = setupHelp(err);
  controls.innerHTML = '';
  view.innerHTML = `
    <div class="setup">
      <h1>Live quiz set-up</h1>
      <div class="notice"><b>${esc(title)}</b><br>${esc(text)}</div>
      <p>You can try the whole thing now in <a href="host.html?local=1">local test mode</a> – open the join link in
      other tabs of this browser to play as several people. Staff can also <a href="practice.html">practise on their own</a>.</p>
      <div class="card" style="padding:1.1em 1.4em${err && err.code === 'rules' ? ';display:none' : ''}">
        <b>Firebase set-up (about 10 minutes, once)</b>
        <ol class="steps">
          <li>Go to <b>console.firebase.google.com</b> → Add project (Google Analytics not needed).</li>
          <li>Build → <b>Realtime Database</b> → Create database → location <b>Belgium (europe-west1)</b> → start in <b>locked mode</b>.</li>
          <li>Realtime Database → <b>Rules</b> → paste everything from <b>database.rules.json</b> → Publish.</li>
          <li>Build → <b>Authentication</b> → Get started → Sign-in method → <b>Anonymous</b> → Enable.</li>
          <li>Project settings (cog) → Your apps → Web <b>&lt;/&gt;</b> → register the app → copy the <b>firebaseConfig</b>.</li>
          <li>On GitHub, open <b>firebase-config.js</b> → edit → replace <code>null</code> with the config (check it has <b>databaseURL</b>) → Commit.</li>
          <li>Wait a minute for GitHub Pages, then reload this page.</li>
        </ol>
      </div>
      <div><button class="btn" id="retry">Try again</button></div>
    </div>`;
  $('#retry').onclick = () => (err && err.code === 'code-in-use' && api ? renderSetup() : location.reload());
}

async function renderSetup() {
  code = ''; state = null; renderStatus(); corner.classList.add('hidden'); document.body.classList.remove('with-corner');
  let index = [];
  try { index = await loadIndex(); } catch (e) { index = [{ id: 'part3', title: 'Access Part 3 · Renal dialysis catheters', code: '3333', timing: 'Round 1: 30 seconds · Round 2: 20 seconds' }]; }
  const want = params.get('set');
  const opts = index.map(s => `<option value="${esc(s.id)}" ${s.id === want ? 'selected' : ''}>${esc(s.title)}${s.questions ? ` – ${s.questions} questions` : ''}</option>`).join('');
  view.innerHTML = `
    <div class="setup">
      <h1>Start a live quiz</h1>
      ${isLocal ? '<div class="notice"><b>Local test mode.</b> Everything stays in this browser. Open the join link in other tabs to play as several people – handy for a dry run. For the real session, use the page without <code>?local=1</code>.</div>' : ''}
      <div class="grid">
        <label>Quiz<select id="setSel">${opts}</select></label>
        <label id="durBox">Seconds per question<select id="durSel">
          ${[10, 15, 20, 30, 45].map(s => `<option value="${s}" ${s === 20 ? 'selected' : ''}>${s} seconds</option>`).join('')}
        </select></label>
        <p class="muted hidden" id="timing" style="margin:0;align-self:end"></p>
        <label>Quiz code<input id="codeIn" inputmode="numeric" maxlength="4" pattern="[0-9]*" autocomplete="off"></label>
        <p class="muted" style="margin:0;align-self:end">Keep the code that’s printed on the slides so their QR codes work. Clear it for a random code.</p>
      </div>
      <p class="muted">Staff join on their phones with a QR code or a 4-digit code. Their answers are anonymous – only the nickname they choose appears on the leaderboard. 1 point per correct answer; ties go to the faster player.</p>
      <div><button class="btn" id="create" data-primary>Create session</button></div>
      <p class="muted">Not presenting? <a href="practice.html">Practise on your own</a>.</p>
    </div>`;
  controls.innerHTML = '';
  const fillCode = () => {
    const it = index.find(x => x.id === $('#setSel').value);
    $('#codeIn').value = (it && it.code) || '';
    const t = it && it.timing;                    // this quiz sets its own timer for each round
    $('#durBox').classList.toggle('hidden', !!t);
    $('#timing').classList.toggle('hidden', !t);
    $('#timing').innerHTML = t ? `<b>Timer:</b> ${esc(t)} – set by the quiz, to match the slides` : '';
  };
  fillCode();
  $('#setSel').onchange = fillCode;
  $('#create').onclick = async () => {
    $('#create').disabled = true;
    const c = $('#codeIn').value.replace(/\D/g, '');
    try { await createSession($('#setSel').value, +$('#durSel').value, c.length === 4 ? c : ''); }
    catch (e) { showProblem(e instanceof SetupError ? e : new SetupError('rules', e.message)); }
  };
}

async function createSession(setId, seconds, fixed = '') {
  set = await loadSet(setId);
  Q = flatten(set);
  dur = seconds;
  let lastErr = null;
  for (let attempt = 0; attempt < (fixed ? 1 : 6); attempt++) {
    const c = fixed || String(1000 + Math.floor(Math.random() * 9000));
    const data = {
      host: api.uid, set: setId, title: set.title, dur, created: api.TS(),
      state: { phase: 'lobby', r: -1, q: -1, qk: '', dur, startAt: 0, title: set.title, total: Q.length },
    };
    try {
      await api.set(`quiz/s/${c}`, data);
      localStorage.setItem(SAVED, JSON.stringify({ code: c }));
      return openSession(c, data);
    } catch (e) {
      lastErr = e;
      if (!isPerm(e)) break;
    }
  }
  if (fixed && isPerm(lastErr)) throw new SetupError('code-in-use');
  throw new SetupError('rules', lastErr && (lastErr.code || lastErr.message));
}

async function openSession(c, data) {
  code = c;
  if (!set || set.id !== data.set) { set = await loadSet(data.set); Q = flatten(set); }
  dur = data.dur || 20;
  $('#setTitle').textContent = set.title;
  unsub.forEach(f => f()); unsub = [];
  unsub.push(api.watch(P('state'), s => { state = s; onState(); }));
  unsub.push(api.watch(P('players'), p => { players = p || {}; onPlayers(); }));
  unsub.push(api.watch(P('board'), b => { board = b || {}; if (state && ['scores', 'final'].includes(state.phase)) render(); }));
  if (!tickTimer) tickTimer = setInterval(tick, 200);
}

// ── reacting to the database ────────────────────────────────────────────────
let lastSig = '';
const sigOf = st => JSON.stringify({ ...st, n: 0, np: 0 });
function countsOnly() {               // true when only the answered/joined counts changed
  const sig = sigOf(state);
  const same = sig === lastSig;
  lastSig = sig;
  return same;
}
function refreshCounts() {
  renderStatus();
  updateAnswered();
  updateLobbyNames();
}

function onState() {
  if (!state) {                         // session deleted
    localStorage.removeItem(SAVED);
    unsub.forEach(f => f()); unsub = [];
    if (ansUnsub) { ansUnsub(); ansUnsub = null; ansKey = ''; }
    lastSig = '';
    return renderSetup();
  }
  if (countsOnly()) return refreshCounts();
  clearTimeout(allTimer); allTimer = null;
  if (state.qk !== ansKey) {
    if (ansUnsub) ansUnsub();
    ansKey = state.qk || ''; answers = {};
    ansUnsub = ansKey ? api.watch(P(`answers/${ansKey}`), a => { answers = a || {}; onAnswers(); }) : null;
  }
  render();
}

let countTimer = null;
function publishCounts() {          // the read-only screen can't read players/answers, so the host shares the counts
  if (SCREEN || !state || !code) return;
  clearTimeout(countTimer);
  countTimer = setTimeout(() => {
    const np = Object.keys(players).length, n = Object.keys(answers).length;
    if (state && (state.np !== np || state.n !== n)) api.update(P(), { 'state/np': np, 'state/n': n }).catch(() => {});
  }, 300);
}

function onPlayers() {
  renderStatus();
  publishCounts();
  if (!state) return;
  if (state.phase === 'lobby' || state.phase === 'scores') updateLobbyNames();
  if (state.phase === 'question') updateAnswered();
}

function onAnswers() {
  publishCounts();
  if (!state) return;
  if (state.phase === 'question') {
    updateAnswered();
    const n = nPlayers();
    if (n > 0 && nAnswers() >= n && !allTimer) {
      const at = $('#acount');
      if (at) at.textContent = 'Everyone has answered!';
      allTimer = setTimeout(reveal, 1300);
    }
  }
}

function tick() {
  if (!state || state.phase !== 'question') return;
  const rem = (state.startAt || 0) + (state.dur || dur) * 1000 - api.now();
  const secs = Math.max(0, Math.ceil(rem / 1000));
  const t = $('#secs'), ring = $('#ring');
  if (t) t.textContent = secs;
  if (ring) {
    const C = 2 * Math.PI * 45;
    ring.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, rem / ((state.dur || dur) * 1000)))));
    ring.style.stroke = secs <= 5 ? '#ff6b5e' : '#ffb81c';
  }
  if (rem <= 0 && !SCREEN) reveal();
}

// ── actions ─────────────────────────────────────────────────────────────────
async function startQuestion(i) {
  const q = Q[i];
  clearTimeout(allTimer); allTimer = null;
  await api.update(P(), {
    [`answers/q${i}`]: null,
    [`played/q${i}`]: null,
    'state/phase': 'question', 'state/q': i, 'state/qk': 'q' + i, 'state/r': q.ri,
    'state/startAt': api.TS(), 'state/dur': q.secs || dur,      // the round's own timer, if the quiz sets one
    'state/text': q.q, 'state/opts': q.options,
    'state/num': `Question ${i + 1} of ${Q.length}`,
    'state/rt': `Round ${q.ri + 1} · ${q.roundTitle}`,
    'state/correct': null, 'state/stats': null, 'state/why': null, 'state/src': null,
    'state/n': 0, 'state/np': Object.keys(players).length,
  });
}

async function reveal() {
  if (revealing || !state || state.phase !== 'question') return;
  revealing = true;
  clearTimeout(allTimer); allTimer = null;
  const i = state.q, qk = state.qk, q = Q[i];
  try {
    const all = (await api.get(P('answers'))) || {};
    const played = (await api.get(P('played'))) || {};
    played[qk] = state.startAt;
    const stats = [0, 0, 0, 0];
    Object.values(all[qk] || {}).forEach(a => { if (a && a.c >= 0 && a.c < 4) stats[a.c]++; });
    await api.update(P(), {
      'state/phase': 'reveal', 'state/correct': q.answer, 'state/stats': stats,
      'state/why': q.why, 'state/src': q.source || '',
      [`played/${qk}`]: state.startAt,
      board: computeBoard(all, played),
    });
  } catch (e) {
    console.error(e);
  } finally {
    revealing = false;
  }
}

function computeBoard(all, played) {
  const b = {};
  for (const [uid, p] of Object.entries(players)) b[uid] = { n: (p && p.n) || 'Player', s: 0, t: 0 };
  for (const [qk, startAt] of Object.entries(played)) {
    const q = Q[+qk.slice(1)];
    if (!q) continue;
    for (const [uid, a] of Object.entries(all[qk] || {})) {
      if (!b[uid]) b[uid] = { n: (players[uid] && players[uid].n) || 'Player', s: 0, t: 0 };
      if (a && a.c === q.answer) { b[uid].s += 1; b[uid].t += Math.max(0, (a.at || startAt) - startAt); }
    }
  }
  return b;
}

const setPhase = p => api.update(P(), { 'state/phase': p });

function nextRound() {
  const played = state && state.r >= 0 ? state.r : -1;
  return Math.min(played + 1, set.rounds.length - 1);
}
const firstOfRound = r => Q.findIndex(q => q.ri === r);

async function endSession() {
  if (!confirm('End this session and delete its answers and scores?')) return;
  const c = code;
  localStorage.removeItem(SAVED);
  try { await api.remove(`quiz/s/${c}`); } catch (e) { console.warn(e); }
  location.reload();
}

function exportCsv() {
  api.get(P('answers')).then(all => {
    all = all || {};
    const lines = [csvRow([`${set.title} – results`, new Date().toLocaleString('en-GB'), `code ${code}`]), '',
      csvRow(['Question', 'Round', 'Question text', 'Correct answer', 'Answers', '% correct', 'A', 'B', 'C', 'D'])];
    Q.forEach((q, i) => {
      const a = Object.values(all['q' + i] || {});
      const st = [0, 0, 0, 0]; a.forEach(x => { if (x && x.c >= 0 && x.c < 4) st[x.c]++; });
      const pct = a.length ? Math.round(100 * st[q.answer] / a.length) + '%' : '';
      lines.push(csvRow([i + 1, q.ri + 1, q.q, LETTERS[q.answer], a.length, pct, ...st]));
    });
    lines.push('', csvRow(['Place', 'Nickname', 'Points', 'Time on correct answers (s)']));
    ranked(board).forEach(r => lines.push(csvRow([r.place, r.n, r.s, (r.t / 1000).toFixed(1)])));
    download(`quiz-results-${set.id}-${new Date().toISOString().slice(0, 10)}.csv`, lines.join('\n'));
  });
}

function copyLink() {
  const url = joinUrl(code);
  (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
    () => toast('Join link copied – paste it into the Teams chat'),
    () => prompt('Copy the join link:', url));
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'chip';
  t.style.cssText = 'position:fixed;left:50%;bottom:5.5em;transform:translateX(-50%);background:#fff;color:#003087;padding:.7em 1.2em;z-index:30';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

function fullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.();
}

// ── rendering ───────────────────────────────────────────────────────────────
function render() {
  if (!state) return;
  renderStatus();
  const ph = state.phase;
  if (REMOTE) return renderRemote();
  if (SCREEN) controls.innerHTML = '';
  corner.classList.toggle('hidden', !(showCorner && (ph === 'question' || ph === 'reveal')));
  document.body.classList.toggle('with-corner', !corner.classList.contains('hidden'));
  if (!corner.classList.contains('hidden') && corner.dataset.code !== code) {
    corner.innerHTML = qrSvg(joinUrl(code)) + `<div>Join · code</div><b>${code}</b>`;
    corner.dataset.code = code;
  }
  if (ph === 'lobby') renderLobby();
  else if (ph === 'question') renderQuestion();
  else if (ph === 'reveal') renderReveal();
  else if (ph === 'scores') renderScores();
  else if (ph === 'final') renderFinal();
  if (SCREEN) controls.innerHTML = '';
}

function btn(label, id, cls = '', primary = false) {
  return `<button class="btn ${cls}" id="${id}" ${primary ? 'data-primary' : ''}>${label}</button>`;
}

function renderLobby() {
  const nr = nextRound();
  view.innerHTML = `
    <div class="lobby">
      <div class="card qrcard">${qrSvg(joinUrl(code))}
        <div class="url">${esc(prettyBase())}</div>
        <div class="code">then enter the code<b>${code}</b></div>
      </div>
      <div>
        <h1>${esc(set.title)}</h1>
        <p class="sub">Scan the QR code with your phone camera, or go to <b>${esc(prettyBase())}</b> and type the code.
        Anonymous – only the nickname you choose shows on the leaderboard.</p>
        <div class="count"><span class="n" id="pcount">${nPlayers()}</span> joined</div>
        <div class="names" id="names"></div>
      </div>
    </div>`;
  updateLobbyNames();
  controls.innerHTML = `
    <div class="left">${btn('Copy join link', 'copy', 'ghost')}${btn('Full screen', 'fs', 'ghost')}</div>
    <div class="right">${set.rounds.map((r, i) => btn(`Start round ${i + 1}`, 'r' + i, i === nr ? '' : 'ghost', i === nr)).join('')}</div>`;
  $('#copy').onclick = copyLink; $('#fs').onclick = fullscreen;
  set.rounds.forEach((r, i) => { $('#r' + i).onclick = () => startQuestion(firstOfRound(i)); });
}

function updateLobbyNames() {
  const pc = $('#pcount'); if (pc) pc.textContent = nPlayers();
  const box = $('#names'); if (!box) return;
  const names = Object.values(players).map(p => (p && p.n) || 'Player');
  const shown = names.slice(-48);
  box.innerHTML = shown.map(n => `<span>${esc(n)}</span>`).join('') +
    (names.length > shown.length ? `<span>+${names.length - shown.length} more</span>` : '');
}

function optsHtml(q, revealMode) {
  const stats = state.stats || [0, 0, 0, 0];
  const total = stats.reduce((a, b) => a + b, 0);
  return `<div class="opts">${q.options.map((o, k) => {
    const right = revealMode && k === q.answer, wrong = revealMode && k !== q.answer;
    const pct = total ? Math.round((100 * stats[k]) / total) : 0;
    return `<div class="opt ${right ? 'right' : ''} ${wrong ? 'wrong' : ''}">
      ${revealMode ? `<div class="fill" data-w="${pct}"></div>` : ''}
      <span class="L ${LETTERS[k]}">${right ? '✓' : LETTERS[k]}</span>
      <span class="txt">${esc(o)}</span>
      ${revealMode ? `<span class="pct">${stats[k]} · ${pct}%</span>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function renderQuestion() {
  const q = Q[state.q];
  const C = 2 * Math.PI * 45;
  view.innerHTML = `
    <div class="qhead">
      <div><span class="tag">${esc(state.rt || '')}</span><span class="qnum">${esc(state.num || '')}</span></div>
      <div class="timer"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="8"/>
        <circle id="ring" cx="50" cy="50" r="45" fill="none" stroke="#ffb81c" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><div class="t" id="secs">${state.dur || dur}</div></div>
    </div>
    <div class="question">${esc(q.q)}</div>
    ${optsHtml(q, false)}
    <div class="answered"><span id="acount"></span><div class="progress"><i id="abar"></i></div></div>`;
  updateAnswered();
  controls.innerHTML = `
    <div class="left">${btn(showCorner ? 'Hide QR' : 'Show QR', 'qr', 'ghost')}<span class="hint">Space = reveal now</span></div>
    <div class="right">${btn('Reveal answer', 'rev', '', true)}</div>`;
  $('#qr').onclick = () => { showCorner = !showCorner; render(); };
  $('#rev').onclick = reveal;
  tick();
}

function updateAnswered() {
  const a = $('#acount'), bar = $('#abar');
  if (!a) return;
  const n = nPlayers(), k = nAnswers();
  if (!allTimer) a.textContent = `${k} of ${n} answered`;
  if (bar) bar.style.width = (n ? Math.min(100, (100 * k) / n) : 0) + '%';
}

function renderReveal() {
  const q = Q[state.q];
  const last = q.qi === q.roundSize - 1, lastAll = state.q === Q.length - 1;
  const stats = state.stats || [0, 0, 0, 0];
  const total = stats.reduce((a, b) => a + b, 0);
  const pc = total ? Math.round((100 * stats[q.answer]) / total) : 0;
  view.innerHTML = `
    <div class="qhead">
      <div><span class="tag">${esc(state.rt || '')}</span><span class="qnum">${esc(state.num || '')}</span></div>
      <div class="chip" style="font-size:1.1em">${total ? `${pc}% got it right` : 'No answers'}</div>
    </div>
    <div class="question">${esc(q.q)}</div>
    ${optsHtml(q, true)}
    <div class="card why"><b>✓ Answer ${LETTERS[q.answer]}:</b> ${esc(q.options[q.answer])}<br>${esc(q.why)}
      ${q.source ? `<span class="src">Source: ${esc(q.source)}</span>` : ''}</div>`;
  requestAnimationFrame(() => $$('.fill').forEach(f => { f.style.width = f.dataset.w + '%'; }));
  const label = lastAll ? 'Final results' : last ? `Round ${q.ri + 1} scores` : 'Next question';
  controls.innerHTML = `
    <div class="left">${btn(showCorner ? 'Hide QR' : 'Show QR', 'qr', 'ghost')}<span class="hint">Space = ${label.toLowerCase()}</span></div>
    <div class="right">${btn(label, 'next', '', true)}</div>`;
  $('#qr').onclick = () => { showCorner = !showCorner; render(); };
  $('#next').onclick = () => {
    if (lastAll) setPhase('final');
    else if (last) setPhase('scores');
    else startQuestion(state.q + 1);
  };
}

function boardRows(rows, from = 0, max = 10) {
  return `<div class="rows">${rows.slice(from, from + max).map((r, i) => `
    <div class="row ${r.place === 1 ? 'top1' : ''}" style="animation-delay:${i * 0.08}s">
      <span class="p">${ordinal(r.place)}</span><span>${esc(r.n)}</span><span class="s">${r.s} pt${r.s === 1 ? '' : 's'}</span>
    </div>`).join('')}</div>`;
}

function renderScores() {
  const rows = ranked(board);
  const r = state.r, nr = nextRound();
  view.innerHTML = `
    <div class="board">
      <h1>Round ${r + 1} scores</h1>
      <p class="sub">${rows.length} playing · 1 point per correct answer · ties go to the faster player</p>
      ${rows.length ? boardRows(rows) : '<p class="sub">No players yet.</p>'}
      ${r + 1 < set.rounds.length ? `<p class="sub" style="margin-top:1.2em">Next: Round ${r + 2} · ${esc(set.rounds[r + 1].title)} – later in the session</p>` : ''}
    </div>`;
  const lastRound = r >= set.rounds.length - 1;
  controls.innerHTML = `
    <div class="left">${btn('Lobby / QR', 'lob', 'ghost')}${btn('Full screen', 'fs', 'ghost')}</div>
    <div class="right">${set.rounds.map((rd, i) => btn(`Start round ${i + 1}`, 'r' + i, i === nr && !lastRound ? '' : 'ghost', i === nr && !lastRound)).join('')}
      ${btn('Final results', 'fin', lastRound ? '' : 'ghost', lastRound)}</div>`;
  $('#lob').onclick = () => setPhase('lobby');
  $('#fs').onclick = fullscreen;
  $('#fin').onclick = () => setPhase('final');
  set.rounds.forEach((rd, i) => { $('#r' + i).onclick = () => startQuestion(firstOfRound(i)); });
}

function renderFinal() {
  const rows = ranked(board);
  const pod = k => rows[k] ? `<div class="nm">${esc(rows[k].n)}</div>` : '<div class="nm">&nbsp;</div>';
  const pts = k => rows[k] ? `<div class="pts">${rows[k].s} pt${rows[k].s === 1 ? '' : 's'}</div>` : '<div class="pts">&nbsp;</div>';
  view.innerHTML = `
    <div class="board final">
      <h1>And the winners are…</h1>
      <p class="sub">${esc(set.title)} · ${Q.length} questions · 1 point per correct answer</p>
      <div class="podium">
        <div class="pod p2">${pod(1)}<div class="blk">2</div>${pts(1)}</div>
        <div class="pod p1">${pod(0)}<div class="blk">1</div>${pts(0)}</div>
        <div class="pod p3">${pod(2)}<div class="blk">3</div>${pts(2)}</div>
      </div>
      ${rows.length > 3 ? boardRows(rows, 3, 4) : ''}
    </div>`;
  if (lastFinalConfetti !== code) { lastFinalConfetti = code; setTimeout(() => confetti(4200), 1900); }
  controls.innerHTML = `
    <div class="left">${btn('Back to scores', 'sc', 'ghost')}${btn('Download results (CSV)', 'csv', 'ghost')}</div>
    <div class="right">${btn('End session', 'end', 'danger')}</div>`;
  $('#sc').onclick = () => setPhase('scores');
  $('#csv').onclick = exportCsv;
  $('#end').onclick = endSession;
}

// ── keyboard ────────────────────────────────────────────────────────────────
addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'PageDown') {
    const b = $('[data-primary]');
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
  } else if (e.key === 'f' || e.key === 'F') fullscreen();
  else if ((e.key === 'q' || e.key === 'Q') && state) { showCorner = !showCorner; render(); }
});


// ── read-only screen (for a Web Viewer box on a slide) ─────────────────────
async function watchAsScreen() {
  code = (params.get('s') || '').replace(/\D/g, '').slice(0, 4);
  if (!code) {
    try { const idx = await loadIndex(); code = (idx[0] && idx[0].code) || ''; } catch (e) { code = ''; }
  }
  view.innerHTML = `<div class="setup"><h1>Waiting for the quiz…</h1><p class="sub muted">Code ${esc(code)} – it appears here as soon as the presenter opens it.</p></div>`;
  let loaded = '';
  api.watch(P('state'), async s => {
    state = s;
    if (!state) {
      view.innerHTML = `<div class="setup"><h1>Waiting for the quiz…</h1><p class="sub muted">Code ${esc(code)} – it appears here as soon as the presenter opens it.</p></div>`;
      corner.classList.add('hidden');
      return;
    }
    if (loaded !== (s.title || '')) {
      try {
        const idx = await loadIndex();
        const it = idx.find(x => x.title === s.title) || idx.find(x => x.code === code) || idx[0];
        set = await loadSet(it.id); Q = flatten(set); loaded = s.title || '';
        $('#setTitle').textContent = set.title;
      } catch (e) { console.warn(e); }
    }
    if (set) { if (countsOnly()) refreshCounts(); else render(); }
  });
  api.watch(P('board'), b => { board = b || {}; if (state && set && ['scores', 'final', 'reveal'].includes(state.phase)) render(); });
  if (!tickTimer) tickTimer = setInterval(tick, 200);
}

// ── remote (your phone) ─────────────────────────────────────────────────────
function renderRemote() {
  corner.classList.add('hidden');
  const ph = state.phase, q = state.q >= 0 ? Q[state.q] : null;
  const np = nPlayers(), na = nAnswers();
  const rows = ranked(board);
  const head = `<div class="rm-head"><span class="chip">Code <b>${code}</b></span><span class="chip">${np} joined</span></div>`;
  let body = '', buttons = '';
  const roundBtns = (hl) => set.rounds.map((r, i) =>
    btn(`Start round ${i + 1}`, 'r' + i, i === hl ? '' : 'ghost', i === hl)).join('');
  if (ph === 'lobby') {
    const nr = nextRound();
    body = `<h2>Ready</h2><p class="muted">Staff join with the QR code on the slides (code ${code}).</p>
      <div class="names" id="names"></div>`;
    buttons = roundBtns(nr);
  } else if (ph === 'question') {
    body = `<div class="rm-tag">${esc(state.rt || '')} · ${esc(state.num || '')}</div>
      <div class="rm-big"><span id="secs">${state.dur || dur}</span><small>s</small></div>
      <div class="rm-sub" id="acount">${na} of ${np} answered</div>
      <div class="rm-q">${esc(q ? q.q : '')}</div>`;
    buttons = btn('Reveal now', 'rev', '', true);
  } else if (ph === 'reveal') {
    const st = state.stats || [0, 0, 0, 0], tot = st.reduce((a, b) => a + b, 0);
    const pc = tot ? Math.round(100 * st[q.answer] / tot) : 0;
    const last = q.qi === q.roundSize - 1, lastAll = state.q === Q.length - 1;
    body = `<div class="rm-tag">${esc(state.rt || '')} · ${esc(state.num || '')}</div>
      <div class="rm-big">${tot ? pc + '<small>%</small>' : '–'}</div>
      <div class="rm-sub">${tot ? `got it right (${st[q.answer]} of ${tot})` : 'no answers'} · answer ${LETTERS[q.answer]}</div>
      <div class="rm-bars">${st.map((v, k) => `<div class="${k === q.answer ? 'ok' : ''}"><b>${LETTERS[k]}</b><i style="width:${tot ? (100 * v / tot) : 0}%"></i><span>${v}</span></div>`).join('')}</div>`;
    const label = lastAll ? 'Final results' : last ? `Round ${q.ri + 1} scores` : 'Next question';
    buttons = btn(label, 'next', '', true);
  } else if (ph === 'scores' || ph === 'final') {
    body = `<h2>${ph === 'final' ? 'Final results' : `Round ${state.r + 1} scores`}</h2>
      <ol class="rm-top">${rows.slice(0, 5).map(r => `<li><b>${ordinal(r.place)}</b> ${esc(r.n)} <span>${r.s} pt${r.s === 1 ? '' : 's'}</span></li>`).join('') || '<li>No players yet</li>'}</ol>`;
    buttons = ph === 'final'
      ? btn('Download results (CSV)', 'csv', 'ghost') + btn('End session', 'end', 'danger')
      : roundBtns(state.r + 1 < set.rounds.length ? state.r + 1 : -1) + btn('Final results', 'fin', state.r >= set.rounds.length - 1 ? '' : 'ghost', state.r >= set.rounds.length - 1);
  }
  if (ph !== 'final') buttons += btn('End session (start fresh)', 'end', 'danger');
  view.innerHTML = `<div class="rm">${head}${body}<div class="rm-btns">${buttons}</div></div>`;
  controls.innerHTML = '';
  if (ph === 'lobby') updateLobbyNames();
  set.rounds.forEach((r, i) => { const b = $('#r' + i); if (b) b.onclick = () => startQuestion(firstOfRound(i)); });
  const on = (id, f) => { const b = $('#' + id); if (b) b.onclick = f; };
  on('rev', reveal);
  on('fin', () => setPhase('final'));
  on('csv', exportCsv);
  on('end', endSession);
  on('next', () => {
    const q2 = Q[state.q];
    if (state.q === Q.length - 1) setPhase('final');
    else if (q2.qi === q2.roundSize - 1) setPhase('scores');
    else startQuestion(state.q + 1);
  });
}
