// Supabase Edge Function "notify".
// Called by two Database Webhooks (INSERT on events, INSERT on messages).
// Sends a push notification to friends, except anyone who is studying right
// now: they'll see it in the app on their next break.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Server key: older projects inject SUPABASE_SERVICE_ROLE_KEY, newer ones SUPABASE_SECRET_KEYS.
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS') || '';
  try { const o = JSON.parse(raw); return o.default ?? Object.values(o)[0]; } catch { return raw; }
}
const sb = createClient(Deno.env.get('SUPABASE_URL')!, serverKey());
let vapidReady = false;
function initVapid() {
  if (vapidReady) return;
  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!pub || !priv) throw new Error('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY secrets are missing');
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:study-app@example.com', pub, priv);
  vapidReady = true;
}

const STATE_TYPES = ['session_start', 'break_start', 'break_end', 'session_end', 'day_end'];
const FRESH_MS = 3 * 60 * 1000;

async function stateOf(uid: string): Promise<string> {
  const { data } = await sb.from('events').select('type,ts').eq('user_id', uid).in('type', STATE_TYPES).order('ts', { ascending: false }).limit(1);
  const last = data?.[0];
  if (!last || Date.now() - Number(last.ts) > 18 * 3600 * 1000) return 'none';
  if (last.type === 'session_start' || last.type === 'break_end') return 'study';
  if (last.type === 'break_start') return 'break';
  return 'off';
}

async function name(uid: string) {
  const { data } = await sb.from('profiles').select('name').eq('id', uid).maybeSingle();
  return data?.name || 'A friend';
}

async function friendsOf(uid: string): Promise<string[]> {
  const { data: mine } = await sb.from('group_members').select('group_id').eq('user_id', uid);
  const ids = (mine || []).map((r) => r.group_id);
  if (!ids.length) return [];
  const { data } = await sb.from('group_members').select('user_id').in('group_id', ids);
  return [...new Set((data || []).map((r) => r.user_id))].filter((x) => x !== uid);
}

async function push(recipients: string[], payload: { title: string; body: string; tag: string }) {
  initVapid();
  let sent = 0;
  for (const r of recipients) {
    if ((await stateOf(r)) === 'study') continue; // held until their break
    const { data: subs } = await sb.from('push_subs').select('endpoint,sub').eq('user_id', r);
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint);
      }
    }
  }
  return sent;
}

async function onEvent(id: string) {
  const { data: ev } = await sb.from('events').select('*').eq('id', id).maybeSingle();
  if (!ev || Date.now() - Number(ev.ts) > FRESH_MS && ev.type !== 'excuse') return 0;
  const who = await name(ev.user_id);
  const d = ev.data || {};
  let body = '';
  switch (ev.type) {
    case 'session_start': {
      const { count } = await sb.from('events').select('id', { count: 'exact', head: true }).eq('user_id', ev.user_id).eq('day', ev.day).eq('type', 'session_start');
      body = (count || 0) > 1 ? who + ' is back to studying' : who + ' started studying';
      break;
    }
    case 'break_start': body = who + ' started a ' + d.planned + ' min break'; break;
    case 'break_end': {
      const { data: b } = await sb.from('events').select('ts,data').eq('user_id', ev.user_id).eq('type', 'break_start').lt('ts', ev.ts).order('ts', { ascending: false }).limit(1);
      const planned = b?.[0]?.data?.planned;
      const took = b?.[0] ? Math.round((Number(ev.ts) - Number(b[0].ts)) / 60000) : null;
      body = planned && took && took > planned ? who + ' is back from break, ' + (took - planned) + ' min over' : who + ' is back from break';
      break;
    }
    case 'session_end': body = who + ' stepped away' + (d.note ? ': ' + d.note : ''); break;
    case 'day_end': body = who + ' ended their study day'; break;
    case 'excuse': body = who + ': \u201c' + d.text + '\u201d'; break;
    default: return 0;
  }
  return push(await friendsOf(ev.user_id), { title: 'Study', body, tag: 'ev-' + ev.user_id });
}

async function onMessage(id: string) {
  const { data: m } = await sb.from('messages').select('*').eq('id', id).maybeSingle();
  if (!m || Date.now() - Number(m.ts) > FRESH_MS) return 0;
  const who = await name(m.sender);
  let recipients: string[] = [];
  let title = who;
  if (m.thread.startsWith('g:')) {
    const gid = m.thread.slice(2);
    const { data: g } = await sb.from('groups').select('name').eq('id', gid).maybeSingle();
    const { data: mem } = await sb.from('group_members').select('user_id').eq('group_id', gid);
    recipients = (mem || []).map((r) => r.user_id);
    title = who + ' \u00b7 ' + (g?.name || 'Group');
  } else {
    recipients = m.thread.slice(3).split('|');
  }
  return push(recipients.filter((r) => r !== m.sender), { title, body: m.text, tag: 'msg-' + m.thread });
}

Deno.serve(async (req) => {
  try {
    const p = await req.json();
    // Re-read the row from the database, so a forged request can't send made-up text.
    const id = p?.record?.id;
    if (!id || p.type !== 'INSERT') return new Response('ignored');
    const sent = p.table === 'events' ? await onEvent(id) : p.table === 'messages' ? await onMessage(id) : 0;
    return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(String(e), { status: 500 });
  }
});
