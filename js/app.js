import * as store from './store.js';
import * as strict from './strict.js';
import { esc, icon, toast } from './ui.js';
import * as study from './views/study.js';
import * as chat from './views/chat.js';
import * as history from './views/history.js';
import * as settings from './views/settings.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const VIEWS = { study, chat, history, settings };
const TABS = [['study', 'book', 'Study'], ['chat', 'chat', 'Chat'], ['history', 'cal', 'History'], ['settings', 'gear', 'Settings']];
let tab = 'study';
let app, view;
let lastSig = '';
let lastStates = {};
let queued = [];
let myLast = null;

function onboarding() {
  const liveMode = store.isLive();
  app.innerHTML = `<div class="screen"><div class="scroll" style="display:flex;flex-direction:column;justify-content:center;gap:14px">
    <h1>${liveMode ? 'What should friends call you?' : 'Study together'}</h1>
    <p class="muted" style="margin:0">${liveMode ? 'This shows under your icon in your groups.' : 'Start a session and your group sees it. Take a break, say how long, and own it if you run over.'}</p>
    <form class="stack" style="margin-top:12px"><label class="small muted">Your name<input name="n" placeholder="Alex" maxlength="30" autocomplete="given-name"></label>
    <p class="err"></p><button class="primary">${liveMode ? 'Continue' : 'Try it with demo friends'}</button></form>
    ${liveMode ? '' : '<p class="tiny faint">Demo mode keeps everything on this device and fills in four simulated friends, so you can see how it works.</p>'}
  </div></div>`;
  const f = app.querySelector('form');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = f.n.value.trim();
    if (!n) { app.querySelector('.err').textContent = 'Enter your name'; return; }
    store.setup(n);
    started();
    shell();
  });
}

/** Live mode: email + password. The phone's password manager remembers it. */
function signIn(live) {
  return new Promise((resolve) => {
    let email = '';
    const draw = (mode, err = '') => {
      const create = mode === 'create';
      app.innerHTML = `<div class="screen"><div class="scroll" style="display:flex;flex-direction:column;justify-content:center;gap:14px">
        <h1>${create ? 'Create your account' : 'Study together'}</h1>
        <p class="muted" style="margin:0">${create ? 'Use any email you like. Nothing gets sent to it.' : 'Sign in to see your groups.'}</p>
        <form class="stack" style="margin-top:12px">
          <label class="small muted">Email<input name="email" type="email" inputmode="email" autocomplete="${create ? 'email' : 'username'}" placeholder="you@example.com" value="${esc(email)}"></label>
          <label class="small muted">Password<input name="pw" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" placeholder="${create ? 'At least 8 characters' : ''}"></label>
          <p class="err">${esc(err)}</p>
          <button class="primary">${create ? 'Create account' : 'Sign in'}</button>
          <button type="button" class="ghost swap">${create ? 'I already have an account' : 'New here? Create an account'}</button>
        </form>
      </div></div>`;
      const f = app.querySelector('form');
      (email ? f.pw : f.email).focus();
      app.querySelector('.swap').addEventListener('click', () => { email = f.email.value.trim(); draw(create ? 'signin' : 'create'); });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        email = f.email.value.trim();
        const pw = f.pw.value;
        const errEl = app.querySelector('.err');
        if (!email || !email.includes('@')) { errEl.textContent = 'Enter your email'; return; }
        if (create && pw.length < 8) { errEl.textContent = 'Use at least 8 characters'; return; }
        if (!pw) { errEl.textContent = 'Enter your password'; return; }
        const btn = f.querySelector('.primary');
        btn.disabled = true;
        btn.textContent = create ? 'Creating…' : 'Signing in…';
        try {
          resolve(create ? await live.signUpPassword(email, pw) : await live.signInPassword(email, pw));
        } catch (er) {
          const m = er.message || '';
          draw(mode, /invalid login/i.test(m) ? 'Wrong email or password.'
            : /already registered/i.test(m) ? 'That email already has an account. Sign in instead.'
            : /rate|seconds/i.test(m) ? 'Too many tries. Wait a minute, then try again.'
            : m || 'Something went wrong. Try again.');
        }
      });
    };
    draw('signin');
  });
}

function loading(text) {
  app.innerHTML = `<div class="screen"><div class="scroll" style="display:flex;align-items:center;justify-content:center"><p class="muted">${esc(text)}</p></div></div>`;
}

function shell() {
  app.innerHTML = `<div class="screen">
    ${store.isLive() ? '' : '<div class="demo-banner">Demo mode · simulated friends</div>'}
    <div class="view" style="flex:1;position:relative;display:flex;flex-direction:column;min-height:0"></div>
    <nav class="tabbar">${TABS.map(([k, ic, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${icon(ic)}<span>${l}</span><span class="badge" data-badge="${k}" style="display:none"></span></button>`).join('')}</nav>
  </div>`;
  view = app.querySelector('.view');
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  go(tab);
}

function go(t) {
  tab = t;
  app.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  document.body.dataset.page = t;
  VIEWS[t].render(view);
  badges();
}

function refresh() {
  if (!store.isSetUp()) { onboarding(); return; }
  if (!view) { shell(); return; }
  if (tab === 'study') study.refresh(view); else VIEWS[tab].render(view);
  badges();
}

function badges() {
  const un = store.threads().reduce((a, t) => a + store.unread(t), 0);
  const b = app.querySelector('[data-badge="chat"]');
  if (b) { b.textContent = un; b.style.display = un ? '' : 'none'; }
}

// Friend activity: shown as toasts when you're not studying; held while you are.
function notices() {
  const me = store.day(store.meId()).state;
  for (const id of store.coMembers()) {
    const st = store.day(id).state;
    const prev = lastStates[id];
    lastStates[id] = st;
    if (!prev || prev === st) continue;
    const n = store.user(id).name;
    const msg = st === 'study' ? (prev === 'break' ? `${n} is back from break` : `${n} started studying`) : st === 'break' ? `${n} started a break` : st === 'off' ? `${n} ended a session` : st === 'ended' ? `${n} ended their study day` : null;
    if (!msg) continue;
    if (me === 'study') queued.push(msg); else toast(msg);
  }
  if (myLast === 'study' && me !== 'study' && queued.length) {
    toast(`While you studied: ${queued.slice(-4).join(' · ')}`, 6000);
    queued = [];
  }
  myLast = me;
}

function signature() {
  const ids = [store.meId(), ...store.coMembers()];
  return ids.map((id) => { const d = store.day(id); return id + d.state + d.segs.length + d.flags.length; }).join('|') + store.threads().map((t) => store.messages(t).shown.length).join(',');
}

function loop() {
  if (!store.isSetUp() || !view) return;
  const sig = signature();
  if (sig !== lastSig) { lastSig = sig; notices(); refresh(); strict.sync(store.day(store.meId()).state); }
  else if (tab === 'study') study.tick(view);
}

function started() {
  for (const id of store.coMembers()) lastStates[id] = store.day(id).state;
  myLast = store.day(store.meId()).state;
  try { strict.sync(myLast); strict.checkReturn(); } catch (e) { console.error('strict mode failed', e); }
}

// iOS can leave the page shifted after the keyboard closes or the phone rotates; snap it back.
function pinPage() {
  const reset = () => {
    if (document.activeElement?.matches?.('input, textarea')) return;
    if (window.scrollY || window.scrollX || document.documentElement.scrollTop) window.scrollTo(0, 0);
  };
  document.addEventListener('focusout', () => setTimeout(reset, 120));
  window.addEventListener('orientationchange', () => setTimeout(reset, 300));
  window.visualViewport?.addEventListener('resize', reset);
  window.addEventListener('scroll', reset, { passive: true });
}

async function boot() {
  app = document.getElementById('app');
  pinPage();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  try { strict.init(); } catch (e) { console.error('strict mode failed to start', e); }

  let ok;
  if (SUPABASE_URL && SUPABASE_KEY) {
    loading('Loading…');
    let live;
    try { live = await import('./live.js'); }
    catch { loading('Couldn’t reach the server. Check your connection and reopen the app.'); return; }
    let sess = await live.session();
    if (!sess) sess = await signIn(live);
    loading('Loading your groups…');
    try { await store.loadLive(live, sess.user.id); }
    catch (e) { console.error(e); loading('Couldn’t load your data. Check your connection and reopen the app.'); return; }
    ok = store.isSetUp();
  } else {
    ok = store.load();
  }

  store.on(() => { lastSig = ''; loop(); if (!store.isSetUp()) { view = null; onboarding(); } });
  setInterval(loop, 1000);
  if (!ok) onboarding();
  else { started(); shell(); }
}

boot();
