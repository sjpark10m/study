// Simulated friends for demo mode. Their days are generated from a seed, and
// only events up to "now" are visible, so they unfold in real time.
import { dayStart, addDays, dayKey, MIN, HOUR } from './core.js';

export const FRIENDS = [
  { id: 'mina', name: 'Mina', hue: 'teal' },
  { id: 'jae', name: 'Jae', hue: 'purple' },
  { id: 'dev', name: 'Dev', hue: 'coral' },
  { id: 'sam', name: 'Sam', hue: 'pink' },
];
const BREAK_EXCUSES = [
  'Got a call from my mom and it ran a little long.',
  'Ran into a friend at the café and we talked about the midterm, then I lost track of time scrolling afterward.',
  'Line at the coffee place was way longer than expected.',
  'Started watching one YouTube video and it turned into three. My bad.',
  'Had to help my roommate move a couch.',
  'Took a nap that was supposed to be 10 minutes.',
];
const OFF_NOTES = ['Lunch with family', 'Gym', 'Shift at the bookstore until 5, then dinner', 'Class until 3', 'Dinner', 'Walking the dog', 'Club meeting', 'Commuting home'];
const LEAVE_LABELS = ['Texts', 'Call', 'Study material', 'Texts', 'Checked email'];

function rngFor(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

export function genDay(userId, key) {
  const r = rngFor(userId + key);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (a, b) => a + r() * (b - a);
  const out = [];
  const push = (type, ts, extra = {}) => { const e = { id: `${userId}-${key}-${out.length}`, type, ts: Math.round(ts), day: key, ...extra }; out.push(e); return e; };
  if (r() < 0.08) return out; // a day off now and then
  let t = dayStart(key) + between(2.2, 4) * HOUR;
  const stop = dayStart(key) + between(15.5, 17.5) * HOUR; // ~9:30 PM to 11:30 PM
  push('session_start', t, { device: r() < 0.25 ? 'mac' : 'phone' });
  while (t < stop) {
    const cycles = 1 + Math.floor(r() * 3);
    for (let c = 0; c < cycles && t < stop; c++) {
      const study = between(35, 60) * MIN;
      if (r() < 0.25) { const ls = t + study * r(); push('leave', ls, { start: ls, end: ls + between(1, 7) * MIN, label: pick(LEAVE_LABELS) }); }
      t += study;
      const planned = pick([5, 10, 10, 10, 15]);
      const b = push('break_start', t, { planned });
      const over = r() < 0.35 ? between(3, 18) : -between(0, 2);
      t += (planned + over) * MIN;
      push('break_end', t);
      if (over > 0 && r() < 0.75) push('excuse', t + 1000, { ref: b.id, text: pick(BREAK_EXCUSES) });
    }
    t += between(30, 60) * MIN;
    if (t >= stop) break;
    push('session_end', t, { note: pick(OFF_NOTES) });
    t += between(20, 75) * MIN;
    push('session_start', t, { device: r() < 0.25 ? 'mac' : 'phone' });
  }
  push('day_end', t + 30 * 1000);
  return out;
}

/** Fill in friends' last 30 days (and today). */
export function refreshFriends(S) {
  const today = dayKey(Date.now());
  if (S.demoDay === today) return false;
  for (const f of FRIENDS) {
    const have = new Set((S.events[f.id] || []).map((e) => e.day));
    const evs = (S.events[f.id] || []).slice();
    for (let i = 30; i >= 0; i--) { const k = addDays(today, -i); if (!have.has(k)) evs.push(...genDay(f.id, k)); }
    S.events[f.id] = evs;
  }
  S.demoDay = today;
  return true;
}

export function myHistory() {
  const today = dayKey(Date.now());
  const evs = [];
  for (let i = 21; i >= 1; i--) evs.push(...genDay('me', addDays(today, -i)).map((e) => ({ ...e, id: 'me-' + e.id })));
  evs.forEach((e) => { if (e.type === 'excuse') e.ref = 'me-' + e.ref; });
  return evs;
}

export function seedMessages(groupId, dm, uid) {
  const s = dayStart(dayKey(Date.now()));
  return [
    { id: uid(), thread: 'g:' + groupId, from: 'jae', text: 'Library 2nd floor is open again btw', ts: s + 3.2 * HOUR },
    { id: uid(), thread: 'g:' + groupId, from: 'mina', text: 'Anyone else doing the chem problem set today?', ts: s + 4.1 * HOUR },
    { id: uid(), thread: 'g:' + groupId, from: 'dev', text: 'Yeah after my shift', ts: s + 4.5 * HOUR },
    { id: uid(), thread: dm, from: 'sam', text: 'Starting at 10 tomorrow?', ts: s + 2.5 * HOUR },
  ];
}

const REPLIES = ['Haha fair', 'Ok sounds good', 'Back to it after this', 'Yep!', 'Lol same', 'Got it, see you at the library'];
export const randomReply = () => REPLIES[Math.floor(Math.random() * REPLIES.length)];
