-- Magic HQ cloud sync table
-- Personal/simple setup: no login. Keep your Vercel URL and vault name private.
create table if not exists public.magic_hq_vaults (
  vault_key text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Simple personal app mode. For stronger privacy later, add Supabase Auth + RLS policies.
alter table public.magic_hq_vaults disable row level security;

create index if not exists magic_hq_vaults_updated_idx on public.magic_hq_vaults (updated_at desc);
