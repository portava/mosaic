# Mosaic
[Open the planner](https://portava.github.io/mosaic/)

Mosaic opens on your **9 × 9 Harada goal grid**. Choose **Start my own** to replace the sample with your goal. The welcome guide also offers **Build my cube**. Enter a goal and choose **Suggest with AI** to review eight focus areas, eight habit ideas per area and optional schedules. Nothing is added until you choose **Create cube**. You can start another cube from **New goal**, reopen the guide under **How it works**, or choose **Set up manually**.

With all eight areas filled, the grid keeps all 64 habits. One per area starts checked. **Track all** or **Clear all** changes the whole selection, and each area has its own controls. An unchecked habit stays in its cell as a ◇ idea. Open the cell to edit it or start tracking. Stopping tracking removes its reminder and leaves previous logs in the plan.

On an existing goal, choose **Fill empty blocks** to preview ideas for open cells and any missing focus areas. Edit or uncheck proposals before selecting **Add ideas**. Additions start untracked. Existing actions, reminders, check-ins and notes stay intact. Open a ◇ cell and select **Start tracking** when ready.

Choose the center tile in an outer block or open a focus area and select **↻ Regenerate area**. Review the new focus area and eight habits, edit the suggestions or choose **Try another**. Only **Replace area** changes the selected block. Existing habits keep their schedules, reminder times and tracking status. The new habits start at 0 / 1 with custom labels cleared. Past logs move to **Previous check-ins** and no longer contribute to the score. Empty cells, results and milestones become untracked habits. Additional actions outside the grid and other blocks stay intact.

Choose a habit or idea and tap **↻ Regenerate** to preview one alternative. Choose **Try another**, edit the suggestion, or cancel. **Use this habit** changes only that cell. A new activity keeps the schedule, reminder time and tracking state. It starts at 0 / 1 and removes any custom reminder label. Earlier logs remain under **Previous check-ins** and leave the active progress calculations. For a wording change, check **Keep my target, logs and reminder label**. In setup and empty-cell previews, the ↻ button changes only that draft idea.

Suggestions run locally. When a browser language model is already available, Mosaic asks it to propose the areas and habits. Otherwise a local text classifier matches your goal to curated examples, with a general starter plan for unfamiliar topics. The review screen identifies the source. Signed-in plans sync as usual after saving.

The goal sits at the center. The eight surrounding focus areas each lead to a matching block with room for eight actions. Tap a block on a phone to enlarge it. Choose **+** to add a habit, milestone or result. Choose an action to check in, change a reminder or edit its details. Actions beyond eight in any area appear under **Additional actions**.

Switch to **3 × 3 map** for an overview. **Today** shows scheduled habits for this goal. **Progress** groups weekly check-ins by focus area and links back to each block.

Use **Sign in → Create account** with a username (3–32 letters, digits or underscores) and a password of at least 10 characters. Usernames are case-insensitive. Save the password in a password manager. No email recovery is available. Change it while signed in under **My account**.

Guest plans stay in this browser. Choose **Copy my plan** on first sign-in, or use **Settings → Copy device plan to account**. Copying or importing replaces the account plan. The earlier ChatGPT-hosted app uses separate storage. Export its JSON backup and import once under **Settings** to transfer it. Its reminders remain separate.

Signed-in changes are cached on this device and synced to Supabase. Other devices refresh when focused or about every 20 seconds while open. If two devices change the same plan while offline, Settings lets you export a backup and choose which version to keep. Sign out on shared devices.

## Habit reminders
Sign in and open **Settings → Habit reminders → Enable reminders** on each device. Select **Set time** next to a habit, or open a habit in Today and check **Remind me if unfinished**. Clear the checkbox to remove that time. Changing a time syncs across your account. **Turn off** stops delivery on this device without deleting habit times. **Send test** sends a manual test, independent of habit completion.

The scheduler uses each device’s saved time zone. After traveling, open Settings to adopt the new zone. On iPhone or iPad, add the site to the Home Screen using Safari and open the installed app. Each scheduled alert uses the latest synced quantity, start date and weekday rules. Reaching or exceeding the target suppresses the alert. Finish syncing offline changes before the reminder time. An alert already handed to a push provider cannot be recalled.

On devices that support notification buttons, expand the reminder and choose **Done** to record the daily target or **Snooze 10 min** for a later alert. These actions require a connection. Snoozed reminders check completion again before delivery and expire at local midnight. Habit names stay private by default. Set an optional lock screen label to identify a habit. Anyone with access to the notification buttons can act on that reminder.

If buttons are unavailable, tap the notification to open the list of unfinished habits for that time. The database checks every minute, with up to 40 devices per batch. Busy periods may delay delivery. Old slots beyond 30 minutes or the local calendar day are skipped.

## Hosting
GitHub Pages serves main at the repository root. Supabase Auth manages password login using internal, non-deliverable username aliases. The pinned browser SDK is @supabase/supabase-js 2.121.0. Only the public project URL and publishable key belong in the browser. The database schema in schema.sql limits each signed-in user to their own row. Never ship service credentials. Increment the offline cache version in sw.js when releasing new shell files.


For a fresh deployment, apply schema.sql, deploy backend/mosaic-push.ts as the mosaic-push Supabase Edge Function with JWT verification enabled and replace the project host and publishable key placeholder in backend/reminders.sql before running it once. Next run backend/habit-reminders.sql to install the per-habit checks. Then replace the project host and publishable key placeholders in backend/notification-actions.sql and run that migration. Existing installations need only the missing migrations in that order, followed by the updated sender and frontend. The first request generates the signing key on the server. Every batch requires a fresh, single-use database ticket. Only the public application key can be read by authenticated users. The private key and service credentials must stay server-side.

Run `node --test tests/*.cjs` locally. Run tests/habit-reminders.sql in the Supabase SQL editor and expect all columns to be true.

For the notification tests, set a disposable QA account alias in tests/notification-actions.sql and run the full transaction in the SQL editor. It rolls back the fixture. The test expects at least 11 minutes remaining in the UTC day.
