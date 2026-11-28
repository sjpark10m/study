# Study group app — design

## Why
A small circle of friends (a handful, ever) keep each other studying through
visibility and gentle peer pressure. The app is honest bookkeeping: when you
study, when you break, how long you said vs. how long you took, and why.
Honor code is assumed; nothing has to be tamper-proof.

## Platform decisions
- **Free, no App Store.** A web app added to the iPhone home screen
  (Share → Add to Home Screen). Same site works on Mac in a browser.
- **No build step.** Plain HTML/CSS/JS modules (Node isn't installed).
- **Backend:** Supabase free tier (auth, Postgres, realtime, edge function for
  web push). Until it's connected, the app runs in **demo mode**: data in
  localStorage with simulated friends.
- **Hosting:** GitHub Pages or Cloudflare Pages (free).
- **Can't do on the web:** block other apps, silence other apps'
  notifications, lock the phone. Substitutes below.

## Core rules
- **Study day** runs 6:00 AM → 6:00 AM. Weekday/weekend is the day it started.
- **End study day** is offered after ending a session if it's past 9:30 PM
  (Mon–Fri) or 6:00 PM (Sat–Sun). Unended days auto-close at 6:00 AM.
- **States:** not started · studying · on break · out of session · day ended.
- **Out-of-session time** runs from your first Start of the day until you end
  the day (option A). Before your first Start you show "hasn't started yet".
- **Ending a session (not the day)** requires a short note; it shows under
  your icon like an IG note until you start again.
- **Break:** tap Break → sheet asks length. If you return late, you may add an
  excuse. Friends see planned vs actual.
- **Pomodoro guide 50/10** (toggle, on by default): counts study time only,
  pauses while the break sheet is open and during breaks, never starts a break
  itself. When on, the break sheet suggests 10 min. A break taken after a full
  50 min starts a fresh block; an earlier break resumes the block.
- **Strict mode (phone):** screen stays on (wake lock). After ~30s idle the
  screen goes pure black; tap to wake. Swipe to a landscape, dim digital
  clock. Leaving the app during a session is flagged; on return you're asked
  "where'd you go?" (Call / Texts / Study material / custom). Friends see the
  duration and answer.
- **Mac:** same UI, no leave detection (you study on the computer). Sessions
  started on a Mac show a laptop badge.
- **Focus:** a website can't set Focus. Optional: Start/End can open iOS
  Shortcuts ("Study Focus on/off") via a `shortcuts://` link.

## Groups and chat
- Separate groups. You have one status, shared with all your groups.
- Join by invite code. Groups of 2–8.
- Study screen shows one group's icons at a time (tabs). Rings: green
  studying, yellow break, orange over, gray off.
- Group chat per group, DMs with anyone you share a group with.
- **Message delivery:** messages and pushes to someone who is studying are
  held until they're on break (or out of session). Senders can see whether
  the recipient is on break right now.

## Screens
1. Study screen: group tabs, timer, pomodoro bar, member icons + notes,
   Break / End session (or Start).
2. Break sheet; overrun excuse prompt; out-of-session note prompt;
   "where'd you go?" prompt.
3. Idle black screen; landscape digital clock page.
4. Tracking clock (tap an icon): 12-hour face, drag the minute hand to replay
   the day; ring paints study/break/over/off; list of excuses and flags.
5. Excuse full screen (IG-notes style): big bubble over the person's icon,
   detail line, reply box → DM.
6. End-of-day summary: study / break / between-session totals and excuses;
   swipe right for each group member's day (same clock + still-studying state).
7. History: calendar of days with totals; tap a day for its summary; list of
   all past excuses.
8. Chat: group chats and DMs, with "on break now" indicators.

## Data model
Everything derives from an append-only **event log** per user:
`session_start`, `break_start {planned}`, `break_end`, `session_end {note}`,
`day_end`, `leave {start, end, label}`, `excuse {for, text}`.
Timelines, totals, and current state are computed from events.

## Left to the builder
Exact visual polish, icon art, wording of prompts, demo-friend behavior.
