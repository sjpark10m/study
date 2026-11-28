// Pure timing logic: study days, timelines, totals, pomodoro.
// Everything is derived from an append-only list of events.

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY_START_HOUR = 6; // a study day runs 6:00 AM -> 6:00 AM

const pad = (n) => String(n).padStart(2, '0');

/** Study-day key ("YYYY-MM-DD") for a timestamp. Before 6 AM counts as the previous day. */
export function dayKey(ts) {
  const d = new Date(ts);
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Timestamp of 6:00 AM that starts the study day. */
export function dayStart(key) {
  const d = keyToDate(key);
  d.setHours(DAY_START_HOUR, 0, 0, 0);
  return d.getTime();
}

/** Timestamp of 6:00 AM the next morning. */
export function dayEnd(key) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + 1);
  d.setHours(DAY_START_HOUR, 0, 0, 0);
  return d.getTime();
}

export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isWeekend(key) {
  const wd = keyToDate(key).getDay();
  return wd === 0 || wd === 6;
}

/** Earliest moment you may end the study day: 9:30 PM weekdays, 6:00 PM weekends. */
export function endDayThreshold(key) {
  const d = keyToDate(key);
  if (isWeekend(key)) d.setHours(18, 0, 0, 0);
  else d.setHours(21, 30, 0, 0);
  return d.getTime();
}

export function canEndDay(key, now) {
  return now >= endDayThreshold(key);
}

/**
 * Build the timeline for one study day from a user's events.
 * Segment kinds: study, break (within the planned length), over (break overrun), off (out of session).
 * State: none | study | break | off | ended
 */
export function buildDay(events, key, now) {
  const evs = events.filter((e) => e.day === key).sort((a, b) => a.ts - b.ts);
  const segs = [];
  const flags = [];
  const excuses = {};
  for (const e of evs) if (e.type === 'excuse') excuses[e.ref] = e.text;

  let state = 'none';
  let segStart = 0;
  let brk = null; // {id, start, planned}
  let off = null; // {id, start, note}
  let sessionDevice = null;
  let firstStart = null;
  let sessions = 0;

  const closeBreak = (t) => {
    const plannedEnd = brk.start + brk.planned * MIN;
    const excuse = excuses[brk.id];
    if (t > plannedEnd) {
      segs.push({ kind: 'break', start: brk.start, end: plannedEnd, planned: brk.planned, ref: brk.id });
      segs.push({ kind: 'over', start: plannedEnd, end: t, planned: brk.planned, ref: brk.id, excuse, breakStart: brk.start });
    } else {
      segs.push({ kind: 'break', start: brk.start, end: t, planned: brk.planned, ref: brk.id });
    }
    brk = null;
  };
  const closeOff = (t) => {
    segs.push({ kind: 'off', start: off.start, end: t, note: off.note, ref: off.id, excuse: excuses[off.id] });
    off = null;
  };

  for (const e of evs) {
    const t = e.ts;
    switch (e.type) {
      case 'session_start':
        if (state === 'study' || state === 'break' || state === 'ended') break;
        if (state === 'off') closeOff(t);
        if (firstStart === null) firstStart = t;
        sessions++;
        sessionDevice = e.device || 'phone';
        state = 'study';
        segStart = t;
        break;
      case 'break_start':
        if (state !== 'study') break;
        segs.push({ kind: 'study', start: segStart, end: t, device: sessionDevice });
        brk = { id: e.id, start: t, planned: e.planned };
        state = 'break';
        break;
      case 'break_end':
        if (state !== 'break') break;
        closeBreak(t);
        state = 'study';
        segStart = t;
        break;
      case 'session_end':
        if (state === 'study') segs.push({ kind: 'study', start: segStart, end: t, device: sessionDevice });
        else if (state === 'break') closeBreak(t);
        else break;
        off = { id: e.id, start: t, note: e.note || '' };
        state = 'off';
        break;
      case 'day_end':
        if (state === 'study') segs.push({ kind: 'study', start: segStart, end: t, device: sessionDevice });
        else if (state === 'break') closeBreak(t);
        else if (state === 'off') closeOff(t);
        state = 'ended';
        break;
      case 'leave':
        flags.push({ kind: 'leave', start: e.start, end: e.end, label: e.label || '', ref: e.id });
        break;
    }
  }

  // Open segments run to "now". A day left open past 6 AM auto-closes at the
  // last session end (trailing out-of-session time isn't counted).
  const pastDay = now >= dayEnd(key);
  let ongoing = null;
  if (state === 'study') {
    segs.push({ kind: 'study', start: segStart, end: now, device: sessionDevice, ongoing: true });
    ongoing = segs[segs.length - 1];
  } else if (state === 'break') {
    const b = brk;
    closeBreak(now);
    segs.filter((s) => s.ref === b.id).forEach((s) => (s.ongoing = true));
    ongoing = { kind: 'break', start: b.start, planned: b.planned, ref: b.id };
  } else if (state === 'off') {
    if (pastDay) state = 'ended';
    else {
      closeOff(now);
      segs[segs.length - 1].ongoing = true;
      ongoing = segs[segs.length - 1];
    }
  }

  return { key, state, segs, flags, firstStart, sessions, ongoing, device: sessionDevice, note: off?.note ?? currentNote(segs, state) };
}

function currentNote(segs, state) {
  if (state !== 'off') return '';
  const last = segs[segs.length - 1];
  return last?.note || '';
}

export function totals(day) {
  const t = { study: 0, break: 0, over: 0, off: 0, breaks: 0, overBreaks: 0 };
  const seenBreaks = new Set();
  for (const s of day.segs) {
    const d = Math.max(0, s.end - s.start);
    if (s.kind === 'study') t.study += d;
    else if (s.kind === 'break') { t.break += d; if (!seenBreaks.has(s.ref)) { seenBreaks.add(s.ref); t.breaks++; } }
    else if (s.kind === 'over') { t.break += d; t.over += d; t.overBreaks++; if (!seenBreaks.has(s.ref)) { seenBreaks.add(s.ref); t.breaks++; } }
    else if (s.kind === 'off') t.off += d;
  }
  return t;
}

/** Excuses and flags for a day, in time order, for lists and summaries. */
export function dayExcuses(day) {
  const out = [];
  for (const s of day.segs) {
    if (s.kind === 'over') {
      out.push({ kind: 'over', ts: s.breakStart, ref: s.ref, text: s.excuse || '', planned: s.planned, took: Math.round((s.end - s.breakStart) / MIN), overBy: Math.round((s.end - s.start) / MIN), ongoing: !!s.ongoing });
    } else if (s.kind === 'off') {
      out.push({ kind: 'off', ts: s.start, ref: s.ref, text: s.note || '', mins: Math.round((s.end - s.start) / MIN), ongoing: !!s.ongoing });
    }
  }
  for (const f of day.flags) {
    out.push({ kind: 'leave', ts: f.start, ref: f.ref, text: f.label || '', mins: Math.max(1, Math.round((f.end - f.start) / MIN)) });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/**
 * Pomodoro guide (50/10). Counts study time only. A break taken after a full
 * block starts a fresh block; an earlier break resumes the same block. Ending a
 * session resets. `pausedAt` freezes the count (break sheet open).
 */
export function pomodoro(day, now, pausedAt = null, blockMin = 50) {
  const block = blockMin * MIN;
  let acc = 0;
  let n = 1;
  const cap = pausedAt ?? now;
  for (const s of day.segs) {
    if (s.kind === 'study') {
      const end = s.ongoing ? Math.min(cap, s.end) : s.end;
      acc += Math.max(0, end - s.start);
    } else if (s.kind === 'break' || s.kind === 'over') {
      // at the start of a break, a full block rolls over
      if (s.kind === 'break' && acc >= block) { acc = 0; n++; }
    } else if (s.kind === 'off') {
      acc = 0; n = 1;
    }
  }
  return { done: acc, remaining: Math.max(0, block - acc), due: acc >= block, block: n, fraction: Math.min(1, acc / block) };
}

// ---------- formatting ----------
export function fmtDur(ms, { seconds = false } = {}) {
  ms = Math.max(0, ms);
  const h = Math.floor(ms / HOUR);
  const m = Math.floor((ms % HOUR) / MIN);
  const s = Math.floor((ms % MIN) / 1000);
  if (seconds) return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function fmtTime(ts, { ampm = true } = {}) {
  const d = new Date(ts);
  const h = d.getHours();
  const hr = h % 12 || 12;
  return `${hr}:${pad(d.getMinutes())}${ampm ? (h < 12 ? ' AM' : ' PM') : ''}`;
}

export function fmtDayLong(key) {
  return keyToDate(key).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}
