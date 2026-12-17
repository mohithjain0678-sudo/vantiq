create table if not exists public.ask_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);

alter table public.ask_usage enable row level security;

drop policy if exists "Users can read their own ask usage" on public.ask_usage;

create policy "Users can read their own ask usage"
  on public.ask_usage for select
  using (auth.uid() = user_id);

create or replace function public.ask_usage_bump()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  c int;
begin
  insert into public.ask_usage (user_id, day, count)
  values (auth.uid(), (now() at time zone 'Asia/Kolkata')::date, 1)
  on conflict (user_id, day) do update set count = public.ask_usage.count + 1
  returning count into c;
  return c;
end;
$$;

revoke all on function public.ask_usage_bump() from public;
revoke all on function public.ask_usage_bump() from anon;
grant execute on function public.ask_usage_bump() to authenticated;
