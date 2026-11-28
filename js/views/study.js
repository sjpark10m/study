// Study screen + digital clock page.
import * as store from '../store.js';
import { pomodoro, totals, canEndDay, fmtDur, fmtTime, MIN, dayExcuses } from '../core.js';
import { esc, avatar, ringFor, sheet, toast, icon } from '../ui.js';
import { openPersonDay } from './clock.js';
import { openExcuse } from './excuse.js';
import { openDaySummary } from './summary.js';

let selGroup = localStorage.getItem('studygroup.selGroup');
let pausedAt = null; // pomodoro freezes while the break sheet is open
let drift = { x: 0, y: 0 };

export function render(root) {
  const groups = store.groups();
  if (!groups.find((g) => g.id === selGroup)) selGroup = groups[0]?.id || null;
  root.innerHTML = `
    <div class="pager">
      <section class="page" data-p="study"><div class="scroll studyp" style="padding-bottom:8px"></div></section>
      <section class="page" data-p="clock"><div class="dclock"><div class="rot"><div class="inner"><div class="t num" data-dc></div><div class="s" data-ds></div></div></div></div></section>
    </div>
    <div class="dots"><span class="on"></span><span></span></div>`;
  const pager = root.querySelector('.pager');
  const dots = root.querySelectorAll('.dots span');
  document.body.dataset.page = 'study';
  pager.addEventListener('scroll', () => {
    const i = Math.round(pager.scrollLeft / pager.clientWidth);
    dots.forEach((d, j) => d.classList.toggle('on', i === j));
    document.body.dataset.page = i ? 'clock' : 'study';
    const dotsEl = root.querySelector('.dots');
    if (dotsEl) dotsEl.style.background = i ? '#000' : '';
  }, { passive: true });
  // keyboard / click support for Mac
  root.querySelector('.dots').addEventListener('click', () => {
    const i = Math.round(pager.scrollLeft / pager.clientWidth);
    pager.scrollTo({ left: (1 - i) * pager.clientWidth, behavior: 'smooth' });
  });
  drawStudy(root.querySelector('.studyp'));
  tick(root);
}

function myDay() { return store.day(store.meId()); }

function memberLabel(d) {
  if (d.state === 'study') return 'Studying';
  if (d.state === 'break') {
    const used = Math.floor((Date.now() - d.ongoing.start) / MIN);
    return used > d.ongoing.planned ? `+${used - d.ongoing.planned}m over` : `Break ${used}/${d.ongoing.planned}m`;
  }
  if (d.state === 'off') return 'Off';
  if (d.state === 'ended') return 'Done for today';
  return 'Not started';
}

function drawStudy(el) {
  const me = store.me();
  const d = myDay();
  const groups = store.groups();
  const g = store.group(selGroup);
  const s = store.settings();
  const t = totals(d);
  const members = g ? [store.meId(), ...g.members.filter((m) => m !== store.meId())] : [store.meId()];

  let label = '', timer = '';
  if (d.state === 'none') { label = 'Ready when you are'; timer = 'Not started'; }
  else if (d.state === 'study') { label = 'You’re studying'; timer = '<span data-tick="session"></span>'; }
  else if (d.state === 'break') { label = `On break · planned ${d.ongoing.planned} min`; timer = '<span data-tick="break"></span>'; }
  else if (d.state === 'off') { label = 'Out of session'; timer = '<span data-tick="off"></span>'; }
  else { label = 'Study day ended'; timer = fmtDur(t.study); }

  const showPomo = s.pomodoro && (d.state === 'study' || d.state === 'break');
  const canEnd = canEndDay(d.key, Date.now());

  let actions = '';
  if (d.state === 'none') actions = `<button class="primary" data-a="start">Start studying</button>`;
  else if (d.state === 'study') actions = `<button data-a="break">Break</button><button data-a="end">End session</button>`;
  else if (d.state === 'break') actions = `<button class="primary" data-a="endbreak">End break</button><button data-a="end">End session</button>`;
  else if (d.state === 'off') actions = `<button class="primary" data-a="start">Start studying</button>${canEnd ? '<button data-a="endday">End study day</button>' : ''}`;
  else actions = `<button class="primary" data-a="summary">View today’s summary</button>`;

  el.innerHTML = `
    ${groups.length > 1 ? `<div class="tabs">${groups.map((x) => `<button class="tab ${x.id === selGroup ? 'on' : ''}" data-g="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : groups.length ? `<p class="small muted" style="text-align:center;margin:0 0 18px">${esc(g.name)}</p>` : ''}
    <p class="status-label">${esc(label)}</p>
    <p class="big-timer num" ${d.state === 'none' || d.state === 'ended' ? 'style="font-size:40px"' : ''}>${timer}</p>
    ${d.state !== 'none' ? `<p class="small muted" style="text-align:center;margin:-14px 0 20px">Today: ${fmtDur(t.study)} studied · ${fmtDur(t.break)} on breaks${t.off ? ' · ' + fmtDur(t.off) + ' off' : ''}</p>` : ''}
    ${d.state === 'off' ? `<div style="display:flex;justify-content:center;margin:-8px 0 22px"><button class="note" data-mynote style="max-width:260px;height:auto;font-size:13px;white-space:normal">${esc(d.note || 'Add a note for your group')}</button></div>` : ''}
    ${showPomo ? `<div class="pomo"><div class="row"><span class="muted">${icon('clock')} Pomodoro guide · 50/10</span><span data-tick="pomo" style="font-weight:600"></span></div><div class="bar"><div data-tick="pomobar"></div></div><p class="tiny faint" style="margin:6px 0 0" data-tick="pomosub"></p></div>` : ''}
    <div class="members">${members.map((id) => {
      const u = store.user(id);
      const md = store.day(id);
      const off = md.state === 'off' && md.note;
      return `<div style="display:flex;flex-direction:column;align-items:center">
        <button class="member" data-u="${id}">${avatar(u, ringFor(md), { device: md.device, label: id === store.meId() ? 'You' : null })}<span class="mlabel" data-ml="${id}">${esc(memberLabel(md))}</span></button>
        ${off ? `<button class="note" data-note="${id}" style="height:auto">${esc(md.note)}</button>` : ''}
      </div>`;
    }).join('')}</div>
    ${!g ? '<p class="small muted" style="text-align:center">You’re not in a group yet. Create or join one in Settings.</p>' : ''}
    <div class="actions">${actions}</div>
    <p class="hint">${d.state === 'study' && store.isPhone() ? 'Screen goes black after ' + (s.idleBlackSec || 30) + 's idle · ' : ''}${store.isPhone() ? 'Swipe left for the clock' : 'Click the dots below for the clock'}</p>`;

  el.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { selGroup = b.dataset.g; localStorage.setItem('studygroup.selGroup', selGroup); drawStudy(el); }));
  el.querySelectorAll('[data-u]').forEach((b) => b.addEventListener('click', () => openPersonDay(b.dataset.u)));
  el.querySelectorAll('[data-note]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.note;
    const md = store.day(id);
    const off = dayExcuses(md).filter((x) => x.kind === 'off').pop();
    if (off) openExcuse(id, off);
  }));
  el.querySelector('[data-mynote]')?.addEventListener('click', () => {
    const off = dayExcuses(d).filter((x) => x.kind === 'off').pop();
    if (off) openExcuse(store.meId(), off);
  });
  el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => ACTIONS[b.dataset.a]()));
}

function focus(on) {
  const s = store.settings();
  if (!s.focus) return;
  const name = on ? s.focusOn : s.focusOff;
  location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(name);
}

const ACTIONS = {
  start() {
    const first = myDay().state === 'none';
    store.append('session_start');
    toast(first ? 'Your groups were notified that you started.' : 'Back to it. Your groups were notified.');
    focus(true);
  },
  break() { breakSheet(); },
  endbreak() {
    const d = myDay();
    const b = d.ongoing;
    store.append('break_end');
    const used = (Date.now() - b.start) / MIN;
    const over = Math.round(used - b.planned);
    if (over >= 1) overrunSheet(b.ref, over, b.planned);
  },
  end() { endSessionSheet(); },
  endday() { endDay(); },
  summary() { openDaySummary(myDay().key); },
};

function breakSheet() {
  const s = store.settings();
  pausedAt = Date.now();
  let sel = s.pomodoro ? 10 : null;
  sheet(`
    <h2>How long is your break?</h2>
    ${s.pomodoro ? `<p class="small muted" style="margin:0">${icon('pause')} Pomodoro paused while you choose</p>` : '<p class="small muted" style="margin:0">Your group will see how long you planned.</p>'}
    <div class="chips" style="margin:16px 0 26px">
      ${[5, 10, 15].map((m) => `<button class="chip ${sel === m ? 'sel' : ''}" data-m="${m}">${m}m${s.pomodoro && m === 10 ? '<span class="sug">Suggested</span>' : ''}</button>`).join('')}
      <button class="chip" data-m="custom">Custom</button>
    </div>
    <div class="custom" style="display:none;margin:-10px 0 14px"><input type="number" inputmode="numeric" min="1" max="240" placeholder="Minutes"></div>
    <p class="err"></p>
    <button class="primary go" style="width:100%">${sel ? `Start ${sel} min break` : 'Start break'}</button>`, {
    onClose: () => { pausedAt = null; },
    onMount: (el, close) => {
      const go = el.querySelector('.go');
      const inp = el.querySelector('.custom input');
      const upd = () => { go.textContent = sel ? `Start ${sel} min break` : 'Start break'; el.querySelector('.err').textContent = ''; };
      el.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => {
        el.querySelectorAll('.chip').forEach((x) => x.classList.remove('sel'));
        c.classList.add('sel');
        if (c.dataset.m === 'custom') { el.querySelector('.custom').style.display = ''; inp.focus(); sel = +inp.value || null; }
        else { el.querySelector('.custom').style.display = 'none'; sel = +c.dataset.m; }
        upd();
      }));
      inp.addEventListener('input', () => { sel = Math.round(+inp.value) || null; upd(); });
      go.addEventListener('click', () => {
        if (!sel || sel < 1 || sel > 240) { el.querySelector('.err').textContent = 'Pick how many minutes'; return; }
        store.append('break_start', { planned: sel });
        close();
      });
    },
  });
}

function overrunSheet(ref, over, planned) {
  sheet(`
    <h2>You went ${over} min over</h2>
    <p class="small muted" style="margin:0">You planned ${planned} min. Want to say why? It's saved so you can look back on it, and your group can see it.</p>
    <div class="stack"><textarea placeholder="What happened?" maxlength="400"></textarea>
    <button class="primary save">Save excuse</button><button class="ghost skip">Skip</button></div>`, {
    onMount: (el, close) => {
      el.querySelector('textarea').focus();
      el.querySelector('.save').addEventListener('click', () => {
        const v = el.querySelector('textarea').value.trim();
        if (v) store.addExcuse(ref, v);
        close();
      });
      el.querySelector('.skip').addEventListener('click', close);
    },
  });
}

function endSessionSheet() {
  const d = myDay();
  const canEnd = canEndDay(d.key, Date.now());
  const quick = ['Lunch', 'Dinner', 'Class', 'Gym', 'Work shift', 'Commuting'];
  sheet(`
    <h2>Ending this session</h2>
    <p class="small muted" style="margin:0">Why are you stepping away? This shows under your icon until you start again.</p>
    <div class="stack">
      <div style="display:flex;flex-wrap:wrap;gap:6px">${quick.map((q) => `<button class="tab" data-q="${q}">${q}</button>`).join('')}</div>
      <textarea placeholder="Class until 3, back after" maxlength="200"></textarea>
      <p class="err"></p>
      <button class="primary go">End session</button>
      ${canEnd ? `<p class="small muted" style="margin:8px 0 0;text-align:center">Or, if you're done for today:</p><button class="endday">End study day</button>` : ''}
    </div>`, {
    onMount: (el, close) => {
      const ta = el.querySelector('textarea');
      el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { ta.value = b.dataset.q; ta.focus(); el.querySelector('.err').textContent = ''; }));
      ta.addEventListener('input', () => { el.querySelector('.err').textContent = ''; });
      el.querySelector('.go').addEventListener('click', () => {
        const v = ta.value.trim();
        if (!v) { el.querySelector('.err').textContent = 'Write a short reason first'; return; }
        store.append('session_end', { note: v });
        close();
        focus(false);
      });
      el.querySelector('.endday')?.addEventListener('click', () => { close(); endDay(); });
    },
  });
}

function endDay() {
  const key = myDay().key;
  store.append('day_end');
  focus(false);
  openDaySummary(key);
}

// ---------- ticking ----------
export function tick(root) {
  const d = myDay();
  const now = Date.now();
  const q = (sel) => root.querySelectorAll(`[data-tick="${sel}"]`);
  const sessionStart = (() => {
    // start of the current session (last session_start)
    const segs = d.segs;
    let st = null;
    for (let i = segs.length - 1; i >= 0; i--) { if (segs[i].kind === 'off') break; st = segs[i].start; }
    return st ?? now;
  })();
  q('session').forEach((e) => (e.textContent = fmtDur(now - sessionStart, { seconds: true })));
  if (d.state === 'break') {
    const left = d.ongoing.start + d.ongoing.planned * MIN - now;
    q('break').forEach((e) => { e.textContent = left >= 0 ? fmtDur(left, { seconds: true }) + ' left' : '+' + fmtDur(-left, { seconds: true }) + ' over'; e.style.color = left >= 0 ? '' : 'var(--over)'; });
  }
  if (d.state === 'off') {
    const off = d.segs[d.segs.length - 1];
    q('off').forEach((e) => (e.textContent = fmtDur(now - off.start, { seconds: true })));
  }
  let pomoTxt = '';
  if (store.settings().pomodoro && (d.state === 'study' || d.state === 'break')) {
    const p = pomodoro(d, now, d.state === 'break' ? null : pausedAt);
    const rem = Math.ceil(p.remaining / MIN);
    const txt = d.state === 'break' ? 'Paused' : p.due ? 'Break time' : `${rem} min to break`;
    q('pomo').forEach((e) => (e.textContent = txt));
    q('pomobar').forEach((e) => { e.style.width = Math.round(p.fraction * 100) + '%'; e.style.background = p.due ? 'var(--break)' : ''; });
    q('pomosub').forEach((e) => (e.textContent = d.state === 'break' ? `Block ${p.block} · ${Math.floor(p.done / MIN)} of 50 min · resumes when you're back` : `Block ${p.block} · ${Math.floor(p.done / MIN)} of 50 min · it won't start breaks for you`));
    pomoTxt = d.state === 'break' ? '' : ' · pomodoro ' + (p.due ? 'says take a break' : rem + ' min to break');
  }
  // member labels (break counters move)
  root.querySelectorAll('[data-ml]').forEach((e) => { e.textContent = memberLabel(store.day(e.dataset.ml)); });
  // digital clock
  const dc = root.querySelector('[data-dc]');
  if (dc) {
    dc.textContent = fmtTime(now, { ampm: false });
    const ds = root.querySelector('[data-ds]');
    ds.textContent = d.state === 'study' ? `Studying ${fmtDur(now - sessionStart)}${pomoTxt}` : d.state === 'break' ? 'On break' : d.state === 'off' ? 'Out of session' : '';
    if (new Date(now).getSeconds() === 0 || !dc.dataset.dr) {
      drift = { x: Math.round((Math.random() - 0.5) * 24), y: Math.round((Math.random() - 0.5) * 24) };
      root.querySelector('.dclock .inner').style.transform = `translate(${drift.x}px, ${drift.y}px)`;
      dc.dataset.dr = '1';
    }
  }
}

export function refresh(root) {
  const el = root.querySelector('.studyp');
  if (el) drawStudy(el);
  tick(root);
}
