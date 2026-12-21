create extension if not exists pg_cron;
create extension if not exists pg_net;
create schema if not exists mosaic_private;
create table public.push_signing (
 singleton boolean primary key default true check(singleton),
 application_key text not null, signing_key jsonb not null
);
alter table public.push_signing enable row level security;
revoke all on public.push_signing from anon,authenticated,public;
grant select,insert on public.push_signing to service_role;
grant select(application_key) on public.push_signing to authenticated;
create policy read_public_key on public.push_signing for select to authenticated using (true);

create table public.push_runs (
 ticket uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now()
);
alter table public.push_runs enable row level security;
revoke all on public.push_runs from anon,authenticated,public;
grant select,delete on public.push_runs to service_role;

create table public.reminders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 endpoint text unique not null check (length(endpoint) between 20 and 1800),
 keys jsonb not null check (jsonb_typeof(keys)='object' and octet_length(keys::text)<500 and keys ?& array['auth','p256dh']),
 times text[] not null check (cardinality(times) between 1 and 3),
 zone text not null check (length(zone) between 1 and 80),
 test boolean not null default true,
 next_at timestamptz not null,
 last_test timestamptz,
 leased_until timestamptz,
 status integer,
 attempt integer not null default 0
);
create index reminders_owner on public.reminders(user_id);
create index reminders_due on public.reminders(next_at);
alter table public.reminders enable row level security;
revoke all on public.reminders from anon,authenticated,public;
grant select,delete on public.reminders to authenticated;
grant insert(user_id,endpoint,keys,times,zone),update(times,zone,test) on public.reminders to authenticated;
grant select,update,delete on public.reminders to service_role;
create policy own_reminders on public.reminders for all to authenticated
 using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create function mosaic_private.schedule_device() returns trigger
language plpgsql set search_path='' as $$
declare t text; stamp timestamptz; candidate timestamptz;
begin
 if not exists(select 1 from pg_timezone_names where name=new.zone) then raise exception 'Unknown time zone'; end if;
 if tg_op='INSERT' and (select count(*) from public.reminders where user_id=new.user_id)>=10 then raise exception 'Device limit'; end if;
 if new.test and (tg_op='INSERT' or not old.test) then
  if new.last_test>now()-interval '1 minute' then raise exception 'Wait one minute'; end if;
  new.last_test=now();
 end if;
 foreach t in array new.times loop
  if t is null or t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Invalid reminder time'; end if;
  candidate=(((now() at time zone new.zone)::date + t::time) at time zone new.zone);
  if candidate<=now() then candidate=(((now() at time zone new.zone)::date+1 + t::time) at time zone new.zone); end if;
  stamp=least(stamp,candidate);
 end loop;
 new.next_at=stamp;
 new.attempt=0;
 new.leased_until=null;
 if current_user <> 'service_role' then new.status=null; end if;
 return new;
end $$;
create trigger set_reminder before insert or update of times,zone,test on public.reminders
for each row execute function mosaic_private.schedule_device();

create function public.take_reminders() returns setof public.reminders
language sql security invoker set search_path='' as $$
 update public.reminders set leased_until=now()+interval '90 seconds',attempt=attempt+1
 where id in (select id from public.reminders where (test or next_at<=now())
 and (leased_until is null or leased_until<=now()) order by next_at limit 40 for update skip locked)
 returning *
$$;
revoke all on function public.take_reminders() from public,anon,authenticated;
grant execute on function public.take_reminders() to service_role;

create or replace function mosaic_private.dispatch() returns bigint
language plpgsql set search_path='' as $$
declare ticket_id uuid; result bigint;
begin
 delete from public.push_runs where created_at<now()-interval '5 minutes';
 if exists(select 1 from public.push_signing) and not exists(
 select 1 from public.reminders where (test or next_at<=now()) and (leased_until is null or leased_until<=now())
 ) then return null; end if;
 insert into public.push_runs default values returning ticket into ticket_id;
 select net.http_post(url:='https://xhmrlfypjvkzeslmtlzv.supabase.co/functions/v1/mosaic-push',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer YOUR_PROJECT_PUBLISHABLE_KEY','apikey','YOUR_PROJECT_PUBLISHABLE_KEY'), body:=jsonb_build_object('ticket',ticket_id),timeout_milliseconds:=45000) into result;
 return result;
end $$;
revoke all on function mosaic_private.dispatch() from public,anon,authenticated;
 select mosaic_private.dispatch() as request_id;
select cron.schedule('mosaic-reminders','* * * * *','select mosaic_private.dispatch()') as job_id;
select active,schedule,(select count(*) from public.reminders) as subscriptions from cron.job where jobname='mosaic-reminders';
