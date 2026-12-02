// Tracking clock: a 12-hour face you scrub by dragging the minute hand.
// The ring paints the day in behind the hands. Past 12 hours of a day it
// continues on a thinner inner ring.
import * as store from '../store.js';
import { dayExcuses, fmtTime, fmtDur, MIN, HOUR } from '../core.js';
import { esc, avatar, ringFor, colorFor, full, icon } from '../ui.js';
import { openExcuse } from './excuse.js';

const NS = 'http://www.w3.org/2000/svg';
const C = 110;
const R_OUT = 98, R_IN = 85, R_FACE = 76;

function pt(t, r) {
  const d = new Date(t);
  const mins = (d.getHours() % 12) * 60 + d.getMinutes() + d.getSeconds() / 60;
  const a = (mins / 720) * 2 * Math.PI;
  return [C + r * Math.sin(a), C - r * Math.cos(a)];
}
function arcPath(t0, t1, r) {
  const [a, b] = pt(t0, r), [c, d] = pt(t1, r);
  const large = t1 - t0 > 6 * HOUR ? 1 : 0;
  return `M${a.toFixed(2)} ${b.toFixed(2)} A${r} ${r} 0 ${large} 1 ${c.toFixed(2)} ${d.toFixed(2)}`;
}

export function excuseLabel(x) {
  if (x.kind === 'over') return `${fmtTime(x.ts)} · break +${x.overBy} min`;
  if (x.kind === 'off') return `${fmtTime(x.ts)} · off ${fmtDur(x.mins * MIN)}`;
  return `${fmtTime(x.ts)} · left app ${x.mins} min`;
}
export function excuseText(x) {
  if (x.text) return x.text;
  if (x.kind === 'over') return x.ongoing ? 'Still on break' : 'No excuse given';
  if (x.kind === 'off') return 'No note';
  return 'No answer';
}

/** Render the clock + readout + excuse list into `root`. Returns { update } */
export function mountTrackClock(root, userId, key, { compactList = false } = {}) {
  root.classList.add('tc');
  root.innerHTML = `
    <svg class="tclock" viewBox="0 0 220 220" width="290" height="290" role="img" aria-label="Clock replay of the day">
      <circle cx="${C}" cy="${C}" r="${R_FACE}" fill="none" stroke="var(--line-2)" stroke-width="1"/>
      <circle cx="${C}" cy="${C}" r="${R_OUT}" fill="none" stroke="var(--line)" stroke-width="11"/>
      <g class="arcs"></g><g class="ticks"></g>
      <line class="hh" x1="${C}" y1="${C}" x2="${C}" y2="${C - 42}" stroke="var(--text)" stroke-width="5" stroke-linecap="round"/>
      <line class="mh" x1="${C}" y1="${C}" x2="${C}" y2="${C - 64}" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
      <circle class="knob" cx="${C}" cy="${C - 64}" r="10" fill="var(--card)" stroke="var(--text)" stroke-width="2"/>
      <circle cx="${C}" cy="${C}" r="4" fill="var(--text)"/>
    </svg>
    <p class="tiny faint" style="text-align:center;margin:0">Drag the minute hand</p>
    <p class="tm num" style="text-align:center;font-size:28px;font-weight:600;margin:6px 0 0"></p>
    <p class="st muted small" style="text-align:center;margin:0 0 4px;min-height:21px"></p>
    <div class="legend">
      <span><i class="sw" style="background:var(--study)"></i>Study</span>
      <span><i class="sw" style="background:var(--break)"></i>Break</span>
      <span><i class="sw" style="background:var(--over)"></i>Over</span>
      <span><i class="sw" style="background:var(--off)"></i>Off</span>
    </div>
    <div class="list exl"></div>`;

  const svg = root.querySelector('svg');
  const ticks = root.querySelector('.ticks');
  for (let i = 0; i < 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', C + (R_FACE - 8) * Math.sin(a)); l.setAttribute('y1', C - (R_FACE - 8) * Math.cos(a));
    l.setAttribute('x2', C + R_FACE * Math.sin(a)); l.setAttribute('y2', C - R_FACE * Math.cos(a));
    l.setAttribute('stroke', 'var(--text-2)'); l.setAttribute('stroke-width', i % 3 ? 1 : 2);
    ticks.appendChild(l);
  }

  let day, ex, t0, tEnd, t, items = [];
  let followNow = true;

  function load() {
    const now = Date.now();
    day = store.day(userId, key, now);
    ex = dayExcuses(day);
    const lastEnd = day.segs.length ? Math.max(...day.segs.map((s) => s.end)) : now;
    t0 = day.firstStart ?? Math.min(now, lastEnd);
    tEnd = day.state === 'ended' ? lastEnd : Math.min(now, Math.max(lastEnd, t0));
    if (followNow || t === undefined) t = tEnd;
    t = Math.max(t0, Math.min(tEnd, t));
    const list = root.querySelector('.exl');
    list.innerHTML = ex.map((x, i) => `
      <button class="ev" data-i="${i}">
        <div class="h"><i class="sw" style="background:${colorFor(x.kind === 'off' ? 'off' : 'over')}"></i>${esc(excuseLabel(x))}</div>
        <p class="x">${esc(excuseText(x))}</p>
      </button>`).join('') || `<p class="small faint" style="text-align:center">No excuses or flags${day.state === 'none' ? '' : ' yet'}.</p>`;
    items = [...list.querySelectorAll('.ev')];
    items.forEach((b) => b.addEventListener('click', () => openExcuse(userId, ex[+b.dataset.i])));
    draw();
  }

  function draw() {
    const arcs = root.querySelector('.arcs');
    arcs.innerHTML = '';
    const split = t0 + 12 * HOUR;
    for (const s of day.segs) {
      if (t <= s.start) continue;
      const end = Math.min(s.end, t);
      const parts = [];
      if (s.start < split) parts.push([s.start, Math.min(end, split), R_OUT, 11]);
      if (end > split) parts.push([Math.max(s.start, split), end, R_IN, 7]);
      for (const [a, b, r, w] of parts) {
        if (b - a < 20 * 1000) continue;
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', arcPath(a, b, r));
        p.setAttribute('stroke', colorFor(s.kind));
        p.setAttribute('stroke-width', w);
        p.setAttribute('fill', 'none');
        arcs.appendChild(p);
      }
    }
    const d = new Date(t);
    const m = d.getMinutes() + d.getSeconds() / 60;
    const h = (d.getHours() % 12) + m / 60;
    const ma = (m * 6 * Math.PI) / 180, ha = (h * 30 * Math.PI) / 180;
    const mx = C + 64 * Math.sin(ma), my = C - 64 * Math.cos(ma);
    root.querySelector('.mh').setAttribute('x2', mx); root.querySelector('.mh').setAttribute('y2', my);
    root.querySelector('.knob').setAttribute('cx', mx); root.querySelector('.knob').setAttribute('cy', my);
    root.querySelector('.hh').setAttribute('x2', C + 42 * Math.sin(ha)); root.querySelector('.hh').setAttribute('y2', C - 42 * Math.cos(ha));
    root.querySelector('.tm').textContent = day.state === 'none' ? 'Not started' : fmtTime(t);
    root.querySelector('.st').textContent = statusAt(t);
    ex.forEach((x, i) => {
      const end = x.ts + (x.kind === 'over' ? x.took : x.mins) * MIN;
      items[i]?.classList.toggle('on', t >= x.ts && t < end);
      if (items[i]) items[i].style.display = t >= x.ts ? '' : 'none';
    });
  }

  function statusAt(tt) {
    if (day.state === 'none') return 'Hasn’t started yet today';
    const leave = day.flags.find((f) => tt >= f.start && tt < f.end);
    const s = day.segs.find((x) => tt >= x.start && tt < x.end) || (tt >= tEnd ? day.segs[day.segs.length - 1] : null);
    if (!s) return '';
    const live = tt >= tEnd - 1000 && day.state !== 'ended';
    let txt = '';
    if (s.kind === 'study') txt = leave ? `Left the app${leave.label ? ' · ' + leave.label : ''}` : `Studying${s.device === 'mac' ? ' on a Mac' : ''}`;
    else if (s.kind === 'break') txt = `Break · planned ${s.planned} min`;
    else if (s.kind === 'over') txt = `Break · ${Math.round((tt - s.start) / MIN)} min over`;
    else if (s.kind === 'off') txt = `Out of session${s.note ? ' · “' + s.note + '”' : ''}`;
    if (day.state === 'ended' && tt >= tEnd - 1000) return 'Ended the study day';
    return live ? `Now · ${txt}` : txt;
  }

  // drag the minute hand
  let drag = false, last = 0;
  const ang = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 220 - C, y = ((e.clientY - r.top) / r.height) * 220 - C;
    return (((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360) / 6; // minutes 0..60
  };
  svg.addEventListener('pointerdown', (e) => { drag = true; last = ang(e); svg.setPointerCapture(e.pointerId); svg.style.cursor = 'grabbing'; });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const m = ang(e);
    let d = m - last;
    if (d > 30) d -= 60;
    if (d < -30) d += 60;
    last = m;
    t = Math.max(t0, Math.min(tEnd, t + d * MIN));
    followNow = t >= tEnd - MIN;
    draw();
  });
  const up = () => { drag = false; svg.style.cursor = 'grab'; };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);

  load();
  return { update: () => { if (!drag) load(); } };
}

/** Full-screen view of someone's day (tap their icon). */
export function openPersonDay(userId, key = null) {
  const u = store.user(userId);
  const k = key || store.currentDayKey(userId);
  const d = store.day(userId, k);
  let ctl;
  const unsub = store.on(() => ctl?.update());
  const iv = setInterval(() => ctl?.update(), 15000);
  full(`
    <div class="top"><button class="icon ghost" data-close aria-label="Close">${icon('x')}</button><span class="small muted">${k === store.currentDayKey(userId) ? 'Today' : esc(k)}</span><span style="width:40px"></span></div>
    <div class="body">
      <div class="row" style="justify-content:flex-start;gap:12px;margin-bottom:6px">
        ${avatar(u, ringFor(d), { size: 40, device: d.device })}
        <div><h3>${esc(u.id === store.meId() ? 'Your day' : u.name + '’s day')}</h3>
        <p class="small muted" style="margin:0">${d.firstStart ? 'Started ' + fmtTime(d.firstStart) : 'Hasn’t started yet'}${d.state === 'ended' ? ' · day ended' : d.state === 'none' ? '' : ' · ' + ({ study: 'studying', break: 'on break', off: 'out of session' }[d.state])}</p></div>
      </div>
      <div class="clockmount"></div>
    </div>`, {
    onMount: (el) => { ctl = mountTrackClock(el.querySelector('.clockmount'), userId, k); },
    onClose: () => { unsub(); clearInterval(iv); },
  });
}
