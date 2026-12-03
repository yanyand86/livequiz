// Phone page: join with a code, pick a nickname, answer, see results.
import { connect, isLocal, params, setupHelp } from './backend.js';
import { $, $$, esc, LETTERS, randomName, cleanName, ranked, ordinal, confetti } from './common.js';

const app = $('#app'), links = $('#links'), meBox = $('#me'), banner = $('#banner');
const code = (params.get('s') || '').replace(/\D/g, '').slice(0, 4);
const localQ = isLocal ? '&local=1' : '';
let api, me = null, state = null, board = {}, mine = null, mineKey = '', mineUnsub = null;
let tickTimer = null, sending = false, lastConfetti = '', seenState = false, hadState = false;
const P = (sub = '') => `quiz/s/${code}${sub ? '/' + sub : ''}`;

links.innerHTML = `<a href="practice.html${isLocal ? '?local=1' : ''}">Practise on your own</a>`;

if (!code) landing(); else join();

function landing() {
  app.innerHTML = `
    <h1>Join the quiz</h1>
    <p class="muted">Type the 4-digit code on the presenter’s screen.</p>
    <label class="field">Code<input class="code" id="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" autofocus></label>
    <button class="btn" id="go">Join</button>`;
  const go = () => {
    const c = $('#code').value.replace(/\D/g, '');
    if (c.length === 4) location.search = `?s=${c}${localQ}`;
    else $('#code').focus();
  };
  $('#go').onclick = go;
  $('#code').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#code').addEventListener('input', e => { if (e.target.value.replace(/\D/g, '').length === 4) go(); });
}

async function join() {
  app.innerHTML = '<div class="wait"><div class="pulse">⏳</div><h2>Connecting…</h2></div>';
  try {
    api = await connect('player');
  } catch (e) {
    const [title, text] = setupHelp(e);
    app.innerHTML = `<h1>Can’t connect</h1><div class="notice"><b>${esc(title)}</b><br>${esc(text)}</div>
      <p class="muted">You can still <a href="practice.html">practise on your own</a>.</p>`;
    return;
  }
  api.onConnection(c => banner.classList.toggle('hidden', c));
  try { me = await api.get(P(`players/${api.uid}`)); } catch (e) { me = null; }
  api.watch(P('state'), s => { state = s; seenState = true; render(); },
    () => { app.innerHTML = notFound(); });
  api.watch(P('board'), b => { board = b || {}; if (state && ['reveal', 'scores', 'final'].includes(state.phase)) render(); });
  tickTimer = setInterval(tick, 250);
}

function notFound() {
  return `<h1>Quiz ${esc(code)} not found</h1>
    <p class="muted">Check the 4-digit code on the presenter’s screen.</p>
    <a class="btn" style="display:block;text-align:center;text-decoration:none" href="./${isLocal ? '?local=1' : ''}">Enter the code again</a>`;
}

function nameForm() {
  const saved = localStorage.getItem('rq-name');
  app.innerHTML = `
    <h1>Pick a nickname</h1>
    <p class="muted">Only your nickname shows on the leaderboard – nobody sees what you answer.</p>
    <label class="field">Nickname<input id="nm" maxlength="24" value="${esc(saved || randomName())}" autocomplete="off"></label>
    <button class="btn" id="join">Join the quiz</button>
    <p class="muted" style="text-align:center"><a href="#" id="rnd">Give me a random one</a></p>`;
  $('#rnd').onclick = e => { e.preventDefault(); $('#nm').value = randomName(); };
  const go = async () => {
    const n = cleanName($('#nm').value) || randomName();
    $('#join').disabled = true;
    try {
      await api.set(P(`players/${api.uid}`), { n, j: api.TS() });
      localStorage.setItem('rq-name', n);
      me = { n };
      render();
    } catch (e) {
      $('#join').disabled = false;
      app.insertAdjacentHTML('beforeend', '<p class="notice">Couldn’t join – check the code and try again.</p>');
    }
  };
  $('#join').onclick = go;
  $('#nm').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}

function watchMine() {
  const key = state && state.qk ? state.qk : '';
  if (key === mineKey) return;
  if (mineUnsub) mineUnsub();
  mineKey = key; mine = null;
  mineUnsub = key ? api.watch(P(`answers/${key}/${api.uid}`), a => { mine = a; render(); }) : null;
}

function myRank() {
  const rows = ranked(board);
  const i = rows.findIndex(r => r.uid === api.uid);
  return i < 0 ? null : { ...rows[i], of: rows.length };
}

function render() {
  if (!seenState) return;
  if (!state) {
    app.innerHTML = hadState
      ? `<div class="wait"><div class="pulse">🏁</div><h1>The quiz has ended</h1><p class="muted big">Thanks for playing!</p></div>`
      : `<div class="wait"><div class="pulse">⏳</div><h1>Quiz ${esc(code)} isn’t open yet</h1>
         <p class="muted big">Keep this page open – it starts as soon as the presenter opens the quiz.</p>
         <p class="muted">Wrong code? <a href="./${isLocal ? '?local=1' : ''}">Enter it again</a></p></div>`;
    return;
  }
  hadState = true;
  if (!me) { meBox.classList.add('hidden'); if (!$('#nm')) nameForm(); return; }
  meBox.textContent = me.n; meBox.classList.remove('hidden');
  watchMine();
  const ph = state.phase;
  if (ph === 'lobby') return waiting(state.r >= 0 ? 'Next round later in the session' : 'You’re in!',
    'Watch the presenter’s screen – the questions will appear here.');
  if (ph === 'question') return question();
  if (ph === 'reveal') return reveal();
  if (ph === 'scores') return scores();
  if (ph === 'final') return final();
}

function waiting(title, text) {
  app.innerHTML = `<div class="wait"><div class="pulse">👀</div><h1>${esc(title)}</h1><p class="muted big">${esc(text)}</p></div>`;
}

function remaining() {
  return (state.startAt || 0) + (state.dur || 20) * 1000 - api.now();
}

function question() {
  const rem = remaining();
  const answered = mine && typeof mine.c === 'number';
  const closed = rem <= 0;
  app.innerHTML = `
    <div class="ptimer"><span>${esc(state.num || '')}</span><span class="secs" id="psecs">${Math.max(0, Math.ceil(rem / 1000))}</span></div>
    <div class="pq">${esc(state.text || '')}</div>
    <div class="pbtns">${(state.opts || []).map((o, k) => `
      <button class="pbtn ${LETTERS[k]} ${answered && mine.c !== k ? 'dim' : ''} ${answered && mine.c === k ? 'mine' : ''}"
        data-k="${k}" ${answered || closed ? 'disabled' : ''}><span class="L">${LETTERS[k]}</span><span>${esc(o)}</span></button>`).join('')}
    </div>
    <p class="muted" style="text-align:center;margin-top:16px" id="pmsg">${answered ? '🔒 Locked in – watch the screen for the answer.' : closed ? '⏱ Time’s up!' : 'Tap your answer.'}</p>`;
  $$('.pbtn').forEach(b => { b.onclick = () => answer(+b.dataset.k); });
}

async function answer(k) {
  if (sending || (mine && typeof mine.c === 'number')) return;
  sending = true;
  $$('.pbtn').forEach(b => { b.disabled = true; b.classList.toggle('dim', +b.dataset.k !== k); b.classList.toggle('mine', +b.dataset.k === k); });
  try {
    await api.set(P(`answers/${state.qk}/${api.uid}`), { c: k, at: api.TS() });
    if (navigator.vibrate) navigator.vibrate(30);
  } catch (e) {
    const m = $('#pmsg');
    if (m) m.textContent = '⏱ Too late – that question has closed.';
  } finally {
    sending = false;
  }
}

function tick() {
  if (!state || state.phase !== 'question') return;
  const rem = remaining();
  const el = $('#psecs');
  if (el) el.textContent = Math.max(0, Math.ceil(rem / 1000));
  if (rem <= 0 && !(mine && typeof mine.c === 'number') && !$('.pbtn:disabled')) question();
}

function reveal() {
  const k = state.correct;
  const got = mine && typeof mine.c === 'number' ? mine.c : null;
  const ok = got === k;
  const rk = myRank();
  const cls = got === null ? 'none' : ok ? 'ok' : 'no';
  const em = got === null ? '⏱' : ok ? '🎉' : '💡';
  const head = got === null ? 'No answer this time' : ok ? 'Correct!' : 'Not quite';
  app.innerHTML = `
    <div class="result ${cls}"><div class="em">${em}</div><h2>${head}</h2>
      <div>The answer is <b>${LETTERS[k]}</b>: ${esc((state.opts || [])[k] || '')}</div></div>
    <div class="pwhy">${esc(state.why || '')}${state.src ? `<span class="src">Source: ${esc(state.src)}</span>` : ''}</div>
    ${rk ? `<div class="score"><span>${rk.s} point${rk.s === 1 ? '' : 's'}</span><span>${ordinal(rk.place)} of ${rk.of}</span></div>` : ''}`;
}

function scores() {
  const rk = myRank();
  app.innerHTML = `
    <div class="rank"><div class="muted">Round ${(state.r || 0) + 1} done – you’re</div>
      <div class="place">${rk ? ordinal(rk.place) : '–'}</div>
      <div class="muted">${rk ? `of ${rk.of} · ${rk.s} point${rk.s === 1 ? '' : 's'}` : ''}</div></div>
    <div class="wait" style="padding-top:0"><p class="muted big">Next round later in the session – keep this page open.</p></div>`;
}

function final() {
  const rk = myRank();
  const top = rk && rk.place <= 3;
  app.innerHTML = `
    <div class="rank"><div class="muted">Final result – you’re</div>
      <div class="place">${rk ? ordinal(rk.place) : '–'}</div>
      <div class="muted">${rk ? `of ${rk.of} · ${rk.s} point${rk.s === 1 ? '' : 's'}` : ''}</div></div>
    <div class="wait" style="padding-top:0"><h2>${top ? 'On the podium – well done! 🏆' : 'Thanks for playing!'}</h2>
      <p class="muted">Every answer is explained in today’s slides.</p></div>`;
  if (top && lastConfetti !== code) { lastConfetti = code; confetti(3500); }
}
