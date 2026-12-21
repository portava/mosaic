# Mosaic
[Open the planner](https://portava.github.io/mosaic/)

Use **Sign in → Create account** with a username (3–32 letters, digits or underscores) and a password of at least 10 characters. Usernames are case-insensitive. Save the password in a password manager. No email recovery is available. Change it while signed in under **My account**.

Guest plans stay in this browser. Choose **Copy my plan** on first sign-in, or use **Settings → Copy device plan to account**. Copying or importing replaces the account plan. The earlier ChatGPT-hosted app uses separate storage. Export its JSON backup and import once under **Settings** to transfer it. Its reminders remain separate.

Signed-in changes are cached on this device and synced to Supabase. Other devices refresh when focused or about every 20 seconds while open. If two devices change the same plan while offline, Settings lets you export a backup and choose which version to keep. Sign out on shared devices.

## Hosting
GitHub Pages serves main at the repository root. Supabase Auth manages password login using internal, non-deliverable username aliases. The pinned browser SDK is @supabase/supabase-js 2.121.0. Only the public project URL and publishable key belong in the browser. The database schema in schema.sql limits each signed-in user to their own row. Never ship service credentials. Increment the offline cache version in sw.js when releasing new shell files.
