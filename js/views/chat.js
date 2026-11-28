// Group chats and DMs. Messages to someone who's studying wait for their break.
import * as store from '../store.js';
import { fmtTime } from '../core.js';
import { esc, avatar, ringFor, full, icon } from '../ui.js';

function statusPill(id) {
  const d = store.day(id);
  if (d.state === 'break') return '<span class="pill break">On break now</span>';
  if (d.state === 'study') return '<span class="pill study">Studying</span>';
  if (d.state === 'off') return '<span class="pill off">Off</span>';
  return '<span class="pill off">Not studying</span>';
}

function groupPill(thread) {
  const ids = store.threadMembers(thread).filter((m) => m !== store.meId());
  const onBreak = ids.filter((id) => store.day(id).state === 'break').length;
  return onBreak ? `<span class="pill break">${onBreak} on break</span>` : '';
}

export function render(root) {
  const ts = store.threads();
  const held = ts.reduce((a, t) => a + store.messages(t).held, 0);
  root.innerHTML = `<div class="scroll">
    <h1>Chat</h1>
    ${held ? `<div class="held">${held} new message${held > 1 ? 's are' : ' is'} waiting for your next break</div>` : ''}
    <div>${ts.map((t) => {
      const isG = t.startsWith('g:');
      const other = isG ? null : store.threadMembers(t).find((x) => x !== store.meId());
      const { shown } = store.messages(t);
      const last = shown[shown.length - 1];
      const un = store.unread(t);
      const u = isG ? { name: store.threadTitle(t), hue: 'gray' } : store.user(other);
      return `<button class="thread-row" data-t="${esc(t)}">
        ${isG ? `<div class="av h-gray">${icon('chat')}</div>` : avatar(u, ringFor(store.day(other)))}
        <div class="meta"><div class="row"><strong>${esc(store.threadTitle(t))}</strong>${isG ? groupPill(t) : statusPill(other)}</div>
        <div class="p">${last ? esc((last.from === store.meId() ? 'You: ' : isG ? store.user(last.from).name + ': ' : '') + last.text) : '<span class="faint">No messages yet</span>'}</div></div>
        ${un ? `<span class="badge" style="position:static">${un}</span>` : ''}
      </button>`;
    }).join('')}</div>
    <p class="tiny faint" style="margin-top:14px">While you're studying, new messages are held until your break. Messages you send to someone who's studying reach them on their next break.</p>
  </div>`;
  root.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => openThread(b.dataset.t)));
}

export function openThread(thread) {
  const isG = thread.startsWith('g:');
  const others = store.threadMembers(thread).filter((m) => m !== store.meId());
  let el;
  const draw = () => {
    if (!el) return;
    const { shown, held } = store.messages(thread);
    const box = el.querySelector('.msgs');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = shown.map((m) => `<div class="msg ${m.from === store.meId() ? 'mine' : ''}">
      ${isG && m.from !== store.meId() ? `<div class="who">${esc(store.user(m.from).name)}</div>` : ''}
      ${m.quote ? `<div class="quote">${esc(m.quote)}</div>` : ''}${esc(m.text)}
      <div class="tiny" style="opacity:.6;margin-top:2px">${fmtTime(m.ts)}</div></div>`).join('')
      + (held ? `<div class="held">${held} new message${held > 1 ? 's' : ''} waiting for your break</div>` : '')
      || '<p class="small faint" style="text-align:center;margin-top:40px">Say hi</p>';
    if (atBottom || !box.dataset.init) { box.scrollTop = box.scrollHeight; box.dataset.init = '1'; }
    el.querySelector('.sub').innerHTML = subtitle();
    store.markRead(thread);
  };
  const subtitle = () => {
    if (isG) {
      const onBreak = others.filter((id) => store.day(id).state === 'break').map((id) => store.user(id).name);
      return onBreak.length ? `${esc(onBreak.join(', '))} on break now` : 'Nobody on break right now';
    }
    const d = store.day(others[0]);
    const n = esc(store.user(others[0]).name);
    if (d.state === 'study') return `${n} is studying · they'll see this on their next break`;
    if (d.state === 'break') return `${n} is on break · messages arrive now`;
    return `${n} isn't in a session`;
  };
  const unsub = store.on(draw);
  const iv = setInterval(draw, 10000);
  full(`
    <div class="top"><button class="icon ghost" data-close aria-label="Back">${icon('left')}</button>
      <div style="text-align:center"><strong>${esc(store.threadTitle(thread))}</strong><div class="tiny muted sub"></div></div><span style="width:40px"></span></div>
    <div class="msgs"></div>
    <form class="reply"><input name="t" placeholder="Message" autocomplete="off"><button class="icon" aria-label="Send">${icon('send')}</button></form>`, {
    onClose: () => { unsub(); clearInterval(iv); },
    onMount: (e) => {
      el = e;
      const form = el.querySelector('form');
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const v = form.t.value.trim();
        if (!v) return;
        store.send(thread, v);
        form.t.value = '';
        const box = el.querySelector('.msgs');
        box.scrollTop = box.scrollHeight;
      });
      draw();
    },
  });
}
