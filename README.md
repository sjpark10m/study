# Study

A study-accountability web app for a small group of friends. Add it to your
iPhone home screen (or open it on a Mac) and start a session. Your group
sees it. Take a break, say how long, and own it if you run over.

The design and every decision behind it are in [docs/design.md](docs/design.md).

## Run it on your Mac

```bash
python3 serve.py
```

Then open http://localhost:8642. To try it on your iPhone on the same Wi‑Fi,
it needs to be hosted (see "Next" below), because iPhones only allow
home-screen apps and notifications from https sites.

## Tests

With the server running, open http://localhost:8642/tests/. The title says
"ALL PASS" when the timing logic tests pass.

## What's here

| File | What it does |
| --- | --- |
| `js/core.js` | Study days (6 AM → 6 AM), timelines, totals, pomodoro. Pure logic. |
| `js/store.js` | App state for both modes, with an outbox that retries when offline. |
| `js/demo.js` | Simulated friends for demo mode. |
| `js/strict.js` | Phone strict mode: screen stays on, black when idle, leave detection. |
| `js/views/study.js` | Study screen, break / end session / excuse flows, digital clock page. |
| `js/views/clock.js` | Tracking clock you scrub with the minute hand. |
| `js/views/excuse.js` | IG-notes-style full-screen excuse view with replies. |
| `js/views/summary.js` | End-of-day summary, swipe through friends. |
| `js/views/history.js` | Calendar history and list of all past excuses. |
| `js/views/chat.js` | Group chats and DMs, held while you study. |
| `js/views/settings.js` | Groups, pomodoro, Focus shortcuts, idle timer, reset. |
| `js/live.js` | Supabase connection: sign-in by email code, loading, saving, live updates. |
| `js/push.js` | Turns on push notifications for a device. |
| `js/config.js` | Supabase address and keys. Empty means demo mode. |
| `supabase/schema.sql` | Database tables and the rules for who can see what. |
| `supabase/functions/notify/` | Sends notifications, held while the recipient studies. |

## Going live

Follow [SETUP.md](SETUP.md). With `js/config.js` empty the app runs in demo
mode; once it's filled in, it signs in and syncs with your friends.
Changes made offline are kept and sent when the connection comes back.
