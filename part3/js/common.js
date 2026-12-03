import qrcode from '../vendor/qrcode.mjs';
import { isLocal } from './backend.js';

export const LETTERS = ['A', 'B', 'C', 'D'];
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function loadIndex() {
  const r = await fetch('sets/index.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Could not load sets/index.json');
  return r.json();
}

export async function loadSet(id) {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('Bad quiz name');
  const r = await fetch(`sets/${id}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Could not load sets/${id}.json`);
  return r.json();
}

// Flatten rounds → questions with numbering
export function flatten(set) {
  const out = [];
  set.rounds.forEach((rd, ri) => rd.questions.forEach((q, qi) => out.push({
    ...q, ri, qi, roundTitle: rd.title, roundSize: rd.questions.length, secs: rd.seconds || 0,
  })));
  out.forEach((q, i) => { q.i = i; q.total = out.length; });
  return out;
}

export function joinUrl(code) {
  const u = new URL('./', location.href);
  u.search = '';
  u.hash = '';
  if (code) u.searchParams.set('s', code);
  if (isLocal) u.searchParams.set('local', '1');
  return u.toString();
}

export function prettyBase() {
  const u = new URL('./', location.href);
  return (u.host + u.pathname).replace(/\/$/, '');
}

export function qrSvg(text, title = 'QR code to join the quiz') {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true, title });
}

const ADJ = ['Calm', 'Swift', 'Bright', 'Steady', 'Brave', 'Sharp', 'Gentle', 'Keen', 'Quick', 'Bold',
  'Clever', 'Cool', 'Happy', 'Lucky', 'Mighty', 'Nimble', 'Smart', 'Sunny', 'Super', 'Witty'];
const NOUN = ['Lumen', 'Cuff', 'Tunnel', 'Clamp', 'Lock', 'Sheath', 'Nephron', 'Atrium', 'Kidney', 'Filter',
  'Catheter', 'Flow', 'Pump', 'Line', 'Tracker', 'Dialyser'];
export function randomName() {
  const p = a => a[Math.floor(Math.random() * a.length)];
  return `${p(ADJ)} ${p(NOUN)} ${10 + Math.floor(Math.random() * 90)}`;
}

export function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

// Leaderboard order: most points, then fastest total time on correct answers, then name.
export function sortBoard(board) {
  return Object.entries(board || {})
    .map(([uid, v]) => ({ uid, n: v.n || 'Player', s: v.s || 0, t: v.t || 0 }))
    .sort((a, b) => b.s - a.s || a.t - b.t || a.n.localeCompare(b.n));
}

// Rank with ties sharing a place (same points and same time)
export function ranked(board) {
  const rows = sortBoard(board);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.place = prev && prev.s === r.s && prev.t === r.t ? prev.place : i + 1;
  });
  return rows;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function fmtSecs(ms) {
  return (Math.max(0, ms) / 1000).toFixed(1) + ' s';
}

// Small confetti burst on a full-screen canvas (skipped if the user prefers reduced motion)
export function confetti(duration = 3500) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  const W = (c.width = innerWidth * devicePixelRatio), H = (c.height = innerHeight * devicePixelRatio);
  const cols = ['#FFB81C', '#41B6E6', '#009639', '#ED8B00', '#AE2573', '#ffffff', '#005EB8'];
  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * W, y: -Math.random() * H * 0.5, r: (4 + Math.random() * 6) * devicePixelRatio,
    vx: (Math.random() - 0.5) * 3 * devicePixelRatio, vy: (2 + Math.random() * 4) * devicePixelRatio,
    a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3, c: cols[Math.floor(Math.random() * cols.length)],
  }));
  const t0 = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, W, H);
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.a += b.va; b.vy += 0.04 * devicePixelRatio;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.fillStyle = b.c;
      ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2); ctx.restore();
    }
    if (t - t0 < duration) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function csvRow(cells) {
  return cells.map(c => {
    const s = String(c ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',');
}
