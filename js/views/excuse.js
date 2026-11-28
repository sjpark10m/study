// IG-notes-style full screen for one excuse / note / flag.
import * as store from '../store.js';
import { fmtTime, fmtDur, MIN } from '../core.js';
import { esc, avatar, full, icon, toast } from '../ui.js';

function detail(x) {
  if (x.kind === 'over') return x.ongoing ? `Break · planned ${x.planned} min, ${x.overBy} min over so far` : `Break · planned ${x.planned} min, took ${x.took}`;
  if (x.kind === 'off') return `Out of session · ${fmtDur(x.mins * MIN)}${x.ongoing ? ' so far' : ''}`;
  return `Left the app · ${x.mins} min`;
}
function header(x) {
  const what = x.kind === 'over' ? 'Break overrun' : x.kind === 'off' ? 'Out of session' : 'Left the app';
  return `${fmtTime(x.ts)} · ${what}`;
}

/** x: an item from dayExcuses(), or {kind:'off', text, ts, ...} for a live note. */
export function openExcuse(userId, x) {
  const u = store.user(userId);
  const mine = userId === store.meId();
  const empty = !x.text;
  const placeholder = x.kind === 'over' ? (mine ? 'Tap to add an excuse' : 'No excuse given') : x.kind === 'off' ? 'No note' : 'No answer';
  full(`
    <div class="top"><button class="icon ghost" data-close aria-label="Close">${icon('x')}</button><span class="small muted">${esc(header(x))}</span><span style="width:40px"></span></div>
    <div class="bubble-wrap">
      <div>
        <div class="bubble ${empty ? 'empty' : ''}" ${mine ? 'role="button" tabindex="0" style="cursor:pointer"' : ''}>${esc(x.text || placeholder)}</div>
        <div class="tail"></div>
      </div>
      ${avatar(u, 'none', { size: 96 }).replace('ring-none', '')}
      <h3>${esc(mine ? 'You' : u.name)}</h3>
      <p class="small muted" style="margin:-10px 0 0">${esc(detail(x))}</p>
      ${mine ? '<p class="tiny faint" style="margin:0">Tap the bubble to edit</p>' : ''}
    </div>
    ${mine ? '' : `<form class="reply"><input name="t" placeholder="Reply to ${esc(u.name)}" autocomplete="off"><button class="icon" aria-label="Send">${icon('send')}</button></form>
    <p class="tiny faint" style="text-align:center;margin:-6px 0 12px">Replies go to your DM with ${esc(u.name)}</p>`}
  `, {
    onMount: (el, close) => {
      const form = el.querySelector('form');
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = form.t.value.trim();
        if (!v) return;
        store.send(store.dmThread(store.meId(), userId), v, { quote: x.text || header(x) });
        form.t.value = '';
        toast(store.day(userId).state === 'study' ? `Sent. ${u.name} will see it on their next break.` : `Sent to ${u.name}.`);
      });
      if (mine && x.ref) {
        const b = el.querySelector('.bubble');
        const edit = () => {
          const v = prompt(x.kind === 'off' ? 'Your note' : x.kind === 'leave' ? 'Where did you go?' : 'Your excuse', x.text || '');
          if (v === null) return;
          if (x.kind === 'off') store.setNote(x.ref, v.trim());
          else if (x.kind === 'leave') store.setLeaveLabel(x.ref, v.trim());
          else store.addExcuse(x.ref, v.trim());
          x.text = v.trim();
          b.textContent = x.text || placeholder;
          b.classList.toggle('empty', !x.text);
        };
        b.addEventListener('click', edit);
      }
    },
  });
}
