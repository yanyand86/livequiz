// Two interchangeable back ends with the same small API:
//   firebase – the real live quiz (Realtime Database + Anonymous sign-in)
//   local    – test mode: host and players in tabs of ONE browser, no set-up (?local=1)
//
// API: { mode, uid, TS(), now(), onConnection(fn), watch(path, cb, onErr),
//        get(path), set(path, value), update(path, obj), remove(path) }

import { firebaseConfig } from '../firebase-config.js';

export const params = new URLSearchParams(location.search);
export const isLocal = params.get('local') === '1';

export class SetupError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail || ''; }
}

export async function connect(role) {
  if (isLocal) return localBackend(role);
  const c = firebaseConfig;
  if (!c || !c.apiKey || !c.projectId) throw new SetupError('not-configured');
  if (!c.databaseURL) throw new SetupError('no-database-url');
  return firebaseBackend(c);
}

function withTimeout(promise, ms, code) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new SetupError(code)), ms); })])
    .finally(() => clearTimeout(t));
}

async function firebaseBackend(cfg) {
  let fb;
  try {
    fb = await import('../vendor/firebase-12.19.0.js');
  } catch (e) {
    throw new SetupError('sdk-blocked', e.message);
  }
  const app = fb.initializeApp(cfg);
  const auth = fb.getAuth(app);
  let user;
  try {
    user = await withTimeout(new Promise((resolve, reject) => {
      let done = false;
      const stop = fb.onAuthStateChanged(auth, u => {
        if (u && !done) { done = true; stop(); resolve(u); }
      });
      fb.signInAnonymously(auth).catch(err => { if (!done) { done = true; stop(); reject(err); } });
    }), 20000, 'auth-timeout');
  } catch (e) {
    if (e instanceof SetupError) throw e;
    const code = String(e.code || '');
    if (code.includes('operation-not-allowed') || code.includes('admin-restricted')) throw new SetupError('anon-off', code);
    if (code.includes('network-request-failed')) throw new SetupError('network', code);
    if (code.includes('api-key') || code.includes('invalid-api-key')) throw new SetupError('bad-key', code);
    if (code.includes('unauthorized-domain') || code.includes('requests-from-referer')) throw new SetupError('domain', code);
    throw new SetupError('auth-other', code || e.message);
  }

  const db = fb.getDatabase(app);
  const r = p => fb.ref(db, p);
  let offset = 0;
  let connected = false;
  const conn = new Set();
  fb.onValue(r('.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  fb.onValue(r('.info/connected'), s => {
    connected = !!s.val();
    conn.forEach(f => f(connected));
  });

  return {
    mode: 'firebase',
    uid: user.uid,
    TS: () => fb.serverTimestamp(),
    now: () => Date.now() + offset,
    onConnection(f) { conn.add(f); f(connected); return () => conn.delete(f); },
    watch(p, cb, onErr) {
      return fb.onValue(r(p), s => cb(s.val()), e => { if (onErr) onErr(e); else console.warn(p, e); });
    },
    async get(p) { return (await fb.get(r(p))).val(); },
    set: (p, v) => fb.set(r(p), v),
    update: (p, v) => fb.update(r(p), v),
    remove: p => fb.remove(r(p)),
    waitConnected(ms = 10000) {
      if (connected) return Promise.resolve(true);
      return new Promise(res => {
        const t = setTimeout(() => { conn.delete(f); res(false); }, ms);
        const f = c => { if (c) { clearTimeout(t); conn.delete(f); res(true); } };
        conn.add(f);
      });
    },
  };
}

// ── Local test mode ──────────────────────────────────────────────────────────
function localBackend(role) {
  const KEY = 'rq-local-db';
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('rq-local') : null;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const keys = p => p.split('/').filter(Boolean);
  const getAt = (t, p) => keys(p).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), t);
  const setAt = (t, p, v) => {
    const ks = keys(p);
    let o = t;
    for (let i = 0; i < ks.length - 1; i++) {
      if (typeof o[ks[i]] !== 'object' || o[ks[i]] === null) o[ks[i]] = {};
      o = o[ks[i]];
    }
    if (v === null || v === undefined) delete o[ks[ks.length - 1]];
    else o[ks[ks.length - 1]] = v;
  };
  const resolveTS = v => JSON.parse(JSON.stringify(v ?? null),
    (k, x) => (x && typeof x === 'object' && x['.sv'] === 'timestamp' ? Date.now() : x));
  const watchers = new Set();
  const notify = () => {
    const t = read();
    for (const w of watchers) {
      const v = getAt(t, w.p);
      const s = JSON.stringify(v ?? null);
      if (s !== w.last) { w.last = s; w.cb(v ?? null); }
    }
  };
  const save = t => { localStorage.setItem(KEY, JSON.stringify(t)); if (bc) bc.postMessage(1); notify(); };
  if (bc) bc.onmessage = notify;
  window.addEventListener('storage', e => { if (e.key === KEY) notify(); });
  const store = role === 'host' ? localStorage : sessionStorage;   // players and the screen: one identity per tab
  let uid = store.getItem('rq-local-uid-' + role);
  if (!uid) { uid = role + '-' + Math.random().toString(36).slice(2, 10); store.setItem('rq-local-uid-' + role, uid); }

  return {
    mode: 'local',
    uid,
    TS: () => ({ '.sv': 'timestamp' }),
    now: () => Date.now(),
    onConnection(f) { f(true); return () => {}; },
    watch(p, cb) {
      const w = { p, cb, last: undefined };
      watchers.add(w);
      setTimeout(notify, 0);
      return () => watchers.delete(w);
    },
    async get(p) { return getAt(read(), p) ?? null; },
    async set(p, v) { const t = read(); setAt(t, p, resolveTS(v)); save(t); },
    async update(p, obj) {
      const t = read();
      for (const [k, v] of Object.entries(obj)) setAt(t, p + '/' + k, resolveTS(v));
      save(t);
    },
    async remove(p) { const t = read(); setAt(t, p, null); save(t); },
    waitConnected: async () => true,
  };
}

// Plain-English help for each set-up problem.
export function setupHelp(err) {
  const c = err && err.code;
  const H = {
    'not-configured': ['The live quiz isn’t connected to Firebase yet.',
      'Paste your Firebase web config into firebase-config.js (see the README). Until then, you can try everything in local test mode.'],
    'no-database-url': ['The Firebase config has no databaseURL.',
      'Copy the URL from Build → Realtime Database → Data in the Firebase console and add it as databaseURL in firebase-config.js.'],
    'sdk-blocked': ['The quiz code couldn’t load.', 'Reload the page. If it keeps happening, this network may be blocking it.'],
    'anon-off': ['Anonymous sign-in is switched off.',
      'Firebase console → Build → Authentication → Sign-in method → Anonymous → Enable.'],
    'network': ['Can’t reach Firebase from this network.',
      'Check the internet connection. On a Trust computer the network may block Firebase – try your phone’s data or another network.'],
    'auth-timeout': ['Firebase didn’t answer in time.',
      'Check the connection and reload. On a Trust computer the network may be blocking Firebase.'],
    'bad-key': ['Firebase rejected the apiKey.', 'Copy the web config again from Project settings → Your apps.'],
    'domain': ['This web address isn’t allowed to sign in.',
      'Firebase console → Authentication → Settings → Authorized domains → add yanyand86.github.io.'],
    'auth-other': ['Firebase sign-in failed.', 'Reload the page. Details: ' + ((err && err.detail) || '')],
    'rules': ['Firebase refused to save the session – the quiz rules aren’t published yet.',
      'Firebase console → livequiz-masterclass → Realtime Database → Rules. After the closing } of the "lq" block type a comma, ' +
      'paste the text from firebase-rules-block.txt (in this folder on GitHub), then Publish.'],
    'code-in-use': ['That code is still in use by a session opened on another computer or browser.',
      'End that session there (End session), or wait 3 hours, or clear the code box to get a random code – then tell people the new code.'],
    'offline': ['Connected to Firebase sign-in, but not to the database.',
      'Check databaseURL in firebase-config.js, and that the Realtime Database has been created.'],
  };
  return H[c] || ['Something went wrong.', (err && (err.detail || err.message)) || ''];
}
