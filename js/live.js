// Supabase connection for live mode. Only loaded when js/config.js is filled in.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'studygroup.auth' },
});

// ---------- auth ----------
export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session;
}
// Email + password. "Confirm email" is off in Supabase, so no email is ever sent.
export async function signInPassword(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}
export async function signUpPassword(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error('Account created, but email confirmation is still turned on in Supabase. Turn off "Confirm email", then sign in.');
  return data.session;
}
export async function signOut() { await sb.auth.signOut(); }

// ---------- mapping ----------
const toEvent = (r) => ({ ...(r.data || {}), id: r.id, type: r.type, ts: Number(r.ts), day: r.day, user_id: r.user_id });
const fromEvent = (e, me) => {
  const { id, type, ts, day, user_id, ...data } = e;
  return { id, user_id: me, type, ts, day, data };
};
const toMsg = (r) => ({ id: r.id, thread: r.thread, from: r.sender, text: r.text, quote: r.quote || undefined, ts: Number(r.ts) });

async function all(q) {
  // PostgREST returns at most 1000 rows per request; page through.
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

// ---------- reads ----------
export const WINDOW_MS = 45 * 24 * 3600 * 1000;

/** People and groups. Always fetched in full: it's only a handful of rows. */
export async function fetchMeta() {
  const [profiles, groups, members] = await Promise.all([
    all(() => sb.from('profiles').select('id,name,hue')),
    all(() => sb.from('groups').select('id,name,code').order('created_at')),
    all(() => sb.from('group_members').select('group_id,user_id,joined_at').order('joined_at')),
  ]);
  const users = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const gs = groups.map((g) => ({ ...g, members: members.filter((m) => m.group_id === g.id).map((m) => m.user_id) }));
  return { users, groups: gs };
}

/**
 * Study events and messages. With `since` (a server timestamp), only rows the
 * server received after it; without, the last 45 days.
 * `newest` is the latest server timestamp seen, to use as the next `since`.
 */
export async function fetchRows(since = null) {
  const ev = () => sb.from('events').select('id,user_id,type,ts,day,data,created_at');
  const ms = () => sb.from('messages').select('id,thread,sender,text,quote,ts,created_at');
  const cutoff = Date.now() - WINDOW_MS;
  const [events, messages] = await Promise.all([
    all(() => (since ? ev().gt('created_at', since) : ev().gte('ts', cutoff)).order('created_at')),
    all(() => (since ? ms().gt('created_at', since) : ms().gte('ts', cutoff)).order('created_at')),
  ]);
  let newest = null;
  for (const r of [...events, ...messages]) if (!newest || r.created_at > newest) newest = r.created_at;
  return { events: events.map(toEvent), messages: messages.map(toMsg), newest };
}

// ---------- writes (called from the outbox, retried until they succeed) ----------
export async function send(op, me) {
  let res;
  if (op.t === 'ev') res = await sb.from('events').upsert(fromEvent(op.ev, me));
  else if (op.t === 'del') res = await sb.from('events').delete().eq('id', op.id);
  else if (op.t === 'msg') res = await sb.from('messages').upsert({ id: op.m.id, thread: op.m.thread, sender: me, text: op.m.text, quote: op.m.quote ?? null, ts: op.m.ts });
  else if (op.t === 'prof') res = await sb.from('profiles').upsert({ id: me, name: op.p.name, hue: op.p.hue });
  else if (op.t === 'leave') res = await sb.from('group_members').delete().eq('group_id', op.gid).eq('user_id', me);
  else return;
  if (res.error) {
    // A row the server refuses for good (bad data) shouldn't block the queue forever.
    if (res.error.code && /^(22|23|42)/.test(res.error.code)) { console.error('Dropped', op, res.error); return; }
    throw res.error;
  }
}

export async function createGroup(name) {
  const { data, error } = await sb.rpc('create_group', { gname: name });
  if (error) throw new Error(error.message);
  return data;
}
export async function joinGroup(code) {
  const { data, error } = await sb.rpc('join_group', { gcode: code });
  if (error) throw new Error(error.message);
  return data;
}
export async function savePushSub(sub) {
  const json = sub.toJSON();
  const { error } = await sb.from('push_subs').upsert({ endpoint: json.endpoint, sub: json });
  if (error) throw error;
}

// ---------- realtime ----------
export function subscribe(cb) {
  sb.channel('study')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, (p) => {
      if (p.eventType === 'DELETE') cb({ kind: 'event', deleted: true, ev: { id: p.old.id, user_id: p.old.user_id } });
      else cb({ kind: 'event', ev: toEvent(p.new) });
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => cb({ kind: 'message', m: toMsg(p.new) }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (p) => p.new?.id && cb({ kind: 'profile', p: p.new }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, () => cb({ kind: 'groups' }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, () => cb({ kind: 'groups' }))
    .subscribe();
  // Catch up after the phone wakes up or the connection drops (new rows only).
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cb({ kind: 'catchup' }); });
}
