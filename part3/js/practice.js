// Self-paced practice: no Firebase, nothing saved anywhere.
import { params } from './backend.js';
import { $, $$, esc, LETTERS, loadIndex, loadSet, flatten } from './common.js';

const app = $('#app'), sc = $('#sc');
let set, Q = [], i = 0, score = 0, missed = [];

init();

async function init() {
  const want = params.get('set');
  let index = [];
  try { index = await loadIndex(); } catch (e) { /* fall back below */ }
  if (!want && index.length > 1) return choose(index);
  try {
    set = await loadSet(want || (index[0] && index[0].id) || 'part3');
  } catch (e) {
    app.innerHTML = '<h1>Quiz not found</h1><p class="muted">Check the link and try again.</p>';
    return;
  }
  intro();
}

function choose(index) {
  app.innerHTML = `<h1>Choose a quiz</h1><div class="pbtns">${index.map(s =>
    `<a class="pbtn A" style="text-decoration:none" href="?set=${encodeURIComponent(s.id)}"><span>${esc(s.title)}</span></a>`).join('')}</div>`;
}

function intro() {
  Q = flatten(set); i = 0; score = 0; missed = [];
  sc.classList.add('hidden');
  app.innerHTML = `
    <h1>${esc(set.title)}</h1>
    <p class="muted big">${Q.length} questions in ${set.rounds.length} rounds. Take your time – each answer comes with the reason and its source.</p>
    <button class="btn" id="go">Start</button>`;
  $('#go').onclick = show;
}

function show() {
  const q = Q[i];
  sc.textContent = `${score} / ${i}`; sc.classList.remove('hidden');
  app.innerHTML = `
    <div class="ptimer"><span>Round ${q.ri + 1} · ${esc(q.roundTitle)}</span><span>${i + 1} of ${Q.length}</span></div>
    <div class="pq">${esc(q.q)}</div>
    <div class="pbtns">${q.options.map((o, k) =>
      `<button class="pbtn ${LETTERS[k]}" data-k="${k}"><span class="L">${LETTERS[k]}</span><span>${esc(o)}</span></button>`).join('')}</div>
    <div id="fb"></div>`;
  $$('.pbtn').forEach(b => { b.onclick = () => pick(+b.dataset.k); });
}

function pick(k) {
  const q = Q[i], ok = k === q.answer;
  if (ok) score++; else missed.push(i);
  $$('.pbtn').forEach(b => {
    const n = +b.dataset.k;
    b.disabled = true;
    b.classList.add(n === q.answer ? 'correct' : 'incorrect');
    if (n === k) b.classList.add('mine');
    if (n === q.answer) b.querySelector('.L').textContent = '✓';
  });
  sc.textContent = `${score} / ${i + 1}`;
  $('#fb').innerHTML = `
    <div class="result ${ok ? 'ok' : 'no'}" style="margin-top:16px"><h2>${ok ? 'Correct!' : `Not quite – it’s ${LETTERS[q.answer]}`}</h2></div>
    <div class="pwhy">${esc(q.why)}${q.source ? `<span class="src">Source: ${esc(q.source)}</span>` : ''}</div>
    <button class="btn" id="next" style="margin-top:16px">${i + 1 < Q.length ? 'Next question' : 'See my score'}</button>`;
  $('#next').onclick = () => { i++; if (i < Q.length) show(); else done(); };
  $('#next').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function done() {
  sc.textContent = `${score} / ${Q.length}`;
  app.innerHTML = `
    <div class="rank"><div class="muted">Your score</div><div class="place">${score}/${Q.length}</div></div>
    ${missed.length ? `<h2>Worth another look</h2><div class="pbtns">${missed.map(m =>
      `<div class="pwhy"><b>${esc(Q[m].q)}</b><br>✓ ${esc(Q[m].options[Q[m].answer])}</div>`).join('')}</div>`
      : '<p class="big" style="text-align:center">Full marks – well done!</p>'}
    <button class="btn" id="again" style="margin-top:18px">Try again</button>`;
  $('#again').onclick = intro;
}
