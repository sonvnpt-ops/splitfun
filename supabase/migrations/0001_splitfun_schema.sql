-- SplitFun PostgreSQL Schema & Row-Level Security Migration for Supabase
-- Run this script once in your Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Profiles (1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Thành viên',
  email text not null default '',
  provider text not null default 'email' check (provider in ('email', 'google', 'facebook')),
  avatar_url text,
  qr_data_url text,
  qr_updated_at timestamptz,
  locale text not null default 'vi' check (locale in ('vi', 'en')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  is_admin boolean not null default false,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Automatically provision a profile whenever a user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_provider text;
  norm_provider text;
  resolved_name text;
begin
  raw_provider := coalesce(new.raw_app_meta_data ->> 'provider', 'email');
  if raw_provider in ('google', 'facebook', 'email') then
    norm_provider := raw_provider;
  else
    norm_provider := 'email';
  end if;

  resolved_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, display_name, email, provider, avatar_url)
  values (
    new.id,
    resolved_name,
    coalesce(new.email, ''),
    norm_provider,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name),
        avatar_url = coalesce(nullif(public.profiles.avatar_url, ''), excluded.avatar_url);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Projects
create table if not exists public.projects (
  id text primary key,
  name text not null,
  status text not null default 'preparing' check (status in ('preparing', 'active', 'ended')),
  currency text not null default 'VND' check (currency in ('VND', 'USD')),
  expense_limit_minor bigint,
  start_date text,
  end_date text,
  owner_id uuid not null references public.profiles(id),
  treasurer_id uuid not null references public.profiles(id),
  invite_token text not null unique,
  invite_revoked_at timestamptz,
  categories jsonb not null default '[]'::jsonb,
  delete_requested_at timestamptz,
  status_before_delete text check (status_before_delete in ('preparing', 'active', 'ended')),
  fund_unreconciled boolean not null default false,
  initial_fund_minor bigint not null default 0 check (initial_fund_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Project Members
create table if not exists public.project_members (
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (project_id, user_id)
);

-- 4. Join Requests
create table if not exists public.join_requests (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'auto_rejected')),
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- 5. Expenses
create table if not exists public.expenses (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  spent_on text not null,
  title text not null,
  category text not null,
  amount_minor bigint not null check (amount_minor > 0),
  payer_id uuid not null references public.profiles(id),
  participant_ids jsonb not null default '[]'::jsonb,
  companion_counts jsonb not null default '{}'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  created_by uuid not null references public.profiles(id),
  locked_at timestamptz,
  client_request_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, created_by, client_request_id)
);

-- 6. Fund Transactions
create table if not exists public.fund_transactions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('advance', 'deposit', 'refund')),
  member_id uuid not null references public.profiles(id),
  amount_minor bigint not null check (amount_minor > 0),
  note text not null,
  attachment_data_url text,
  client_request_id text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (project_id, client_request_id)
);

-- 7. Settlement Payments
create table if not exists public.settlement_payments (
  project_id text not null references public.projects(id) on delete cascade,
  member_id uuid not null references public.profiles(id),
  confirmed_by uuid not null references public.profiles(id),
  confirmed_at timestamptz not null default now(),
  confirmed_net_minor bigint not null,
  primary key (project_id, member_id)
);

-- 8. Treasurer Handovers
create table if not exists public.treasurer_handovers (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id),
  to_user_id uuid not null references public.profiles(id),
  reconciled_balance_minor bigint not null,
  reconciled_at timestamptz,
  from_confirmed_at timestamptz,
  to_confirmed_at timestamptz,
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled', 'expired')),
  created_at timestamptz not null default now()
);

-- 9. Project Backups
create table if not exists public.project_backups (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  label text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 10. Report Links
create table if not exists public.report_links (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  token text not null unique,
  created_by uuid not null references public.profiles(id),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- 11. Notifications
create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id text references public.projects(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  target_screen text,
  created_at timestamptz not null default now()
);

-- 12. Activity Logs
create table if not exists public.activity_logs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  actor_name text not null,
  kind text not null,
  action text not null,
  object_label text not null,
  created_at timestamptz not null default now()
);

-- 13. Feedbacks
create table if not exists public.feedbacks (
  id text primary key,
  code text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_email text not null,
  type text not null check (type in ('suggestion', 'bug', 'other')),
  body text not null,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for common queries & R-3.5 RLS performance
create index if not exists idx_project_members_user on public.project_members(user_id);
create index if not exists idx_expenses_project_spent on public.expenses(project_id, spent_on desc);
create index if not exists idx_fund_tx_project on public.fund_transactions(project_id, created_at desc);
create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);
create index if not exists idx_activity_logs_project on public.activity_logs(project_id, created_at desc);

-- Enable Row-Level Security on all tables
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.join_requests enable row level security;
alter table public.expenses enable row level security;
alter table public.fund_transactions enable row level security;
alter table public.settlement_payments enable row level security;
alter table public.treasurer_handovers enable row level security;
alter table public.project_backups enable row level security;
alter table public.report_links enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.feedbacks enable row level security;

-- Helper membership check function (SECURITY DEFINER to avoid recursive RLS)
create or replace function public.is_project_member(p_project_id text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = p_project_id
      and pm.user_id = p_user_id
  );
$$;

-- RLS Policies (default-deny; backend service role also enforces full RBAC)
drop policy if exists "profiles_select_self_or_coproject" on public.profiles;
create policy "profiles_select_self_or_coproject" on public.profiles
  for select using (
    id = auth.uid()
    or exists (
      select 1 from public.project_members m1
      join public.project_members m2 on m1.project_id = m2.project_id
      where m1.user_id = auth.uid() and m2.user_id = public.profiles.id
    )
  );

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "projects_select_members" on public.projects;
create policy "projects_select_members" on public.projects
  for select using (public.is_project_member(id, auth.uid()));

drop policy if exists "project_members_select" on public.project_members;
create policy "project_members_select" on public.project_members
  for select using (public.is_project_member(project_id, auth.uid()));

drop policy if exists "notifications_select_self" on public.notifications;
create policy "notifications_select_self" on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists "feedbacks_select_self" on public.feedbacks;
create policy "feedbacks_select_self" on public.feedbacks
  for select using (user_id = auth.uid());

-- Backfill profiles for any auth.users created before running this migration
insert into public.profiles (id, display_name, email, provider, avatar_url)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(u.email, 'user'), '@', 1)
  ),
  coalesce(u.email, ''),
  case
    when (u.raw_app_meta_data ->> 'provider') in ('google', 'facebook', 'email')
      then (u.raw_app_meta_data ->> 'provider')
    else 'email'
  end,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'picture'), '')
  )
from auth.users u
on conflict (id) do update
  set avatar_url = coalesce(nullif(public.profiles.avatar_url, ''), excluded.avatar_url);

-- Idempotent incremental column additions for existing deployments
alter table public.expenses
  add column if not exists companion_counts jsonb not null default '{}'::jsonb;

alter table public.projects
  add column if not exists initial_fund_minor bigint not null default 0;

-- Explicit schema & table grants for Supabase service_role and authenticated roles
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all privileges on all tables in schema public to postgres, service_role;
grant all privileges on all sequences in schema public to postgres, service_role;
grant all privileges on all routines in schema public to postgres, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Reload PostgREST schema cache immediately
notify pgrst, 'reload schema';
