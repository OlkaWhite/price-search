-- Run once in Supabase SQL Editor. Additive only; does not change offers or the old import.
begin;
create table if not exists public.price_import_queue (
  id uuid primary key,
  sequence bigint generated always as identity unique,
  pricelist_id bigint not null references public.pricelists(id) on delete restrict,
  created_by uuid not null,
  file_name text not null,
  file_path text not null unique,
  file_size bigint not null check (file_size > 0),
  price_type text not null check (price_type in ('rub','usd')),
  status text not null default 'uploading'
    check (status in ('uploading','queued','processing','review','ok','error','cancelled')),
  phase text not null default 'Передача файла',
  progress integer not null default 0 check (progress between 0 and 100),
  rows_total integer not null default 0,
  rows_processed integer not null default 0,
  rows_inserted integer not null default 0,
  rows_skipped integer not null default 0,
  old_rows integer,
  attempts integer not null default 0,
  allow_shrink boolean not null default false,
  error_text text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  next_attempt_at timestamptz not null default now()
);
create unique index if not exists price_import_one_active_per_supplier
  on public.price_import_queue(pricelist_id)
  where status in ('uploading','queued','processing','review');
create index if not exists price_import_pending
  on public.price_import_queue(sequence) where status in ('uploading','queued','processing');
alter table public.price_import_queue enable row level security;
revoke all on public.price_import_queue from anon, authenticated;
grant select,insert,update,delete on public.price_import_queue to service_role;
grant usage,select on sequence public.price_import_queue_sequence_seq to service_role;

create table if not exists public.price_import_worker_state (
  id integer primary key check (id=1),
  heartbeat_at timestamptz not null default now()
);
alter table public.price_import_worker_state enable row level security;
revoke all on public.price_import_worker_state from anon, authenticated;
grant select,insert,update on public.price_import_worker_state to service_role;

-- No client read/list policy: admins receive a scoped signed upload URL from the API.
insert into storage.buckets(id,name,public) values ('pricelists_upload','pricelists_upload',false)
on conflict (id) do update set public=false;
commit;
