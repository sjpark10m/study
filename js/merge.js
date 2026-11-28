// Merging server rows into the local cache (live mode). Pure functions, tested in tests/.

/**
 * full: replace everything inside the 45-day window with the server's copy,
 *       keeping older local history (for the calendar) and unsent local rows.
 * incremental: add or update rows by id.
 * pendingIds: ids of my events/messages still waiting in the outbox.
 */
export function mergeRows(state, rows, { full, now, windowMs, pendingIds = new Set() }) {
  const cutoff = now - windowMs;
  if (full) {
    const events = {};
    for (const [uid, list] of Object.entries(state.events)) {
      const keep = list.filter((e) => e.ts < cutoff || pendingIds.has(e.id));
      if (keep.length) events[uid] = keep;
    }
    for (const e of rows.events) {
      const list = (events[e.user_id] ||= []);
      if (!list.some((x) => x.id === e.id)) list.push(e);
    }
    state.events = events;
    const keepMsgs = state.messages.filter((m) => m.ts < cutoff || pendingIds.has(m.id));
    const ids = new Set(keepMsgs.map((m) => m.id));
    state.messages = [...keepMsgs, ...rows.messages.filter((m) => !ids.has(m.id))];
  } else {
    for (const e of rows.events) {
      const list = (state.events[e.user_id] ||= []);
      const i = list.findIndex((x) => x.id === e.id);
      if (i >= 0) list[i] = e; else list.push(e);
    }
    const ids = new Set(state.messages.map((m) => m.id));
    for (const m of rows.messages) if (!ids.has(m.id)) state.messages.push(m);
  }
  if (rows.newest && (full || !state.watermark || rows.newest > state.watermark)) state.watermark = rows.newest;
  else if (full && !state.watermark) state.watermark = new Date(now).toISOString(); // nothing on the server yet
  if (full) state.lastFull = now;
  return state;
}

/** Same people in the same groups? If not, a full sync is needed to get newcomers' history. */
export function sameMembership(a = [], b = []) {
  const sig = (gs) => gs.map((g) => g.id + ':' + [...g.members].sort().join(',')).sort().join('|');
  return sig(a) === sig(b);
}

/** Server timestamp to ask "what's new since" with: a minute of overlap, so nothing slips through. */
export function sinceWithOverlap(watermark) {
  if (!watermark) return null;
  // Postgres sends microseconds (…45.393824+00:00); trim to milliseconds for every browser's Date.parse.
  const t = Date.parse(watermark.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isNaN(t) ? null : new Date(t - 60_000).toISOString();
}
