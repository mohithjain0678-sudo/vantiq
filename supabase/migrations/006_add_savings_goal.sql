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
