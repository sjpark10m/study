# Going live (free)

Two free accounts are involved: **Supabase** (database, sign-in, live
updates, notifications) and **GitHub** (hosts the website). Total time: about 20 minutes. Nothing here costs money.

## 1. Supabase project

1. Go to https://supabase.com, sign up, and click **New project**.
   Name it `study`, pick the region closest to you, and let it generate a
   database password. You won't need that password for the app, but save it
   in your password manager.
2. When the project is ready: **SQL Editor → New query**. Paste all of
   [supabase/schema.sql](supabase/schema.sql) and click **Run**. It should
   say "Success. No rows returned".
3. **Authentication → Sign In / Providers**: turn **Confirm email** off and
   save. Sign-in is email + password, and no email is ever sent. (Email links
   would open in Safari instead of the home-screen app, and Supabase's
   built-in email can't be customized without your own mail server.)

4. **Project Settings → API Keys**: copy the **publishable key** (starts
   with `sb_publishable_`, or the older "anon public" key). **Project
   Settings → Data API**: copy the **Project URL**. Put both in
   [js/config.js](js/config.js) (or send them to Claude). Both are safe to
   publish. The database rules decide who can see what.

## 2. Notifications

1. **Edge Functions → Deploy a new function → Via editor**. Name it
   `notify`, replace the sample code with all of
   [supabase/functions/notify/index.ts](supabase/functions/notify/index.ts),
   and deploy.
2. **Edge Functions → Secrets**: add the three lines from
   `supabase/secrets.local.txt` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT`). That file only exists on this Mac and isn't uploaded
   anywhere.
3. **Database → Webhooks → Create a new hook**, twice:
   - Name `notify-events`, table **events**, event **Insert**, type
     **Supabase Edge Functions**, function **notify**, method POST, and turn
     on **Add auth header with service key**.
   - Same again named `notify-messages` for table **messages**.

## 3. Website (GitHub Pages)

1. On https://github.com create a new repository named `study`. Make it
   **public** (Pages is free for public repos; there are no secrets in the
   code) and don't add a README.
2. Push this folder to it (Claude can do this):

   ```bash
   git init && git add -A && git commit -m "Study app" && git branch -M main
   git remote add origin https://github.com/YOUR-NAME/study.git && git push -u origin main
   ```

3. Repository **Settings → Pages**: Source **Deploy from a branch**, branch
   `main`, folder `/ (root)`. After a minute it's live at
   `https://YOUR-NAME.github.io/study/`.
4. Back in Supabase: **Authentication → URL Configuration → Site URL**, set
   it to that address.

## 4. On each phone

1. Open the site in **Safari** → **Share** → **Add to Home Screen**.
2. Open it from the new icon, create an account (email + password), pick a name.
3. **Settings → Notifications → Turn on**.
4. One person creates a group (**Settings → Create group**) and shares the
   invite code; everyone else uses **Join with code**.
5. Optional: **Settings → Turn on a Focus when I start** for the Study
   Focus shortcuts.

On a Mac, open the same address in Safari (File → Add to Dock) or any browser.
