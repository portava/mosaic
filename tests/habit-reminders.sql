-- Read-only scheduling regression cases, run after habit-reminders.sql
with fixture as (
 select '{"goals":[{"tasks":[
 {"start":"2026-01-01","type":"Habit","target":5,"logs":{"2026-12-21":5},"schedule":{"2026-01-01":"12"},"reminder":"08:00"},
 {"start":"2026-01-01","type":"Habit","target":5,"logs":{"2026-12-21":4},"schedule":{"2026-01-01":"12","2026-12-22":"1"},"reminder":"08:00"},
 {"start":"2026-12-22","type":"Habit","target":1,"schedule":{"2026-01-01":"12"},"reminder":"08:00"},
 {"start":"2026-01-01","type":"Result","target":1,"schedule":{"2026-01-01":"12"},"reminder":"08:00"},
 {"start":"2026-01-01","type":"Habit","target":1,"schedule":{"2026-01-01":"12"},"reminder":"18:00"}
 ]},{"tasks":[{"start":"2026-01-01","type":"Habit","target":2,"logs":{"2026-12-21":3},"schedule":{"2026-01-01":"1"},"reminder":"08:00"}]}]}'::jsonb as plan
)
select
 mosaic_private.open_count(plan,date '2026-12-21','08:00')=1 as partial_only,
 mosaic_private.open_count(plan,date '2026-12-22','08:00')=2 as daily_reset,
 mosaic_private.open_count(plan,date '2026-12-23','08:00')=0 as day_off,
 mosaic_private.open_count(plan,date '2026-12-21','18:00')=1 as different_time,
 mosaic_private.habit_slots(plan)=array['08:00','18:00'] as grouping,
 mosaic_private.next_habit('{}','UTC',now())='infinity'::timestamptz as disabled,
 mosaic_private.next_habit(array['00:01'],'America/New_York','2026-12-21 23:59-05')='2026-12-22 00:01-05'::timestamptz as midnight_rollover
from fixture;
