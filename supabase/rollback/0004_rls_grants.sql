-- Rollback 0004 — trả quyền mặc định và tắt RLS.
do $$
declare
  v_table text;
  v_role text;
begin
  foreach v_table in array array[
    'campaigns', 'requests', 'applications', 'application_receipts',
    'idempotency_keys', 'rate_limit_buckets', 'outbox_messages',
    'notification_cooldowns', 'admin_users', 'admin_sessions', 'audit_events',
    'job_health', 'retention_runs', 'system_flags'
  ] loop
    execute format('alter table public.%I disable row level security', v_table);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('revoke all on table public.%I from service_role', v_table);
    end if;
  end loop;

  foreach v_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = v_role) then
      foreach v_table in array array[
        'campaigns', 'requests', 'applications', 'application_receipts',
        'idempotency_keys', 'rate_limit_buckets', 'outbox_messages',
        'notification_cooldowns', 'admin_users', 'admin_sessions', 'audit_events',
        'job_health', 'retention_runs', 'system_flags'
      ] loop
        execute format('revoke all on table public.%I from %I', v_table, v_role);
      end loop;
    end if;
  end loop;
end $$;
