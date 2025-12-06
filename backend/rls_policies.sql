-- Safe setup for RLS: add missing team_id, helper tables, then create policies
-- 1) ensure leads has team_id column (policy references team_id)
alter table public.leads
  add column if not exists team_id uuid;

-- 2) helper tables needed by the SELECT policy
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  name text
);

create table if not exists public.user_teams (
  user_id uuid not null,
  team_id uuid not null,
  primary key (user_id, team_id)
);

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  role text not null default 'counselor',
  email text
);

-- 3) enable RLS on leads (idempotent)
alter table public.leads enable row level security;

-- 4) remove existing policies (if any) to allow clean recreate
drop policy if exists leads_select_policy on public.leads;
drop policy if exists leads_insert_policy on public.leads;

-- 5) create SELECT policy
create policy leads_select_policy
on public.leads
for select
using (
  (
    tenant_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id')::uuid
  )
  AND
  (
    -- Admins: full tenant access
    (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'admin'
    OR
    -- Counselors: owner OR team member
    (
      (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'counselor'
      AND (
        owner_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'user_id')::uuid
        OR
        (team_id IS NOT NULL AND team_id IN (
          SELECT ut.team_id
          FROM public.user_teams ut
          WHERE ut.user_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'user_id')::uuid
        ))
      )
    )
  )
);

-- 6) create INSERT policy
create policy leads_insert_policy
on public.leads
for insert
with check (
  tenant_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id')::uuid
  AND (current_setting('request.jwt.claims', true)::jsonb ->> 'role') IN ('admin', 'counselor')
);
