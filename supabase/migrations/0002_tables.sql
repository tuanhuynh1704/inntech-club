-- 0002 — tables, constraints, indexes (Wave 3A)

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  status public.campaign_status not null default 'draft',
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  timezone text not null default 'Asia/Ho_Chi_Minh',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaigns_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 1 and 80),
  constraint campaigns_window check (opens_at < closes_at)
);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  kind public.request_kind not null,
  form text not null,
  status public.request_status not null default 'new',
  version bigint not null default 0,
  name text,
  email text not null,
  email_normalized text not null,
  consent_at timestamptz not null,
  spam_flag boolean not null default false,
  project text,
  goals text,
  time text,
  product_type text,
  budget text,
  description text,
  company text,
  contact_name text,
  need text,
  message text,
  ho_ten text,
  mon_hoc text,
  hoc_ky text,
  link text,
  ghi_chu text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  purge_after timestamptz not null,
  constraint requests_reference_format check (reference ~ '^FRM-[A-Z0-9-]{8,40}$'),
  constraint requests_form_matches_kind check (form = kind::text),
  constraint requests_email_bounds check (char_length(email) between 3 and 254),
  constraint requests_name_bounds check (name is null or char_length(name) between 1 and 120),
  constraint requests_project_bounds check (project is null or char_length(project) between 1 and 160),
  constraint requests_goals_bounds check (goals is null or char_length(goals) between 1 and 2000),
  constraint requests_time_bounds check (time is null or char_length(time) <= 120),
  constraint requests_description_bounds check (description is null or char_length(description) between 1 and 2000),
  constraint requests_company_bounds check (company is null or char_length(company) between 1 and 160),
  constraint requests_contact_name_bounds check (contact_name is null or char_length(contact_name) between 1 and 120),
  constraint requests_message_bounds check (message is null or char_length(message) between 1 and 2000),
  constraint requests_ho_ten_bounds check (ho_ten is null or char_length(ho_ten) between 1 and 120),
  constraint requests_mon_hoc_bounds check (mon_hoc is null or char_length(mon_hoc) between 1 and 160),
  constraint requests_link_bounds check (link is null or char_length(link) between 1 and 2048),
  constraint requests_ghi_chu_bounds check (ghi_chu is null or char_length(ghi_chu) <= 2000),
  constraint requests_product_type_values check (
    product_type is null or product_type in ('Landing page', 'Web app / MVP', 'Tích hợp AI', 'Khác')
  ),
  constraint requests_budget_values check (
    budget is null or budget in ('Chưa xác định', 'Dưới 5 triệu', '5–15 triệu', 'Trên 15 triệu')
  ),
  constraint requests_need_values check (
    need is null or need in ('Đặt hàng công nghệ', 'Hợp tác đào tạo / workshop', 'Tài trợ', 'Tuyển dụng', 'Khác')
  ),
  constraint requests_hoc_ky_values check (
    hoc_ky is null or hoc_ky in ('HK1', 'HK2', 'HK3', 'Học kỳ hè')
  ),
  constraint requests_fields_by_kind check (
    (
      kind = 'mentor'
      and name is not null and project is not null and goals is not null
      and product_type is null and budget is null and description is null
      and company is null and contact_name is null and need is null and message is null
      and ho_ten is null and mon_hoc is null and hoc_ky is null and link is null and ghi_chu is null
    )
    or (
      kind = 'marketplace'
      and name is not null and product_type is not null and description is not null
      and project is null and goals is null and time is null
      and company is null and contact_name is null and need is null and message is null
      and ho_ten is null and mon_hoc is null and hoc_ky is null and link is null and ghi_chu is null
    )
    or (
      kind = 'business'
      and company is not null and contact_name is not null and need is not null and message is not null
      and name is null and project is null and goals is null and time is null
      and product_type is null and budget is null and description is null
      and ho_ten is null and mon_hoc is null and hoc_ky is null and link is null and ghi_chu is null
    )
    or (
      kind = 'library'
      and ho_ten is not null and mon_hoc is not null and hoc_ky is not null
      and name is null and project is null and goals is null and time is null
      and product_type is null and budget is null and description is null
      and company is null and contact_name is null and need is null and message is null
    )
  )
);

create index if not exists requests_status_created_idx on public.requests (status, created_at desc);
create index if not exists requests_kind_created_idx on public.requests (kind, created_at desc);
create index if not exists requests_created_idx on public.requests (created_at desc);
create index if not exists requests_email_normalized_idx on public.requests (email_normalized);
create index if not exists requests_purge_after_idx on public.requests (purge_after);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete restrict,
  name text not null,
  email text not null,
  email_normalized text not null,
  motivation text not null,
  consent_at timestamptz not null,
  status public.application_status not null default 'new',
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  purge_after timestamptz not null,
  constraint applications_email_bounds check (char_length(email) between 3 and 254),
  constraint applications_name_bounds check (char_length(name) between 1 and 120),
  constraint applications_motivation_bounds check (char_length(motivation) between 1 and 2000),
  constraint applications_campaign_email_unique unique (campaign_id, email_normalized)
);

create index if not exists applications_campaign_created_idx on public.applications (campaign_id, created_at desc);
create index if not exists applications_status_created_idx on public.applications (status, created_at desc);
create index if not exists applications_purge_after_idx on public.applications (purge_after);

create table if not exists public.application_receipts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  email_hash text not null,
  created_at timestamptz not null default now(),
  constraint application_receipts_reference_format check (reference ~ '^REC-[A-Z0-9-]{8,40}$')
);

create index if not exists application_receipts_campaign_idx on public.application_receipts (campaign_id, created_at desc);
create index if not exists application_receipts_created_idx on public.application_receipts (created_at);

create table if not exists public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  key_hash text not null,
  request_hash text not null,
  status text not null default 'completed',
  response jsonb,
  request_id uuid references public.requests (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint idempotency_status_completed check (status = 'completed'),
  constraint idempotency_completed_has_response check (status <> 'completed' or response is not null),
  constraint idempotency_single_target check (num_nonnulls(request_id, application_id) <= 1),
  constraint idempotency_scope_key_unique unique (scope, key_hash)
);

create index if not exists idempotency_keys_expires_idx on public.idempotency_keys (expires_at);

create table if not exists public.rate_limit_buckets (
  scope text not null,
  key_hash text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  expires_at timestamptz not null,
  primary key (scope, key_hash, window_start),
  constraint rate_limit_count_non_negative check (count >= 0)
);

create index if not exists rate_limit_buckets_expires_idx on public.rate_limit_buckets (expires_at);

create table if not exists public.outbox_messages (
  id uuid primary key default gen_random_uuid(),
  logical_key text not null unique,
  kind text not null,
  request_id uuid references public.requests (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  to_email text not null,
  subject text not null,
  payload jsonb not null default '{}'::jsonb,
  status public.outbox_status not null default 'pending',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  lease_token text,
  provider_message_id text,
  first_attempt_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint outbox_single_target check (num_nonnulls(request_id, application_id) = 1),
  constraint outbox_attempts_non_negative check (attempts >= 0)
);

create index if not exists outbox_due_idx on public.outbox_messages (status, next_attempt_at);
create index if not exists outbox_created_idx on public.outbox_messages (created_at);

create table if not exists public.notification_cooldowns (
  email_hash text not null,
  template text not null,
  cooldown_epoch uuid not null,
  generation integer not null default 0,
  last_claimed_at timestamptz,
  last_enqueued_at timestamptz,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (email_hash, template),
  constraint notification_cooldowns_generation_non_negative check (generation >= 0)
);

create table if not exists public.admin_users (
  user_id uuid primary key,
  auth_epoch integer not null default 0,
  membership_epoch integer not null default 0,
  disabled_at timestamptz,
  provider_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.admin_users (user_id) on delete cascade,
  auth_epoch integer not null,
  membership_epoch integer not null,
  provider_updated_at timestamptz,
  token_hash text not null unique,
  csrf_hash text not null,
  created_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists admin_sessions_user_idx on public.admin_sessions (admin_user_id);
create index if not exists admin_sessions_expires_idx on public.admin_sessions (expires_at);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  request_id uuid references public.requests (id) on delete set null,
  application_id uuid references public.applications (id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint audit_single_target check (num_nonnulls(request_id, application_id) <= 1),
  constraint audit_action_bounds check (char_length(action) between 1 and 80)
);

create index if not exists audit_events_created_idx on public.audit_events (created_at desc);
create index if not exists audit_events_request_idx on public.audit_events (request_id);
create index if not exists audit_events_application_idx on public.audit_events (application_id);

create table if not exists public.job_health (
  job text primary key,
  last_started_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  consecutive_failures integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint job_health_failures_non_negative check (consecutive_failures >= 0)
);

create table if not exists public.retention_runs (
  run_id uuid primary key,
  started_at timestamptz not null,
  finished_at timestamptz,
  mode public.retention_mode not null,
  counts jsonb not null default '{}'::jsonb,
  status public.retention_status not null default 'running',
  error text
);

create index if not exists retention_runs_started_idx on public.retention_runs (started_at desc);

create table if not exists public.system_flags (
  key text primary key,
  bool_value boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- Supabase: FK sang auth.users chỉ khi schema auth tồn tại (0001-0004 chạy được
-- trên Postgres thường, nơi không có schema auth).
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) and not exists (
    select 1 from pg_constraint where conname = 'admin_users_user_id_fkey'
  ) then
    alter table public.admin_users
      add constraint admin_users_user_id_fkey
      foreign key (user_id) references auth.users (id) on delete cascade;
  end if;
end $$;
