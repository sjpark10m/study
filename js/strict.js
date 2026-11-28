// Strict mode (phone only): keep the screen on, black it out when idle, and
// flag any time spent outside the app while studying.
import * as store from './store.js';
import { sheet, esc } from './ui.js';

let wakeLock = null;
let idleTimer = null;
let blackout = null;
let state = 'none';
const LEAVE_MIN_MS = 5000;

async function lock() {
  if (!('wakeLock' in navigator) || wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { wakeLock = null; }
}
function unlock() { wakeLock?.release().catch(() => {}); wakeLock = null; }

function overlayOpen() { return !!document.querySelector('.veil, .full'); }
function onStudyPage() { return document.body.dataset.page === 'study'; }

function armIdle() {
  clearTimeout(idleTimer);
  if (!store.isPhone() || state !== 'study') return;
  const secs = store.settings().idleBlackSec || 30;
  idleTimer = setTimeout(() => {
    if (state !== 'study' || overlayOpen() || !onStudyPage()) return armIdle();
    showBlackout();
  }, secs * 1000);
}
function showBlackout() {
  if (blackout) return;
  blackout = document.createElement('div');
  blackout.className = 'blackout';
  blackout.innerHTML = '<span>Tap to wake</span>';
  const wake = (e) => { e.preventDefault(); e.stopPropagation(); hideBlackout(); armIdle(); };
  blackout.addEventListener('pointerdown', wake);
  document.body.appendChild(blackout);
}
function hideBlackout() { blackout?.remove(); blackout = null; }

function activity() { if (!blackout) armIdle(); }

/** Called on every state change with my current day state. */
export function sync(myState) {
  state = myState;
  if (store.isPhone() && (state === 'study' || state === 'break')) lock(); else unlock();
  if (state !== 'study') { hideBlackout(); clearTimeout(idleTimer); } else armIdle();
}

export function init() {
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, activity, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (store.isPhone() && state === 'study' && !store.pending()) store.setPending({ leaveStart: Date.now() });
    } else {
      if (state === 'study' || state === 'break') lock();
      checkReturn();
      armIdle();
    }
  });
  window.addEventListener('pagehide', () => {
    if (store.isPhone() && state === 'study' && !store.pending()) store.setPending({ leaveStart: Date.now() });
  });
  checkReturn();
}

/** On return (or app relaunch) ask where you went. */
export function checkReturn() {
  const p = store.pending();
  if (!p?.leaveStart) return;
  const start = p.leaveStart;
  const end = Date.now();
  store.setPending(null);
  if (end - start < LEAVE_MIN_MS) return;
  const mins = Math.max(1, Math.round((end - start) / 60000));
  const opts = ['Call', 'Texts', 'Study material'];
  sheet(`
    <h2>Where'd you go?</h2>
    <p class="small muted" style="margin:0">You left the app for ${mins} min during your session. Your group will see this.</p>
    <div class="choice-list" style="margin-top:16px">${opts.map((o) => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}<button data-o="">Something else</button></div>
    <div class="stack other" style="display:none"><input name="t" placeholder="Where did you go?" maxlength="120"><p class="err"></p><button class="primary save">Save</button></div>
  `, {
    dismissable: false,
    onMount: (el, close) => {
      el.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.o) { store.addLeave(start, end, b.dataset.o); close(); }
        else { el.querySelector('.other').style.display = ''; el.querySelector('input').focus(); }
      }));
      el.querySelector('.save').addEventListener('click', () => {
        const v = el.querySelector('input').value.trim();
        if (!v) { el.querySelector('.err').textContent = 'Write a few words first'; return; }
        store.addLeave(start, end, v);
        close();
      });
      el.querySelector('input').addEventListener('input', () => { el.querySelector('.err').textContent = ''; });
    },
  });
}
