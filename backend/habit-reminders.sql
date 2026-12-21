begin;
-- The plan is authoritative. Device rows retain only their timezone and next wakeup.
alter table public.reminders alter column times drop not null, alter column test set default false;
grant usage on schema mosaic_private to authenticated, service_role;
grant select (user_id,data) on public.plans to service_role;

create function mosaic_private.habit_slots(plan jsonb) returns text[]
language sql immutable set search_path='' as $$
 select array(select distinct t->>'reminder'
  from jsonb_path_query(plan,'$.goals[*].tasks[*]') t
  where t->>'type'='Habit' and t->>'reminder' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  order by 1)
$$;

create function mosaic_private.next_habit(slots text[], zone_name text, reference_time timestamptz)
returns timestamptz language sql stable set search_path='' as $$
 select coalesce(min(candidate),'infinity'::timestamptz)
 from (
  select (((reference_time at time zone zone_name)::date + d + slot::time) at time zone zone_name) as candidate
  from unnest(slots) slot cross join generate_series(0,1) d
 ) candidates where candidate>reference_time
$$;

create or replace function mosaic_private.schedule_device() returns trigger
language plpgsql set search_path='' as $$
declare slots text[];
begin
 if tg_op='INSERT' or new.zone is distinct from old.zone then
  if not exists(select 1 from pg_timezone_names where name=new.zone) then raise exception 'Unknown time zone'; end if;
 end if;
 if tg_op='INSERT' and (select count(*) from public.reminders where user_id=new.user_id)>=10 then raise exception 'Device limit'; end if;
 if new.test and (tg_op='INSERT' or not old.test) then
  if new.last_test>now()-interval '1 minute' then raise exception 'Wait one minute'; end if;
  new.last_test=now();
 end if;
 select mosaic_private.habit_slots(p.data) into slots from public.plans p where p.user_id=new.user_id;
 new.times=null;
 new.next_at=mosaic_private.next_habit(slots,new.zone,now());
 new.attempt=0;
 new.leased_until=null;
 if current_user <> 'service_role' then new.status=null; end if;
 return new;
end $$;

create function mosaic_private.retime_plan() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or mosaic_private.habit_slots(old.data) is distinct from mosaic_private.habit_slots(new.data) then
  update public.reminders set zone=zone where user_id=new.user_id;
 end if;
 return new;
end $$;
create trigger retime_plan after insert or update of data on public.plans
for each row execute function mosaic_private.retime_plan();

-- Use the latest schedule in effect on the device's calendar day, as the planner does.
create function mosaic_private.open_count(plan jsonb, local_day date, slot text) returns integer
language sql stable set search_path='' as $$
 with day_info as (
  select to_char(local_day,'YYYY-MM-DD') as k,extract(dow from local_day)::int::text as dow
 )
 select count(*)::int from day_info, jsonb_path_query(plan,'$.goals[*].tasks[*]') t
 where t->>'type'='Habit' and t->>'reminder'=slot and t->>'start'<=k
 and strpos((select value from jsonb_each_text(case when jsonb_typeof(t->'schedule')='object' then t->'schedule' else '{}'::jsonb end)
             where key<=k order by key desc limit 1),dow)>0
 and coalesce((t->'logs')->k,'0'::jsonb)<t->'target'
 and jsonb_typeof(t->'target')='number'
$$;

create function public.pending_habits(device uuid, lease timestamptz) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('day',to_char(local_day,'YYYY-MM-DD'),'slot',slot,
  'count',mosaic_private.open_count(p.data,local_day,slot),
  'ttl',greatest(0,least(120,floor(extract(epoch from (((local_day+1)::timestamp at time zone r.zone)-now())))::integer)))
 from public.reminders r join public.plans p on p.user_id=r.user_id
 cross join lateral (select (r.next_at at time zone r.zone)::date as local_day,
                            to_char(r.next_at at time zone r.zone,'HH24:MI') as slot) d
 where r.id=device and r.leased_until=lease and lease>now() and not r.test
 and r.next_at between now()-interval '30 minutes' and now()
 and local_day=(now() at time zone r.zone)::date
$$;
revoke all on function public.pending_habits(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.pending_habits(uuid,timestamptz) to service_role;
commit;
