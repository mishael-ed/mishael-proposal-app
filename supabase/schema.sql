-- Mishael - Proposal App: central proposal log.
-- Run once in the Supabase SQL editor. Safe to re-run.

create table if not exists public.proposals (
  id uuid primary key,
  -- Same intake + supporting material = same proposal. Reruns and double-clicks can't duplicate.
  fingerprint text not null unique,
  status text not null,
  -- Compare-and-set counter: every update must name the version it read.
  version integer not null,
  public_token text not null unique,
  company_name text,
  salesperson_name text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  doc jsonb not null
);

create table if not exists public.proposal_events (
  id uuid primary key,
  proposal_id uuid references public.proposals(id) on delete cascade,
  run_id uuid not null,
  action text not null,
  step text,
  status text not null check (status in ('started', 'succeeded', 'failed', 'info')),
  message text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index if not exists proposals_created_idx on public.proposals (created_at desc);
create index if not exists events_proposal_idx on public.proposal_events (proposal_id, created_at desc);
create index if not exists events_usage_idx on public.proposal_events (action, status, created_at);

-- Row level security ON with no policies: the public anon key can read and write nothing.
-- Only the server, using the service role key (never sent to the browser), can access these tables.
alter table public.proposals enable row level security;
alter table public.proposal_events enable row level security;

-- Some projects don't grant new tables to the API roles automatically. The server's role needs
-- these explicitly. Nothing is granted to anon or authenticated.
grant usage on schema public to service_role;
grant select, insert, update on public.proposals to service_role;
grant select, insert on public.proposal_events to service_role;
