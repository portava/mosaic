# Mosaic
[Open the planner](https://portava.github.io/mosaic/)

Use **Sign in → Create account** with a username (3–32 letters, digits or underscores) and a password of at least 10 characters. Usernames are case-insensitive. Save the password in a password manager. No email recovery is available. Change it while signed in under **My account**.

Guest plans stay in this browser. Choose **Copy my plan** on first sign-in, or use **Settings → Copy device plan to account**. Copying or importing replaces the account plan. The earlier ChatGPT-hosted app uses separate storage. Export its JSON backup and import once under **Settings** to transfer it. Its reminders remain separate.

Signed-in changes are cached on this device and synced to Supabase. Other devices refresh when focused or about every 20 seconds while open. If two devices change the same plan while offline, Settings lets you export a backup and choose which version to keep. Sign out on shared devices.

## Daily reminders
Sign in and open **Settings → Daily reminders**. Set one to three local times, select **Enable reminders** and allow notifications. A test enters the next minute’s delivery batch. The app can confirm the push service accepted the message. Your browser, network and device settings determine when it appears.

On iOS or iPadOS 16.4 or newer, first add the site to the Home Screen with Safari and launch the installed app. On Android, use a supported browser such as Chrome. Each device has its own schedule. Select **Save times** to adopt the current time zone after traveling. **Turn off** and signing out disconnect this device.

The database checks for due subscriptions every minute. The Edge Function processes up to 40 per batch and retries temporary failures. Busy periods can delay delivery. Reminders more than 30 minutes late are skipped. No goal details are sent. The existing ChatGPT-hosted reminders are separate.

## Hosting
GitHub Pages serves main at the repository root. Supabase Auth manages password login using internal, non-deliverable username aliases. The pinned browser SDK is @supabase/supabase-js 2.121.0. Only the public project URL and publishable key belong in the browser. The database schema in schema.sql limits each signed-in user to their own row. Never ship service credentials. Increment the offline cache version in sw.js when releasing new shell files.


For a fresh deployment, apply schema.sql, deploy backend/mosaic-push.ts as the mosaic-push Supabase Edge Function with JWT verification enabled and replace the project host and publishable key placeholder in backend/reminders.sql before running it once. The first request generates the signing key on the server. Every batch requires a fresh, single-use database ticket. Only the public application key can be read by authenticated users. The private key and service credentials must stay server-side.

Run the offline tests with `node --test tests/reminders.test.cjs`.
