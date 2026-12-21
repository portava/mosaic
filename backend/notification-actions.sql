begin;
create table public.push_choices(
 nonce uuid primary key default gen_random_uuid(),
 device uuid not null references public.reminders(id) on delete cascade,
 created_at timestamptz not null default now(),
 local_day date not null,
 slot text not null,
 goal_no integer not null,
 task_no integer not null,
 signature text not null,
 choice text,
 wake_at timestamptz,
 lease timestamptz,
 attempts integer not null default 0
);
alter table public.push_choices enable row level security;
revoke all on public.push_choices from public,anon,authenticated;
grant select,insert,update,delete on public.push_choices to service_role;
grant select(revision),update(data,revision) on public.plans to service_role;
create index push_choices_device on public.push_choices(device);
create index push_choices_age on public.push_choices(created_at);
create index push_choices_due on public.push_choices(wake_at) where wake_at is not null;

-- Bind the button to a specific habit definition. Changes to log quantities are safe.
create function mosaic_private.alert_habits(plan jsonb, d date, reminder_time text)
returns table(gi int,ti int,signature text,habit jsonb,position_no int)
language sql stable set search_path='' as $$
 with tasks as (
  select (g.n-1)::int gi,(t.n-1)::int ti,t.task,
    row_number() over(order by g.n,t.n)::int as num
  from jsonb_array_elements(plan->'goals') with ordinality g(goal,n)
  cross join lateral jsonb_array_elements(g.goal->'tasks') with ordinality t(task,n)
  where t.task->>'type'='Habit' and t.task->>'reminder'=reminder_time
 )
 select gi,ti,encode(sha256(convert_to((task-'logs')::text,'UTF8')),'hex'),task,num
 from tasks where mosaic_private.open_count(jsonb_build_object('goals',jsonb_build_array(
    jsonb_build_object('tasks',jsonb_build_array(task)))),d,reminder_time)=1
$$;

create function public.issue_choices(p_device uuid,p_lease timestamptz,p_repeat uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r public.reminders; a public.push_choices; d date; slot_time text;
 plan jsonb; handoff uuid; h record; items jsonb:='[]'::jsonb;
begin
 select * into r from public.reminders where id=p_device;
 if not found or p_lease is null or p_lease<=now() then return null; end if;
 if p_repeat is null then
  if r.test or r.leased_until is distinct from p_lease or r.next_at not between now()-interval '30 minutes' and now() then return null; end if;
  d=(r.next_at at time zone r.zone)::date;
  slot_time=to_char(r.next_at at time zone r.zone,'HH24:MI');
 else
  select * into a from public.push_choices where nonce=p_repeat and device=r.id and choice='snooze' and lease=p_lease and wake_at between now()-interval '30 minutes' and now();
  if not found then return null; end if;
  d=a.local_day;
  slot_time=a.slot;
 end if;
 if d<>(now() at time zone r.zone)::date then return null; end if;
 select data into plan from public.plans where user_id=r.user_id;
 for h in select * from mosaic_private.alert_habits(plan,d,slot_time)
   where p_repeat is null or (gi=a.goal_no and ti=a.task_no and signature=a.signature)
   order by gi,ti
 loop
  insert into public.push_choices(device,local_day,slot,goal_no,task_no,signature)
  values(r.id,d,slot_time,h.gi,h.ti,h.signature) returning nonce into handoff;
  items=items||jsonb_build_object('key',handoff,'n',h.position_no,'label',left(h.habit->>'reminderLabel',24));
 end loop;
 return jsonb_build_object('day',to_char(d,'YYYY-MM-DD'),'slot',slot_time,'items',items,
  'ttl',greatest(0,least(120,floor(extract(epoch from (((d+1)::timestamp at time zone r.zone)-now())))::integer)));
end $$;

-- All decisions are made under row locks and use the latest synced log.
create function public.apply_choice(p_nonce uuid,p_action text,p_endpoint text)
returns text language plpgsql security invoker set search_path='' as $$
declare
 a public.push_choices; r public.reminders; plan jsonb; h jsonb; due_at timestamptz;
begin
 if p_action not in ('done','snooze') or p_action is null then return 'expired'; end if;
 select * into a from public.push_choices where nonce=p_nonce for update;
 if not found then return 'expired'; end if;
 select * into r from public.reminders where id=a.device and endpoint=p_endpoint;
 if not found or a.local_day<>(now() at time zone r.zone)::date then return 'expired'; end if;
 if a.choice is not null then return a.choice; end if;
 select data into plan from public.plans where user_id=r.user_id for update;
 select habit into h from mosaic_private.alert_habits(plan,a.local_day,a.slot)
 where gi=a.goal_no and ti=a.task_no and signature=a.signature;
 if not found then return 'inactive'; end if;
 if p_action='done' then
  update public.plans set data=jsonb_set(plan,array['goals',a.goal_no::text,'tasks',a.task_no::text,'logs'],
   coalesce(h->'logs','{}'::jsonb)||jsonb_build_object(to_char(a.local_day,'YYYY-MM-DD'),h->'target')),
   revision=revision+1 where user_id=r.user_id;
 else
  due_at=now()+interval '10 minutes';
  if ((date_trunc('minute',due_at)+interval '1 minute') at time zone r.zone)::date<>a.local_day then return 'too_late'; end if;
 end if;
 update public.push_choices set choice=p_action,wake_at=due_at where nonce=p_nonce;
 return p_action;
end $$;

create function public.take_snoozes() returns setof jsonb
language sql security invoker set search_path='' as $$
 with claimed as (
  update public.push_choices set lease=now()+interval '90 seconds',attempts=attempts+1
  where nonce in (select nonce from public.push_choices where wake_at<=now()
   and (lease is null or lease<=now()) order by wake_at limit 40 for update skip locked)
  returning *
 )
 select to_jsonb(r)||jsonb_build_object('snooze',c.nonce,'test',false,'leased_until',c.lease,'attempt',c.attempts,'next_at',c.wake_at)
 from claimed c join public.reminders r on r.id=c.device
$$;

revoke all on function public.issue_choices(uuid,timestamptz,uuid), public.apply_choice(uuid,text,text),public.take_snoozes() from public,anon,authenticated;
grant execute on function public.issue_choices(uuid,timestamptz,uuid), public.apply_choice(uuid,text,text),public.take_snoozes() to service_role;
create or replace function mosaic_private.dispatch() returns bigint
language plpgsql set search_path='' as $$
declare ticket_id uuid; result bigint;
begin
 delete from public.push_choices where created_at < now()-interval '26 hours';
 delete from public.push_runs where created_at<now()-interval '5 minutes';
 if exists(select 1 from public.push_signing) and not exists(
 select 1 from public.reminders where (test or next_at<=now()) and (leased_until is null or leased_until<=now())
 ) and not exists (
  select 1 from public.push_choices where wake_at<=now() and (lease is null or lease<=now())
 ) then return null; end if;
 insert into public.push_runs default values returning ticket into ticket_id;
 select net.http_post(url:='https://xhmrlfypjvkzeslmtlzv.supabase.co/functions/v1/mosaic-push',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer YOUR_PROJECT_PUBLISHABLE_KEY','apikey','YOUR_PROJECT_PUBLISHABLE_KEY'), body:=jsonb_build_object('ticket',ticket_id),timeout_milliseconds:=45000) into result;
 return result;
end $$;
revoke all on function mosaic_private.dispatch() from public,anon,authenticated;

commit;
