create table public.plans (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 revision bigint not null check(revision > 0),
 data jsonb not null check(jsonb_typeof(data->'goals')='array' and octet_length(data::text)<=1500000)
);
alter table public.plans enable row level security;
create policy own_progress on public.plans for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
grant select,insert on public.plans to authenticated;
grant update (data,revision) on public.plans to authenticated;
