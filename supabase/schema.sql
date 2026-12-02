-- Execute no SQL Editor do projeto Supabase.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  kcal_goal integer not null default 1700 check (kcal_goal between 1 and 10000),
  protein_goal integer not null default 180 check (protein_goal between 1 and 1000),
  available_foods text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  entries jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique(user_id, log_date)
);
alter table public.profiles enable row level security;
alter table public.daily_logs enable row level security;
drop policy if exists "profile select own" on public.profiles;
create policy "profile select own" on public.profiles for select using (auth.uid() = id);
drop policy if exists "profile insert own" on public.profiles;
create policy "profile insert own" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profile update own" on public.profiles;
create policy "profile update own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists "logs select own" on public.daily_logs;
create policy "logs select own" on public.daily_logs for select using (auth.uid() = user_id);
drop policy if exists "logs insert own" on public.daily_logs;
create policy "logs insert own" on public.daily_logs for insert with check (auth.uid() = user_id);
drop policy if exists "logs update own" on public.daily_logs;
create policy "logs update own" on public.daily_logs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "logs delete own" on public.daily_logs;
create policy "logs delete own" on public.daily_logs for delete using (auth.uid() = user_id);
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id) on conflict (id) do nothing; return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
