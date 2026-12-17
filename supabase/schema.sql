-- Run this in Supabase: Project > SQL Editor > New query > paste and Run

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  amount numeric not null,
  type text not null check (type in ('income', 'expense')),
  category text not null,
  note text,
  occurred_at date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.transactions enable row level security;

create policy "Users can view their own transactions"
  on public.transactions for select
  using (auth.uid() = user_id);

create policy "Users can insert their own transactions"
  on public.transactions for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own transactions"
  on public.transactions for update
  using (auth.uid() = user_id);

create policy "Users can delete their own transactions"
  on public.transactions for delete
  using (auth.uid() = user_id);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  category text not null,
  monthly_limit numeric not null,
  created_at timestamptz not null default now(),
  unique (user_id, category)
);

alter table public.budgets enable row level security;

create policy "Users can manage their own budgets"
  on public.budgets for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  display_symbol text not null,   -- e.g. "RELIANCE" — shown in the UI
  yahoo_symbol text not null,     -- e.g. "RELIANCE.NS" — used to fetch live quotes
  company_name text not null,
  quantity numeric not null check (quantity > 0),
  buy_price numeric not null check (buy_price > 0), -- price per share at purchase
  created_at timestamptz not null default now()
);

alter table public.holdings enable row level security;

create policy "Users can manage their own holdings"
  on public.holdings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  display_symbol text not null,
  yahoo_symbol text not null,
  company_name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, yahoo_symbol)
);

alter table public.watchlist enable row level security;

drop policy if exists "Users can manage their own watchlist" on public.watchlist;

create policy "Users can manage their own watchlist"
  on public.watchlist for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'advanced')),
  trial_ends_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;

create policy "Users can read their own profile"
  on public.profiles for select
  using (auth.uid() = user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, trial_ends_at)
  values (new.id, now() + interval '10 days')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (user_id, trial_ends_at)
select id, now() + interval '10 days' from auth.users
on conflict (user_id) do nothing;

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

create table if not exists public.savings_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  monthly_target numeric not null check (monthly_target > 0),
  updated_at timestamptz not null default now()
);

alter table public.savings_goals enable row level security;

drop policy if exists "Users can manage their own savings goal" on public.savings_goals;

create policy "Users can manage their own savings goal"
  on public.savings_goals for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
