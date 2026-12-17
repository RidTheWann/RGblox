-- Asset pipeline schema, PostgreSQL 15+ (plain Postgres or Supabase).
-- Accounts and credits, uploaded/generated assets, versioned styles, idempotency keys, jobs and their artifacts.
-- Row level security is enabled with no policies: only the backend's owner/service role reads and writes.

begin;

create table accounts (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

-- available = balance - reserved. Reserve on queue, commit on success, release on failure.
create table credit_balances (
  account_id uuid primary key references accounts (id) on delete cascade,
  balance    bigint not null default 0 check (balance >= 0),
  reserved   bigint not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  check (reserved <= balance)
);

create table assets (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references accounts (id) on delete cascade,
  source      text not null check (source in ('upload', 'generated')),
  storage_key text not null unique,
  mime_type   text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  width       integer check (width > 0),
  height      integer check (height > 0),
  byte_size   bigint not null check (byte_size > 0),
  sha256      char(64) not null,
  created_at  timestamptz not null default now()
);
create index assets_account_recent on assets (account_id, created_at desc);

-- Styles: a mutable head pointing at immutable revisions. Revise with optimistic concurrency:
--   update styles set current_version = current_version + 1, updated_at = now()
--    where id = $1 and current_version = $expected_version returning current_version;
-- then insert the new style_versions row in the same transaction (the deferred FK checks it at commit).
create table styles (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references accounts (id) on delete cascade,
  current_version integer not null default 1 check (current_version >= 1),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);
create index styles_account on styles (account_id) where archived_at is null;

create table style_versions (
  style_id            uuid not null references styles (id) on delete cascade,
  version             integer not null check (version >= 1),
  name                varchar(120) not null check (length(btrim(name)) > 0),
  detailed_brief      varchar(8000) not null check (length(btrim(detailed_brief)) > 0),
  reference_asset_ids uuid[] not null default '{}' check (cardinality(reference_asset_ids) <= 4),
  created_at          timestamptz not null default now(),
  primary key (style_id, version)
);

alter table styles
  add constraint styles_current_version_exists
  foreign key (id, current_version) references style_versions (style_id, version)
  deferrable initially deferred;

create function style_versions_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'style_versions rows are immutable; publish a new version instead'
    using errcode = 'check_violation';
end $$;

create trigger style_versions_no_update
  before update on style_versions
  for each row execute function style_versions_immutable();

-- Idempotency: same (account, request_id) with the same payload hash replays the stored response; a different hash
-- is a 409 Conflict. The hash covers the operation name and the canonical JSON of the validated payload.
create table idempotency_keys (
  account_id      uuid not null references accounts (id) on delete cascade,
  request_id      varchar(128) not null check (request_id ~ '^[A-Za-z0-9._:-]+$'),
  operation       text not null
                  check (operation in ('enhance_prompt', 'generate_image', 'style_create', 'style_revise')),
  payload_hash    char(64) not null,
  response_status smallint,
  response_body   jsonb,
  job_id          uuid,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '30 days',
  primary key (account_id, request_id)
);
create index idempotency_keys_expiry on idempotency_keys (expires_at);

create type job_status as enum ('queued', 'running', 'succeeded', 'failed');

-- Every billable operation is a job. enhance_prompt runs inline (queued -> running -> succeeded in one request);
-- generate_image is picked up by workers with: select ... where status = 'queued' order by created_at
-- for update skip locked limit 1.
create table jobs (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references accounts (id) on delete cascade,
  request_id       varchar(128) not null,
  operation        text not null check (operation in ('enhance_prompt', 'generate_image')),
  asset_type       text check (asset_type in ('thumbnail', 'icon_gfx', 'cutout_ui', 'pixel_item', 'pixel_texture',
                                              'badge', 'gamepass', 'profile_icon', 'uv_clothing')),
  status           job_status not null default 'queued',
  input            jsonb not null,
  spec             jsonb,
  result           jsonb,
  error            jsonb,
  refundable       boolean,
  credits_reserved bigint not null default 0 check (credits_reserved >= 0),
  provider         text,
  style_id         uuid,
  style_version    integer,
  attempt_count    integer not null default 0 check (attempt_count >= 0),
  lease_expires_at timestamptz,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  unique (account_id, request_id),
  foreign key (style_id, style_version) references style_versions (style_id, version),
  check ((asset_type is not null) = (operation = 'generate_image')),
  check ((style_id is null) = (style_version is null)),
  check (status <> 'running' or (started_at is not null and lease_expires_at is not null)),
  check (status <> 'succeeded' or (result is not null and finished_at is not null)),
  check (status <> 'failed' or (error is not null and refundable is not null and finished_at is not null))
);
create index jobs_queue on jobs (created_at) where status = 'queued';
create index jobs_expired_leases on jobs (lease_expires_at) where status = 'running';
create index jobs_account_recent on jobs (account_id, created_at desc);
create index jobs_by_style on jobs (style_id, created_at desc) where style_id is not null;

-- queued -> running | failed; running -> succeeded | failed | queued (lease expired, retry). Terminal rows are frozen.
create function jobs_check_transition() returns trigger language plpgsql as $$
begin
  if new.status = old.status then
    if old.status in ('succeeded', 'failed') then
      raise exception 'job % is terminal (%)', old.id, old.status using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if (old.status = 'queued' and new.status in ('running', 'failed'))
     or (old.status = 'running' and new.status in ('succeeded', 'failed', 'queued')) then
    return new;
  end if;
  raise exception 'invalid job transition % -> %', old.status, new.status using errcode = 'check_violation';
end $$;

create trigger jobs_transition
  before update on jobs
  for each row execute function jobs_check_transition();

create table job_artifacts (
  job_id         uuid not null references jobs (id) on delete cascade,
  artifact_index smallint not null check (artifact_index between 0 and 5),
  asset_id       uuid not null references assets (id),
  -- First ~18 characters of the prompt + ' ' + (index + 1), set by the job layer.
  label          varchar(40) not null,
  artifact_ref   text generated always as ('artifact:' || job_id::text || ':' || artifact_index::text) stored,
  created_at     timestamptz not null default now(),
  primary key (job_id, artifact_index)
);

-- Append-only credit ledger. One reserve per job; at most one settlement (commit or release) per job.
create type ledger_kind as enum ('grant', 'reserve', 'commit', 'release');

create table credit_ledger (
  id         bigint generated always as identity primary key,
  account_id uuid not null references accounts (id) on delete cascade,
  job_id     uuid references jobs (id) on delete set null,
  kind       ledger_kind not null,
  amount     bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  check ((kind = 'grant') = (job_id is null))
);
create unique index credit_ledger_one_reserve on credit_ledger (job_id) where kind = 'reserve';
create unique index credit_ledger_one_settlement on credit_ledger (job_id) where kind in ('commit', 'release');
create index credit_ledger_account on credit_ledger (account_id, created_at desc);

create function credits_grant(p_account uuid, p_amount bigint) returns void language plpgsql as $$
begin
  insert into credit_balances (account_id, balance) values (p_account, p_amount)
    on conflict (account_id) do update set balance = credit_balances.balance + excluded.balance, updated_at = now();
  insert into credit_ledger (account_id, kind, amount) values (p_account, 'grant', p_amount);
end $$;

-- Returns false when available credits are short. Calling it again for the same job is a no-op returning true.
create function credits_reserve(p_account uuid, p_job uuid, p_amount bigint) returns boolean language plpgsql as $$
begin
  if exists (select 1 from credit_ledger where job_id = p_job and kind = 'reserve') then
    return true;
  end if;
  update credit_balances set reserved = reserved + p_amount, updated_at = now()
    where account_id = p_account and balance - reserved >= p_amount;
  if not found then
    return false;
  end if;
  insert into credit_ledger (account_id, job_id, kind, amount) values (p_account, p_job, 'reserve', p_amount);
  update jobs set credits_reserved = p_amount where id = p_job;
  return true;
end $$;

-- Commit (success) or release (failure, refundable) a job's reservation exactly once; later calls are no-ops.
create function credits_settle(p_job uuid, p_commit boolean) returns void language plpgsql as $$
declare
  v_account uuid;
  v_amount  bigint;
begin
  select account_id, amount into v_account, v_amount
    from credit_ledger where job_id = p_job and kind = 'reserve';
  if not found then
    return;
  end if;
  insert into credit_ledger (account_id, job_id, kind, amount)
    values (v_account, p_job, case when p_commit then 'commit'::ledger_kind else 'release'::ledger_kind end, v_amount)
    on conflict (job_id) where kind in ('commit', 'release') do nothing;
  if not found then
    return;
  end if;
  update credit_balances
     set reserved = reserved - v_amount,
         balance = balance - case when p_commit then v_amount else 0 end,
         updated_at = now()
   where account_id = v_account;
end $$;

alter table accounts         enable row level security;
alter table credit_balances  enable row level security;
alter table assets           enable row level security;
alter table styles           enable row level security;
alter table style_versions   enable row level security;
alter table idempotency_keys enable row level security;
alter table jobs             enable row level security;
alter table job_artifacts    enable row level security;
alter table credit_ledger    enable row level security;

commit;
