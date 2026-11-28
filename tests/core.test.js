import { dayKey, dayStart, dayEnd, canEndDay, buildDay, totals, pomodoro, dayExcuses, MIN, HOUR } from '../js/core.js';
import { mergeRows, sameMembership, sinceWithOverlap } from '../js/merge.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, err: e.message }); }
}
function eq(a, b, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
// 2026-11-23 is a Monday, 2026-11-28 a Saturday
const MON = '2026-11-23';
const SAT = '2026-11-28';
let idn = 0;
const ev = (type, ts, extra = {}) => ({ id: 'e' + ++idn, type, ts, day: dayKey(ts), ...extra });

test('day boundary is 6 AM', () => {
  eq(dayKey(at(2026, 11, 24, 2)), MON, '2 AM Tue');
  eq(dayKey(at(2026, 11, 24, 5, 59)), MON, '5:59 AM Tue');
  eq(dayKey(at(2026, 11, 24, 6)), '2026-11-24', '6 AM Tue');
  eq(dayStart(MON), at(2026, 11, 23, 6));
  eq(dayEnd(MON), at(2026, 11, 24, 6));
});

test('end-day threshold: 9:30 PM weekday, 6 PM weekend, after midnight ok', () => {
  eq(canEndDay(MON, at(2026, 11, 23, 21, 29)), false);
  eq(canEndDay(MON, at(2026, 11, 23, 21, 30)), true);
  eq(canEndDay(MON, at(2026, 11, 24, 1)), true);
  eq(canEndDay(SAT, at(2026, 11, 28, 17, 59)), false);
  eq(canEndDay(SAT, at(2026, 11, 28, 18)), true);
});

test('timeline splits break overrun and counts off time', () => {
  const es = [
    ev('session_start', at(2026, 11, 23, 9)),
    ev('break_start', at(2026, 11, 23, 9, 50), { planned: 10 }),
    ev('break_end', at(2026, 11, 23, 10, 5)),
    ev('session_end', at(2026, 11, 23, 11), { note: 'lunch' }),
    ev('session_start', at(2026, 11, 23, 12)),
    ev('day_end', at(2026, 11, 23, 22)),
  ];
  const d = buildDay(es, MON, at(2026, 11, 23, 23));
  eq(d.state, 'ended');
  eq(d.segs.map((s) => s.kind), ['study', 'break', 'over', 'study', 'off', 'study']);
  const t = totals(d);
  eq(t.study / MIN, 50 + 55 + 600);
  eq(t.break / MIN, 15);
  eq(t.over / MIN, 5);
  eq(t.off / MIN, 60);
  eq(t.breaks, 1);
});

test('excuses attach to overruns and off segments', () => {
  const b = ev('break_start', at(2026, 11, 23, 9, 50), { planned: 10 });
  const es = [
    ev('session_start', at(2026, 11, 23, 9)), b,
    ev('break_end', at(2026, 11, 23, 10, 10)),
    ev('excuse', at(2026, 11, 23, 10, 10), { ref: b.id, text: 'phone call' }),
    ev('leave', at(2026, 11, 23, 10, 30), { start: at(2026, 11, 23, 10, 30), end: at(2026, 11, 23, 10, 34), label: 'Texts' }),
  ];
  const d = buildDay(es, MON, at(2026, 11, 23, 11));
  const x = dayExcuses(d);
  eq(x.map((e) => e.kind), ['over', 'leave']);
  eq(x[0].text, 'phone call');
  eq(x[0].overBy, 10);
  eq(x[1].mins, 4);
});

test('ongoing break past planned shows overrun', () => {
  const es = [ev('session_start', at(2026, 11, 23, 9)), ev('break_start', at(2026, 11, 23, 10), { planned: 10 })];
  const d = buildDay(es, MON, at(2026, 11, 23, 10, 25));
  eq(d.state, 'break');
  eq(d.segs.map((s) => s.kind), ['study', 'break', 'over']);
  eq(totals(d).over / MIN, 15);
});

test('day left open past 6 AM drops trailing off time', () => {
  const es = [ev('session_start', at(2026, 11, 23, 20)), ev('session_end', at(2026, 11, 23, 23), { note: 'bed' })];
  const d = buildDay(es, MON, at(2026, 11, 24, 8));
  eq(d.state, 'ended');
  eq(totals(d).off, 0);
  eq(totals(d).study / HOUR, 3);
});

test('not started before first session', () => {
  const d = buildDay([], MON, at(2026, 11, 23, 9));
  eq(d.state, 'none');
});

test('pomodoro: counts study only, rolls over after a full block, resumes after early break', () => {
  // 30 min study, early break, 15 min more study -> 45 into block 1
  let es = [
    ev('session_start', at(2026, 11, 23, 9)),
    ev('break_start', at(2026, 11, 23, 9, 30), { planned: 5 }),
    ev('break_end', at(2026, 11, 23, 9, 35)),
  ];
  let d = buildDay(es, MON, at(2026, 11, 23, 9, 50));
  let p = pomodoro(d, at(2026, 11, 23, 9, 50));
  eq(p.done / MIN, 45); eq(p.block, 1); eq(p.due, false);
  // 50 min then break -> fresh block afterwards
  es = [
    ev('session_start', at(2026, 11, 23, 9)),
    ev('break_start', at(2026, 11, 23, 9, 52), { planned: 10 }),
    ev('break_end', at(2026, 11, 23, 10, 2)),
  ];
  d = buildDay(es, MON, at(2026, 11, 23, 10, 12));
  p = pomodoro(d, at(2026, 11, 23, 10, 12));
  eq(p.done / MIN, 10); eq(p.block, 2);
  // due at 50
  d = buildDay([ev('session_start', at(2026, 11, 23, 9))], MON, at(2026, 11, 23, 9, 51));
  eq(pomodoro(d, at(2026, 11, 23, 9, 51)).due, true);
  // paused while the break sheet is open
  eq(pomodoro(d, at(2026, 11, 23, 9, 51), at(2026, 11, 23, 9, 40)).done / MIN, 40);
});

// ---------- live sync merging ----------
const W = 45 * 24 * 3600 * 1000;
const NOW = at(2026, 11, 28, 12);
const st = (events = {}, messages = []) => ({ events, messages, watermark: null, lastFull: null });
const E = (id, user_id, ts) => ({ id, user_id, type: 'session_start', ts, day: dayKey(ts) });

test('incremental merge adds new rows and updates edited ones, no duplicates', () => {
  const s = st({ a: [E('1', 'a', NOW - HOUR)] }, [{ id: 'm1', ts: NOW - HOUR }]);
  s.watermark = '2026-11-28T10:00:00Z';
  mergeRows(s, { events: [{ ...E('1', 'a', NOW - HOUR), type: 'session_end' }, E('2', 'b', NOW)], messages: [{ id: 'm1', ts: 1 }, { id: 'm2', ts: NOW }], newest: '2026-11-28T11:00:00Z' }, { full: false, now: NOW, windowMs: W });
  eq(s.events.a.map((e) => e.type), ['session_end']);
  eq(s.events.b.map((e) => e.id), ['2']);
  eq(s.messages.map((m) => m.id), ['m1', 'm2']);
  eq(s.watermark, '2026-11-28T11:00:00Z');
  eq(s.lastFull, null);
});

test('incremental merge with nothing new keeps the watermark', () => {
  const s = st();
  s.watermark = '2026-11-28T10:00:00Z';
  mergeRows(s, { events: [], messages: [], newest: null }, { full: false, now: NOW, windowMs: W });
  eq(s.watermark, '2026-11-28T10:00:00Z');
});

test('full merge replaces the 45-day window but keeps older history and unsent rows', () => {
  const old = E('old', 'a', NOW - 60 * 24 * HOUR);
  const stale = E('stale', 'a', NOW - HOUR); // deleted on the server
  const unsent = E('unsent', 'me', NOW - MIN);
  const s = st({ a: [old, stale], me: [unsent] }, [{ id: 'oldm', ts: NOW - 60 * 24 * HOUR }, { id: 'gone', ts: NOW - HOUR }]);
  mergeRows(s, { events: [E('fresh', 'a', NOW)], messages: [{ id: 'new', ts: NOW }], newest: '2026-11-28T12:00:00Z' }, { full: true, now: NOW, windowMs: W, pendingIds: new Set(['unsent']) });
  eq(s.events.a.map((e) => e.id), ['old', 'fresh']);
  eq(s.events.me.map((e) => e.id), ['unsent']);
  eq(s.messages.map((m) => m.id), ['oldm', 'new']);
  eq(s.lastFull, NOW);
});

test('membership check and overlap', () => {
  eq(sameMembership([{ id: 'g', members: ['a', 'b'] }], [{ id: 'g', members: ['b', 'a'] }]), true);
  eq(sameMembership([{ id: 'g', members: ['a', 'b'] }], [{ id: 'g', members: ['a'] }]), false);
  eq(sinceWithOverlap('2026-11-28T10:00:00.000Z'), '2026-11-28T09:59:00.000Z');
  eq(sinceWithOverlap(null), null);
  eq(sinceWithOverlap('2026-11-28T19:35:45.393824+00:00'), '2026-11-28T19:34:45.393Z');
});

const el = document.getElementById('out');
const pass = results.filter((r) => r.ok).length;
el.textContent = `${pass}/${results.length} passed\n` + results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.ok ? '' : ' — ' + r.err}`).join('\n');
document.title = pass === results.length ? 'ALL PASS' : 'FAILURES';
