-- LearnLynk Tech Test - Task 1: Schema
-- Fill in the definitions for leads, applications, tasks as per README.

create extension if not exists "pgcrypto";

-- ----------------------------
-- Leads table
-- ----------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  owner_id uuid not null,
  email text,
  phone text,
  full_name text,
  stage text not null default 'new',
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Useful indexes for leads: tenant_id, owner_id, stage, created_at
create index if not exists leads_tenant_owner_stage_idx
  on public.leads (tenant_id, owner_id, stage);

create index if not exists leads_tenant_idx
  on public.leads (tenant_id);

create index if not exists leads_created_at_idx
  on public.leads (created_at);

-- ----------------------------
-- Applications table
-- ----------------------------
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  lead_id uuid not null references public.leads(id) on delete cascade,
  program_id uuid,
  intake_id uuid,
  stage text not null default 'inquiry',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Useful indexes for applications: tenant_id, lead_id, stage
create index if not exists applications_tenant_lead_idx
  on public.applications (tenant_id, lead_id);

create index if not exists applications_tenant_stage_idx
  on public.applications (tenant_id, stage);

create index if not exists applications_lead_idx
  on public.applications (lead_id);

-- ----------------------------
-- Tasks table
-- ----------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  application_id uuid not null references public.applications(id) on delete cascade,
  title text,
  type text not null,
  status text not null default 'open',
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Constraint: type must be one of call, email, review
  constraint tasks_type_check check (type in ('call','email','review')),
  -- Constraint: due_at must be >= created_at
  constraint tasks_due_after_created check (due_at >= created_at)
);

-- Indexes for tasks: tenant_id, due_at, status
create index if not exists tasks_tenant_due_status_idx
  on public.tasks (tenant_id, due_at, status);

create index if not exists tasks_due_at_idx
  on public.tasks (due_at);

create index if not exists tasks_status_idx
  on public.tasks (status);

create index if not exists tasks_application_idx
  on public.tasks (application_id);

-- Optional: partial index to speed up "due today and not completed" queries
create index if not exists tasks_tenant_due_not_completed_idx
  on public.tasks (tenant_id, due_at)
  where status <> 'completed';

-- ----------------------------
-- Triggers to keep updated_at current
-- ----------------------------
-- Function to update updated_at timestamp
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Attach triggers for leads, applications, tasks
drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at
  before update on public.leads
  for each row
  execute procedure public.set_updated_at();

drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at
  before update on public.applications
  for each row
  execute procedure public.set_updated_at();

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row
  execute procedure public.set_updated_at();


-- Task Events table (for realtime event logging)
create table if not exists public.task_events (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz default now()
);

