// History: a calendar of your study days and a list of every past excuse.
import * as store from '../store.js';
import { totals, dayExcuses, dayKey, keyToDate, fmtDur, fmtDayLong, HOUR } from '../core.js';
import { esc, colorFor, icon } from '../ui.js';
import { excuseLabel, excuseText } from './clock.js';
import { openExcuse } from './excuse.js';
import { openDaySummary } from './summary.js';

let month = null; // Date at first of month
let filter = 'all';
const pad = (n) => String(n).padStart(2, '0');

function myDays() {
  const evs = store.events(store.meId());
  return [...new Set(evs.map((e) => e.day))].sort();
}

export function render(root) {
  const today = dayKey(Date.now());
  if (!month) { const d = keyToDate(today); month = new Date(d.getFullYear(), d.getMonth(), 1); }
  const y = month.getFullYear(), m = month.getMonth();
  const days = new Map(myDays().map((k) => [k, store.day(store.meId(), k)]));
  const first = new Date(y, m, 1).getDay();
  const n = new Date(y, m + 1, 0).getDate();
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<div class="d blank"></div>';
  let mStudy = 0, mDays = 0, mOver = 0;
  for (let i = 1; i <= n; i++) {
    const k = `${y}-${pad(m + 1)}-${pad(i)}`;
    const d = days.get(k);
    const t = d ? totals(d) : null;
    const hrs = t ? t.study / HOUR : 0;
    if (t && t.study) { mStudy += t.study; mDays++; mOver += t.over; }
    const ex = d ? dayExcuses(d).length : 0;
    const shade = hrs ? `background:color-mix(in srgb, var(--study) ${Math.min(85, 12 + hrs * 9)}%, var(--card))` : '';
    cells += `<button class="d ${k === today ? 'today' : ''}" data-k="${k}" ${d ? '' : 'disabled'} style="${shade}">
      <span class="n" style="${hrs > 5 ? 'color:#fff' : ''}">${i}</span>
      <span class="hrs" style="${hrs > 5 ? 'color:#fff' : ''}">${hrs ? (Math.round(hrs * 10) / 10) + 'h' : ''}</span>
      ${ex ? '<span class="dot"></span>' : '<span></span>'}
    </button>`;
  }

  // all excuses, newest first
  const all = [];
  for (const [k, d] of days) for (const x of dayExcuses(d)) all.push({ k, x });
  all.sort((a, b) => b.x.ts - a.x.ts);
  const shown = all.filter(({ x }) => filter === 'all' || x.kind === filter);

  root.innerHTML = `<div class="scroll">
    <h1>History</h1>
    <div class="cal-head">
      <button class="icon" data-mo="-1" aria-label="Previous month">${icon('left')}</button>
      <h3>${month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
      <button class="icon" data-mo="1" aria-label="Next month">${icon('right')}</button>
    </div>
    <div class="cal">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => `<div class="dow">${x}</div>`).join('')}${cells}</div>
    <div class="stats">
      <div class="stat"><div class="l">This month</div><div class="v">${fmtDur(mStudy)}</div></div>
      <div class="stat"><div class="l">Avg per study day</div><div class="v">${mDays ? fmtDur(mStudy / mDays) : '0m'}</div></div>
    </div>
    <p class="tiny faint" style="margin:-6px 0 0">Tap a day for its summary. A red dot means there were excuses or flags that day.</p>
    <p class="section-title" style="margin-top:22px">All excuses</p>
    <div style="display:flex;gap:6px;margin-bottom:10px">${[['all', 'All'], ['over', 'Overruns'], ['off', 'Off'], ['leave', 'Left app']].map(([v, l]) => `<button class="tab ${filter === v ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}</div>
    <div class="list">${shown.slice(0, 200).map(({ k, x }, i) => `<button class="ev" data-i="${i}"><div class="h"><i class="sw" style="background:${colorFor(x.kind === 'off' ? 'off' : 'over')}"></i><span class="faint" style="font-weight:400">${esc(fmtDayLong(k))}</span> · ${esc(excuseLabel(x))}</div><p class="x">${esc(excuseText(x))}</p></button>`).join('') || '<p class="small faint">Nothing here yet.</p>'}</div>
  </div>`;

  root.querySelectorAll('[data-mo]').forEach((b) => b.addEventListener('click', () => { month = new Date(y, m + +b.dataset.mo, 1); render(root); }));
  root.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => openDaySummary(b.dataset.k)));
  root.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; render(root); }));
  root.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => openExcuse(store.meId(), shown[+b.dataset.i].x)));
}
