// App state. Two modes share everything here:
//  - demo: localStorage only, simulated friends (js/demo.js)
//  - live: Supabase (js/live.js). State is cached in localStorage for instant
//    start-up, every change goes through an outbox that retries when offline,
//    and friends' changes arrive in real time.
import { dayKey, buildDay } from './core.js';
import * as demo from './demo.js';
import { mergeRows, sameMembership, sinceWithOverlap } from './merge.js';

const KEYS = { demo: 'studygroup.v1', live: 'studygroup.live.v1' };
const listeners = new Set();
let S = null;
let mode = 'demo';
let live = null; // js/live.js module when in live mode

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const isPhone = () => matchMedia('(pointer: coarse)').matches;
export const isLive = () => mode === 'live';

const defaultSettings = () => ({ pomodoro: true, focus: false, focusOn: 'Study Focus On', focusOff: 'Study Focus Off', idleBlackSec: 30 });

function save() { if (S) localStorage.setItem(KEYS[mode], JSON.stringify(S)); }
function emit() { save(); listeners.forEach((f) => f()); }
export function on(f) { listeners.add(f); return () => listeners.delete(f); }
export const isSetUp = () => !!S && !!S.users?.[S.me]?.name;

// ---------- loading ----------
/** Demo mode: returns true if there is saved data. */
export function load() {
  mode = 'demo';
  try { S = JSON.parse(localStorage.getItem(KEYS.demo)); } catch { S = null; }
  if (S && demo.refreshFriends(S)) save();
  return !!S;
}

/** Live mode: show cached data right away, then sync from the server. */
export async function loadLive(liveModule, userId) {
  mode = 'live';
  live = liveModule;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(KEYS.live)); } catch {}
  if (cached && cached.me !== userId) cached = null; // someone else signed in
  S = cached || { me: userId, users: {}, groups: [], events: {}, messages: [], reads: {}, settings: defaultSettings(), pending: null, outbox: [] };
  S.outbox ||= [];
  try { await sync(); }
  catch (e) { if (!cached) throw e; console.warn('Offline, using saved data', e); }
  live.subscribe(onRemote);
  setInterval(flush, 15000);
  window.addEventListener('online', flush);
  flush();
}

/**
 * Catch up with the server. Normally downloads only rows that arrived since
 * the last sync. Re-downloads the full 45 days once a day, when asked, or when
 * someone joins or leaves a group (to get a newcomer's history).
 */
let syncing = null;
export function sync(full = false) {
  if (syncing) return syncing.then(() => (full ? sync(true) : undefined));
  syncing = (async () => {
    const now = Date.now();
    const meta = await live.fetchMeta();
    if (!S.lastFull || !S.watermark || now - S.lastFull > 24 * 3600 * 1000 || !sameMembership(meta.groups, S.groups)) full = true;
    const rows = await live.fetchRows(full ? null : sinceWithOverlap(S.watermark));
    S.users = meta.users;
    S.groups = meta.groups;
    const pendingIds = new Set(S.outbox.map((o) => o.ev?.id || o.m?.id).filter(Boolean));
    mergeRows(S, rows, { full, now, windowMs: live.WINDOW_MS, pendingIds });
    emit();
  })().finally(() => { syncing = null; });
  return syncing;
}

function onRemote(change) {
  if (!S) return;
  if (change.kind === 'event') {
    const list = (S.events[change.ev.user_id] ||= []);
    const i = list.findIndex((e) => e.id === change.ev.id);
    if (change.deleted) { if (i >= 0) list.splice(i, 1); }
    else if (i >= 0) list[i] = change.ev; else list.push(change.ev);
  } else if (change.kind === 'message') {
    if (!S.messages.some((m) => m.id === change.m.id)) S.messages.push(change.m);
  } else if (change.kind === 'profile') {
    S.users[change.p.id] = { ...(S.users[change.p.id] || {}), ...change.p };
  } else if (change.kind === 'groups') {
    sync(true).catch(() => {});
    return;
  } else if (change.kind === 'catchup') {
    sync().catch(() => {});
    return;
  }
  emit();
}

// ---------- outbox (live mode) ----------
let flushing = false;
function queue(op) {
  if (mode !== 'live') return;
  S.outbox.push(op);
  save();
  flush();
}
async function flush() {
  if (flushing || mode !== 'live' || !S?.outbox?.length) return;
  flushing = true;
  try {
    while (S.outbox.length) {
      await live.send(S.outbox[0], S.me);
      S.outbox.shift();
      save();
    }
  } catch (e) {
    console.warn('Will retry sending', e?.message || e);
  } finally {
    flushing = false;
  }
}
export const unsent = () => (S?.outbox?.length || 0);

// ---------- setup ----------
export function setup(name) {
  if (mode === 'live') {
    const p = { id: S.me, name: name.trim(), hue: S.users[S.me]?.hue || ['blue', 'teal', 'purple', 'coral', 'pink', 'amber', 'green'][Math.floor(Math.random() * 7)] };
    S.users[S.me] = p;
    queue({ t: 'prof', p });
    emit();
    return;
  }
  const groups = [
    { id: 'g-crew', name: 'Library crew', code: 'CREW42', members: ['me', 'mina', 'jae', 'dev'] },
    { id: 'g-sam', name: 'Sam', code: 'SAM7Q2', members: ['me', 'sam'] },
  ];
  S = {
    demo: true,
    me: 'me',
    users: { me: { id: 'me', name: name.trim() || 'You', hue: 'blue' }, ...Object.fromEntries(demo.FRIENDS.map((f) => [f.id, f])) },
    groups,
    events: { me: demo.myHistory() },
    messages: demo.seedMessages('g-crew', dmThread('me', 'sam'), uid),
    reads: {},
    settings: defaultSettings(),
    demoDay: null,
    pending: null,
  };
  demo.refreshFriends(S);
  emit();
}

export async function reset() {
  localStorage.removeItem(KEYS[mode]);
  if (mode === 'live') { await live.signOut(); location.reload(); return; }
  S = null;
  listeners.forEach((f) => f());
}

// ---------- reads ----------
export const meId = () => S.me;
export const me = () => S.users[S.me];
export const user = (id) => S.users[id] || { id, name: 'Friend', hue: 'gray' };
export const groups = () => S.groups;
export const group = (id) => S.groups.find((g) => g.id === id);
export const settings = () => (S.settings ||= defaultSettings());
export function setSetting(k, v) { settings()[k] = v; emit(); }
export function rename(name) {
  S.users[S.me].name = name;
  queue({ t: 'prof', p: S.users[S.me] });
  emit();
}

/** Events visible right now (demo friends' future events are hidden). */
export function events(userId, now = Date.now()) {
  const evs = S.events[userId] || [];
  return userId === S.me || mode === 'live' ? evs : evs.filter((e) => e.ts <= now);
}

export function day(userId, key = null, now = Date.now()) {
  const evs = events(userId, now);
  const k = key || currentDayKey(userId, now);
  return buildDay(evs, k, now);
}

/** The study day a user is "in": a session running past 6 AM stays on its day. */
export function currentDayKey(userId, now = Date.now()) {
  const evs = events(userId, now);
  const last = evs.reduce((a, e) => (!a || e.ts > a.ts ? e : a), null);
  const today = dayKey(now);
  if (last && last.day !== today) {
    const d = buildDay(evs, last.day, now);
    if (d.state === 'study' || d.state === 'break') return last.day;
  }
  return today;
}

export function coMembers() {
  const ids = new Set();
  for (const g of S.groups) for (const m of g.members) if (m !== S.me) ids.add(m);
  return [...ids];
}

// ---------- writes ----------
function putEvent(e) {
  (S.events[S.me] ||= []).push(e);
  queue({ t: 'ev', ev: e });
  emit();
  return e;
}
export function append(type, data = {}) {
  const now = Date.now();
  return putEvent({ id: uid(), type, ts: now, day: currentDayKey(S.me, now), device: isPhone() ? 'phone' : 'mac', ...data });
}
export function addExcuse(ref, text) {
  const evs = S.events[S.me];
  const i = evs.findIndex((e) => e.type === 'excuse' && e.ref === ref);
  if (i >= 0) { queue({ t: 'del', id: evs[i].id }); evs.splice(i, 1); }
  const refEv = evs.find((e) => e.id === ref);
  return putEvent({ id: uid(), type: 'excuse', ref, text, ts: Date.now(), day: refEv ? refEv.day : currentDayKey(S.me) });
}
function editEvent(ref, patch) {
  const e = S.events[S.me].find((x) => x.id === ref);
  if (!e) return;
  Object.assign(e, patch);
  queue({ t: 'ev', ev: e });
  emit();
}
export const setNote = (ref, note) => editEvent(ref, { note });
export const setLeaveLabel = (ref, label) => editEvent(ref, { label });
/** Record time spent outside the app during a session (strict mode). */
export function addLeave(start, end, label) {
  return putEvent({ id: uid(), type: 'leave', ts: start, start, end, label, day: currentDayKey(S.me, start), device: 'phone' });
}

// ---------- groups ----------
export async function createGroup(name) {
  if (mode === 'live') {
    const id = await live.createGroup(name);
    await sync();
    return group(id);
  }
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  const g = { id: 'g-' + uid(), name: name.trim() || 'New group', code, members: [S.me] };
  S.groups.push(g);
  emit();
  return g;
}
/** Live mode only. Throws with a readable message if the code is wrong or the group is full. */
export async function joinGroup(code) {
  if (mode !== 'live') throw new Error('Joining needs the live version. In demo mode there are no other real people.');
  const id = await live.joinGroup(code);
  await sync();
  return group(id);
}
export function leaveGroup(id) {
  S.groups = S.groups.filter((g) => g.id !== id);
  queue({ t: 'leave', gid: id });
  emit();
}

// ---------- messages ----------
export function dmThread(a, b) { return 'dm:' + [a, b].sort().join('|'); }
export function threadMembers(thread) {
  if (thread.startsWith('g:')) return group(thread.slice(2))?.members || [];
  return thread.slice(3).split('|');
}
export function threadTitle(thread) {
  if (thread.startsWith('g:')) return group(thread.slice(2))?.name || 'Group';
  const other = thread.slice(3).split('|').find((x) => x !== S.me);
  return user(other).name;
}
export function threads() {
  // A two-person group's chat is just the DM, so it isn't listed twice.
  return [...S.groups.filter((g) => g.members.length > 2).map((g) => 'g:' + g.id), ...coMembers().map((id) => dmThread(S.me, id))];
}

/**
 * Messages are held while the reader is studying: anything that arrived after
 * their current study stretch began stays hidden until their next break.
 */
export function messages(thread, now = Date.now()) {
  const all = S.messages.filter((m) => m.thread === thread && m.ts <= now).sort((a, b) => a.ts - b.ts);
  const hold = holdSince(now);
  if (hold === null) return { shown: all, held: 0 };
  const shown = all.filter((m) => m.from === S.me || m.ts < hold);
  return { shown, held: all.length - shown.length };
}
export function holdSince(now = Date.now()) {
  const d = day(S.me, null, now);
  if (d.state !== 'study') return null;
  return d.ongoing?.start ?? null;
}
export function send(thread, text, extra = {}) {
  const now = Date.now();
  const m = { id: uid(), thread, from: S.me, text, ts: now, ...extra };
  S.messages.push(m);
  queue({ t: 'msg', m });
  if (mode === 'demo' && thread.startsWith('dm:')) scheduleDemoReply(thread, now);
  emit();
  return m;
}
function scheduleDemoReply(thread, now) {
  const other = thread.slice(3).split('|').find((x) => x !== S.me);
  const evs = S.events[other] || [];
  const d = buildDay(evs.filter((e) => e.ts <= now), dayKey(now), now);
  let at = now + 20 * 1000;
  if (d.state === 'study') {
    const next = evs.filter((e) => e.ts > now && (e.type === 'break_start' || e.type === 'session_end')).sort((a, b) => a.ts - b.ts)[0];
    if (next) at = next.ts + 30 * 1000;
  }
  S.messages.push({ id: uid(), thread, from: other, text: demo.randomReply(), ts: at });
}
export function unread(thread, now = Date.now()) {
  const seen = S.reads[thread] || 0;
  return messages(thread, now).shown.filter((m) => m.from !== S.me && m.ts > seen).length;
}
export function markRead(thread) { S.reads[thread] = Date.now(); save(); }

// ---------- pending leave (strict mode) ----------
export const pending = () => S?.pending ?? null;
export function setPending(p) { if (!S) return; S.pending = p; save(); }

// ---------- push ----------
export async function savePushSubscription(sub) {
  if (mode !== 'live') throw new Error('Notifications need the live version.');
  await live.savePushSub(sub);
}
