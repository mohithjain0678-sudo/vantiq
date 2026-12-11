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
