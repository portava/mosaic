-- Supply the email alias of your QA user before running. The transaction rolls back.
begin;
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='YOUR_QA_USER@users.mosaic.invalid'),true);
set local role authenticated;
insert into public.reminders(endpoint,keys,zone) values ('https://example.invalid/qa-action','{"p256dh":"fixture","auth":"fixture"}','UTC');
insert into public.plans(data,revision) values ('{"goals":[{"tasks":[{"name":"water","start":"2024-01-01","type":"Habit","target":8,"reminder":"19:12","schedule":{"2024-01-01":"0123456"},"logs":{}},{"name":"walk","start":"2024-01-01","type":"Habit","target":20,"reminder":"19:12","schedule":{"2024-01-01":"0123456"},"logs":{}}]}]}',1) on conflict(user_id) do update set data=excluded.data,revision=1;
update public.plans set data=replace(data::text,'19:12',to_char(now() at time zone 'UTC','HH24:MI'))::jsonb where user_id=auth.uid();
reset role;
update public.reminders set next_at=now(),leased_until=now()+interval '90 seconds' where endpoint='https://example.invalid/qa-action';
set local role service_role;
do $test$
declare packet jsonb; device_row public.reminders; item uuid; second_id uuid; ep text:='https://example.invalid/qa-action'; rerun jsonb;
begin
 select * into device_row from public.reminders where endpoint=ep;
 packet=public.issue_choices(device_row.id,device_row.leased_until,null);
 if jsonb_array_length(packet->'items') is distinct from 2 then raise exception 'pair missing'; end if;
 item=(packet#>>'{items,0,key}')::uuid;
 second_id=(packet#>>'{items,1,key}')::uuid;
 if public.apply_choice(item,'done','wrong')<>'expired' then raise exception 'device'; end if;
 if public.apply_choice(item,'done',ep)<>'done' then raise exception 'done'; end if;
 if public.apply_choice(item,'snooze',ep)<>'done' then raise exception 'repeat'; end if;
 if (select data#>>array['goals','0','tasks','0','logs',to_char(now() at time zone 'UTC','YYYY-MM-DD')] from public.plans where user_id=device_row.user_id) is distinct from '8' then raise exception 'wrong target'; end if;
 if public.apply_choice(second_id,'snooze',ep)<>'snooze' then raise exception 'snooze'; end if;
 if not exists(select 1 from public.push_choices where nonce=second_id and wake_at=now()+interval '10 minutes') then raise exception 'time'; end if;
 update public.push_choices set wake_at=now() where nonce=second_id;
 select v into rerun from public.take_snoozes() v where v->>'id'=device_row.id::text;
 packet=public.issue_choices(device_row.id,(rerun->>'leased_until')::timestamptz,second_id);
 if jsonb_array_length(packet->'items') is distinct from 1 or packet#>>'{items,0,n}'<>'2' then raise exception 'snooze did not isolate'; end if;
 if public.apply_choice((packet#>>'{items,0,key}')::uuid,'done',ep)<>'done' then raise exception 'snoozed completion'; end if;
 if jsonb_array_length(public.issue_choices(device_row.id,(rerun->>'leased_until')::timestamptz,second_id)->'items') is distinct from 0 then raise exception 'completion not suppressed'; end if;
end $test$;
select 'actions passed' as result;
rollback;
