// Settings: you, your groups, pomodoro, Focus shortcuts, install help.
import * as store from '../store.js';
import { esc, sheet, toast, icon } from '../ui.js';

export function render(root) {
  const me = store.me();
  const s = store.settings();
  const gs = store.groups();
  root.innerHTML = `<div class="scroll">
    <h1>Settings</h1>
    <p class="section-title">You</p>
    <div class="card"><div class="row"><div><div class="small muted">Name</div><strong>${esc(me.name)}</strong></div><button data-a="rename">Edit</button></div></div>

    <p class="section-title">Groups</p>
    ${gs.map((g) => `<div class="card">
      <div class="row"><strong>${esc(g.name)}</strong><button class="ghost danger small" data-leave="${g.id}" style="height:32px">Leave</button></div>
      <div class="small muted">${g.members.map((m) => esc(m === store.meId() ? 'You' : store.user(m).name)).join(', ')}</div>
      <div class="row" style="margin-top:8px"><span class="small muted">Invite code <span class="code" style="color:var(--text)">${esc(g.code)}</span></span><button class="icon" data-copy="${esc(g.code)}" aria-label="Copy code">${icon('copy')}</button></div>
    </div>`).join('')}
    <div class="row" style="gap:8px"><button style="flex:1" data-a="create">${icon('plus')} Create group</button><button style="flex:1" data-a="join">Join with code</button></div>

    <p class="section-title">Studying</p>
    <div class="card">
      <div class="row"><div><strong>Pomodoro guide (50/10)</strong><div class="small muted">Suggests a 10 min break every 50 min of study. Never starts breaks for you.</div></div><button class="switch ${s.pomodoro ? 'on' : ''}" data-sw="pomodoro" aria-label="Pomodoro guide"></button></div>
    </div>
    <div class="card">
      <div class="row"><div><strong>Black screen when idle</strong><div class="small muted">Phone only. Keeps the screen on but black to save battery.</div></div>
      <select data-idle style="background:var(--card-2);border:0.5px solid var(--line-2);border-radius:10px;padding:6px">${[15, 30, 60, 120].map((v) => `<option value="${v}" ${s.idleBlackSec === v ? 'selected' : ''}>${v < 60 ? v + 's' : v / 60 + ' min'}</option>`).join('')}</select></div>
    </div>
    <div class="card">
      <div class="row"><div><strong>Turn on a Focus when I start</strong><div class="small muted">Runs your iPhone Shortcuts to switch a Study Focus on and off.</div></div><button class="switch ${s.focus ? 'on' : ''}" data-sw="focus" aria-label="Focus shortcuts"></button></div>
      ${s.focus ? `<div class="stack" style="margin-top:12px">
        <label class="small muted">Shortcut to run on Start<input data-fn="focusOn" value="${esc(s.focusOn)}"></label>
        <label class="small muted">Shortcut to run on End<input data-fn="focusOff" value="${esc(s.focusOff)}"></label>
        <button class="ghost small" data-a="focushelp" style="height:32px">How to set this up</button></div>` : ''}
    </div>

    <p class="section-title">App</p>
    ${store.isLive() ? `<div class="card"><div class="row"><div><strong>Notifications</strong><div class="small muted" data-pushst>Checking…</div></div><button data-a="push">Turn on</button></div></div>` : ''}
    <div class="card"><button class="ghost" data-a="install" style="padding:0;height:auto">Add to your Home Screen</button></div>
    ${store.isLive()
      ? `<div class="card">${store.unsent() ? `<div class="small muted" style="margin-bottom:8px">${store.unsent()} change${store.unsent() > 1 ? 's' : ''} waiting to sync</div>` : ''}<button class="ghost danger" data-a="signout" style="padding:0;height:auto">Sign out</button></div>`
      : `<div class="card"><div class="small muted">Demo mode: your friends here are simulated, and everything is saved only on this device.</div>
      <button class="ghost danger" data-a="reset" style="padding:0;height:auto;margin-top:8px">Reset all data</button></div>`}
  </div>`;

  if (store.isLive()) {
    import('../push.js').then(async (push) => {
      const el = root.querySelector('[data-pushst]');
      const btn = root.querySelector('[data-a="push"]');
      const st = await push.status();
      if (!el) return;
      el.textContent = { on: 'On for this device. Held while you study.', off: 'Get notified when friends start, break, or message you.', blocked: 'Blocked. Allow them in your phone’s Settings → Notifications.', 'needs-install': 'Add the app to your Home Screen first.', unsupported: 'Not supported in this browser.' }[st];
      btn.style.display = st === 'on' || st === 'unsupported' ? 'none' : '';
    });
  }

  const A = {
    rename() {
      sheet(`<h2>Your name</h2><div class="stack"><input value="${esc(me.name)}" maxlength="30"><p class="err"></p><button class="primary">Save</button></div>`, {
        onMount: (el, close) => el.querySelector('button.primary').addEventListener('click', () => {
          const v = el.querySelector('input').value.trim();
          if (!v) { el.querySelector('.err').textContent = 'Enter a name'; return; }
          store.rename(v); close();
        }),
      });
    },
    create() {
      sheet(`<h2>New group</h2><p class="small muted" style="margin:0">You'll get an invite code to share.</p><div class="stack"><input placeholder="Library crew" maxlength="30"><p class="err"></p><button class="primary">Create</button></div>`, {
        onMount: (el, close) => el.querySelector('button.primary').addEventListener('click', async () => {
          const v = el.querySelector('input').value.trim();
          if (!v) { el.querySelector('.err').textContent = 'Give it a name'; return; }
          try { const g = await store.createGroup(v); close(); toast(`Created. Invite code: ${g.code}`, 6000); }
          catch (e) { el.querySelector('.err').textContent = `Couldn't create it: ${e.message}`; }
        }),
      });
    },
    join() {
      sheet(`<h2>Join a group</h2><p class="small muted" style="margin:0">Ask a friend for their group's invite code. It's in their Settings.</p><div class="stack"><input placeholder="CREW42" maxlength="8" style="text-transform:uppercase" class="code" autocapitalize="characters"><p class="err"></p><button class="primary">Join</button></div>`, {
        onMount: (el, close) => el.querySelector('button.primary').addEventListener('click', async () => {
          const v = el.querySelector('input').value.trim();
          if (!v) { el.querySelector('.err').textContent = 'Enter a code'; return; }
          try { const g = await store.joinGroup(v); close(); toast(`You joined ${g?.name || 'the group'}`); }
          catch (e) { el.querySelector('.err').textContent = e.message; }
        }),
      });
    },
    async push() {
      try { const p = await import('../push.js'); await p.enable(); toast('Notifications are on'); render(root); }
      catch (e) { toast(e.message, 5000); }
    },
    signout() {
      sheet(`<h2>Sign out?</h2><p class="small muted">Your data stays saved. Sign back in with the same email to get it back.</p><div class="stack"><button class="primary">Sign out</button><button class="ghost">Cancel</button></div>`, {
        onMount: (el, close) => {
          el.querySelector('.primary').addEventListener('click', () => { close(); store.reset(); });
          el.querySelector('.ghost').addEventListener('click', close);
        },
      });
    },
    focushelp() {
      sheet(`<h2>Set up a Study Focus</h2>
        <ol class="small" style="padding-left:20px;line-height:1.7">
          <li>Settings → Focus → + → Custom. Name it <strong>Study</strong>. Allow calls, Messages, and this app. Silence everything else.</li>
          <li>Open Shortcuts → + → add action <strong>Set Focus</strong> → Study → <strong>On</strong>. Name the shortcut <strong>${esc(s.focusOn)}</strong>.</li>
          <li>Make another: Set Focus → Study → <strong>Off</strong>. Name it <strong>${esc(s.focusOff)}</strong>.</li>
          <li>Pressing Start will jump to Shortcuts for a second. Tap the back arrow in the top-left corner to return.</li>
        </ol><button class="primary" style="width:100%">Got it</button>`, { onMount: (el, close) => el.querySelector('button').addEventListener('click', close) });
    },
    install() {
      sheet(`<h2>Add to Home Screen</h2>
        <ol class="small" style="padding-left:20px;line-height:1.7">
          <li>Open this page in <strong>Safari</strong> on your iPhone.</li>
          <li>Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</li>
          <li>Open it from the new icon. It runs full screen, and can send you notifications once the live version is connected.</li>
          <li>On a Mac, in Safari: File → <strong>Add to Dock</strong>.</li>
        </ol><button class="primary" style="width:100%">Got it</button>`, { onMount: (el, close) => el.querySelector('button').addEventListener('click', close) });
    },
    reset() {
      sheet(`<h2>Reset all data?</h2><p class="small muted">This deletes your sessions, excuses, history and messages on this device. It can't be undone.</p><div class="stack"><button class="primary danger" style="background:var(--danger);color:#fff">Delete everything</button><button class="ghost">Cancel</button></div>`, {
        onMount: (el, close) => {
          el.querySelector('.danger').addEventListener('click', () => { close(); store.reset(); });
          el.querySelector('.ghost').addEventListener('click', close);
        },
      });
    },
  };
  root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => A[b.dataset.a]()));
  root.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => store.setSetting(b.dataset.sw, !s[b.dataset.sw])));
  root.querySelectorAll('[data-fn]').forEach((i) => i.addEventListener('change', () => store.setSetting(i.dataset.fn, i.value.trim() || i.defaultValue)));
  root.querySelector('[data-idle]').addEventListener('change', (e) => store.setSetting('idleBlackSec', +e.target.value));
  root.querySelectorAll('[data-leave]').forEach((b) => b.addEventListener('click', () => {
    const g = store.group(b.dataset.leave);
    sheet(`<h2>Leave ${esc(g.name)}?</h2><p class="small muted">You'll stop seeing this group's activity and chat.</p><div class="stack"><button class="primary">Leave group</button><button class="ghost">Cancel</button></div>`, {
      onMount: (el, close) => {
        el.querySelector('.primary').addEventListener('click', () => { store.leaveGroup(g.id); close(); });
        el.querySelector('.ghost').addEventListener('click', close);
      },
    });
  }));
  root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => { navigator.clipboard?.writeText(b.dataset.copy); toast('Code copied'); }));
}
