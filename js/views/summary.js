// End-of-day summary: your totals and excuses, then swipe right through each
// friend's day (their tracking clock and whether they're still studying).
import * as store from '../store.js';
import { totals, dayExcuses, fmtDur, fmtTime, fmtDayLong } from '../core.js';
import { esc, avatar, ringFor, colorFor, full, icon } from '../ui.js';
import { mountTrackClock, excuseLabel, excuseText } from './clock.js';
import { openExcuse } from './excuse.js';

export function timelineBar(day) {
  if (!day.segs.length) return '<div class="timeline-bar"></div>';
  const a = day.segs[0].start, b = day.segs[day.segs.length - 1].end;
  const span = Math.max(1, b - a);
  return `<div class="timeline-bar">${day.segs.map((s) => `<div style="width:${((s.end - s.start) / span) * 100}%;background:${colorFor(s.kind)}"></div>`).join('')}</div>
    <div class="row tiny faint"><span>${fmtTime(a)}</span><span>${fmtTime(b)}</span></div>`;
}

export function statsHtml(day) {
  const t = totals(day);
  return `<div class="stats">
    <div class="stat"><div class="l">Studied</div><div class="v">${fmtDur(t.study)}</div></div>
    <div class="stat"><div class="l">Breaks (${t.breaks})</div><div class="v">${fmtDur(t.break)}</div></div>
    <div class="stat"><div class="l">Between sessions</div><div class="v">${fmtDur(t.off)}</div></div>
    <div class="stat"><div class="l">Over on breaks</div><div class="v" style="${t.over ? 'color:var(--over)' : ''}">${fmtDur(t.over)}</div></div>
  </div>`;
}

export function excuseListHtml(day) {
  const ex = dayExcuses(day);
  if (!ex.length) return '<p class="small faint">No excuses or flags. Nice.</p>';
  return `<div class="list">${ex.map((x, i) => `<button class="ev" data-x="${i}"><div class="h"><i class="sw" style="background:${colorFor(x.kind === 'off' ? 'off' : 'over')}"></i>${esc(excuseLabel(x))}</div><p class="x">${esc(excuseText(x))}</p></button>`).join('')}</div>`;
}

function myPage(key) {
  const d = store.day(store.meId(), key);
  return `<div class="scroll" style="padding-top:8px">
    <h1>Your day</h1>
    <p class="muted small" style="margin:2px 0 0">${esc(fmtDayLong(key))}${d.firstStart ? ' · started ' + fmtTime(d.firstStart) : ''}</p>
    ${statsHtml(d)}
    ${timelineBar(d)}
    <p class="section-title">Excuses and flags</p>
    <div data-mine>${excuseListHtml(d)}</div>
    ${store.coMembers().length ? `<p class="hint" style="margin-top:24px">Swipe for your friends ${icon('right')}</p>` : ''}
  </div>`;
}

function friendPage(id, key) {
  const u = store.user(id);
  const d = store.day(id, key);
  const t = totals(d);
  const status = d.state === 'ended' ? 'Done for today' : d.state === 'study' ? 'Still studying' : d.state === 'break' ? 'On a break' : d.state === 'off' ? 'Out of session' : 'Didn’t study';
  return `<div class="scroll" style="padding-top:8px">
    <div class="row" style="justify-content:flex-start;gap:12px">${avatar(u, ringFor(d), { size: 44, device: d.device })}
      <div><h2>${esc(u.name)}</h2><p class="small muted" style="margin:0">${esc(status)} · ${fmtDur(t.study)} studied</p></div></div>
    <div class="cm" data-u="${id}" style="margin-top:8px"></div>
  </div>`;
}

export function openDaySummary(key, { only = null } = {}) {
  const ids = only ? [only] : store.coMembers();
  const ctls = [];
  const iv = setInterval(() => ctls.forEach((c) => c.update()), 15000);
  full(`
    <div class="top"><button class="icon ghost" data-close aria-label="Close">${icon('x')}</button><span class="small muted">Day summary</span><span style="width:40px"></span></div>
    <div class="pager" style="flex:1">
      <section class="page">${myPage(key)}</section>
      ${ids.map((id) => `<section class="page">${friendPage(id, key)}</section>`).join('')}
    </div>
    <div class="dots">${[0, ...ids].map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>`, {
    onClose: () => clearInterval(iv),
    onMount: (el) => {
      const pager = el.querySelector('.pager');
      const dots = el.querySelectorAll('.dots span');
      pager.addEventListener('scroll', () => {
        const i = Math.round(pager.scrollLeft / pager.clientWidth);
        dots.forEach((d, j) => d.classList.toggle('on', i === j));
      }, { passive: true });
      dots.forEach((d, i) => d.addEventListener('click', () => pager.scrollTo({ left: i * pager.clientWidth, behavior: 'smooth' })));
      const mine = store.day(store.meId(), key);
      const ex = dayExcuses(mine);
      el.querySelectorAll('[data-mine] [data-x]').forEach((b) => b.addEventListener('click', () => openExcuse(store.meId(), ex[+b.dataset.x])));
      el.querySelectorAll('.cm').forEach((c) => ctls.push(mountTrackClock(c, c.dataset.u, key)));
    },
  });
}
