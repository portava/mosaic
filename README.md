# Mosaic
[Open the planner](https://portava.github.io/mosaic/)

Use **Sign in → Create account** with a username (3–32 letters, digits or underscores) and a password of at least 10 characters. Usernames are case-insensitive. Save the password in a password manager. No email recovery is available. Change it while signed in under **My account**.

Guest plans stay in this browser. Choose **Copy my plan** on first sign-in, or use **Settings → Copy device plan to account**. Copying or importing replaces the account plan. The earlier ChatGPT-hosted app uses separate storage. Export its JSON backup and import once under **Settings** to transfer it. Its reminders remain separate.

Signed-in changes are cached on this device and synced to Supabase. Other devices refresh when focused or about every 20 seconds while open. If two devices change the same plan while offline, Settings lets you export a backup and choose which version to keep. Sign out on shared devices.

## Habit reminders
Sign in and open **Settings → Habit reminders → Enable reminders** on each device. Select **Set time** next to a habit, or open a habit in Today and check **Remind me if unfinished**. Clear the checkbox to remove that time. Changing a time syncs across your account. **Turn off** stops delivery on this device without deleting habit times. **Send test** sends a manual test, independent of habit completion.

The scheduler uses each device’s saved time zone. After traveling, open Settings to adopt the new zone. On iPhone or iPad, add the site to the Home Screen using Safari and open the installed app. Each scheduled alert uses the latest synced quantity, start date and weekday rules. Reaching or exceeding the target suppresses the alert. Finish syncing offline changes before the reminder time. An alert already handed to a push provider cannot be recalled.

One private alert groups unfinished habits that share a minute. Tap to log the remaining habits. The database checks every minute, with up to 40 devices per batch. Busy periods may delay delivery. Old slots beyond 30 minutes or the local calendar day are skipped.

## Hosting
GitHub Pages serves main at the repository root. Supabase Auth manages password login using internal, non-deliverable username aliases. The pinned browser SDK is @supabase/supabase-js 2.121.0. Only the public project URL and publishable key belong in the browser. The database schema in schema.sql limits each signed-in user to their own row. Never ship service credentials. Increment the offline cache version in sw.js when releasing new shell files.


For a fresh deployment, apply schema.sql, deploy backend/mosaic-push.ts as the mosaic-push Supabase Edge Function with JWT verification enabled and replace the project host and publishable key placeholder in backend/reminders.sql before running it once. Next run backend/habit-reminders.sql to install the per-habit checks. For an existing daily-reminder installation, apply only the latter migration and deploy the updated sender before the new frontend. The first request generates the signing key on the server. Every batch requires a fresh, single-use database ticket. Only the public application key can be read by authenticated users. The private key and service credentials must stay server-side.

Run `node --test tests/reminders.test.cjs` locally. Run tests/habit-reminders.sql in the Supabase SQL editor and expect all columns to be true.
