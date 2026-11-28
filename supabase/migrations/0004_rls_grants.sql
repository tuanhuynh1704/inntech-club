-- 0004 — deny-by-default RLS & grants (Wave 3A)
-- Không policy cho anon/authenticated: mọi truy cập bảng đi qua server/service_role.

alter table public.campaigns enable row level security;
alter table public.requests enable row level security;
alter table public.applications enable row level security;
alter table public.application_receipts enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.rate_limit_buckets enable row level security;
alter table public.outbox_messages enable row level security;
alter table public.notification_cooldowns enable row level security;
alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.audit_events enable row level security;
alter table public.job_health enable row level security;
alter table public.retention_runs enable row level security;
alter table public.system_flags enable row level security;

revoke all on table public.campaigns from public;
revoke all on table public.requests from public;
revoke all on table public.applications from public;
revoke all on table public.application_receipts from public;
revoke all on table public.idempotency_keys from public;
revoke all on table public.rate_limit_buckets from public;
revoke all on table public.outbox_messages from public;
revoke all on table public.notification_cooldowns from public;
revoke all on table public.admin_users from public;
revoke all on table public.admin_sessions from public;
revoke all on table public.audit_events from public;
revoke all on table public.job_health from public;
revoke all on table public.retention_runs from public;
revoke all on table public.system_flags from public;

do $$
declare
  v_role text;
begin
  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      execute format('revoke all on table public.campaigns from %I', v_role);
      execute format('revoke all on table public.requests from %I', v_role);
      execute format('revoke all on table public.applications from %I', v_role);
      execute format('revoke all on table public.application_receipts from %I', v_role);
      execute format('revoke all on table public.idempotency_keys from %I', v_role);
      execute format('revoke all on table public.rate_limit_buckets from %I', v_role);
      execute format('revoke all on table public.outbox_messages from %I', v_role);
      execute format('revoke all on table public.notification_cooldowns from %I', v_role);
      execute format('revoke all on table public.admin_users from %I', v_role);
      execute format('revoke all on table public.admin_sessions from %I', v_role);
      execute format('revoke all on table public.audit_events from %I', v_role);
      execute format('revoke all on table public.job_health from %I', v_role);
      execute format('revoke all on table public.retention_runs from %I', v_role);
      execute format('revoke all on table public.system_flags from %I', v_role);
    end if;
  end loop;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on table public.campaigns to service_role;
    grant select, insert, update, delete on table public.requests to service_role;
    grant select, insert, update, delete on table public.applications to service_role;
    grant select, insert, update, delete on table public.application_receipts to service_role;
    grant select, insert, update, delete on table public.idempotency_keys to service_role;
    grant select, insert, update, delete on table public.rate_limit_buckets to service_role;
    grant select, insert, update, delete on table public.outbox_messages to service_role;
    grant select, insert, update, delete on table public.notification_cooldowns to service_role;
    grant select, insert, update, delete on table public.admin_users to service_role;
    grant select, insert, update, delete on table public.admin_sessions to service_role;
    grant select, insert, update, delete on table public.audit_events to service_role;
    grant select, insert, update, delete on table public.job_health to service_role;
    grant select, insert, update, delete on table public.retention_runs to service_role;
    grant select, insert, update, delete on table public.system_flags to service_role;
  end if;
end $$;

do $$
declare
  v_routine record;
  v_names text[] := array[
    'tg_normalize_email',
    'tg_set_purge_after',
    'tg_bump_version',
    'tg_set_updated_at',
    'is_valid_request_transition',
    'is_valid_application_transition',
    'tg_enforce_request_transition',
    'tg_enforce_application_transition',
    'tg_audit_append_only',
    'consume_rate_limit',
    'claim_notification_cooldown',
    'submit_request',
    'submit_application',
    'claim_outbox',
    'purge_retention',
    'record_job_health',
    'run_retention_job',
    'get_admission_state'
  ];
begin
  for v_routine in
    select p.oid::regprocedure as signature, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = any (v_names)
  loop
    execute format('revoke all on routine %s from public', v_routine.signature);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on routine %s from anon', v_routine.signature);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on routine %s from authenticated', v_routine.signature);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on routine %s to service_role', v_routine.signature);
    end if;
  end loop;
end $$;
