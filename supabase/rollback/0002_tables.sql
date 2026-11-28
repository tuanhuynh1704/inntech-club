-- Rollback 0002 — drop tables theo thứ tự phụ thuộc.
drop table if exists public.system_flags;
drop table if exists public.retention_runs;
drop table if exists public.job_health;
drop table if exists public.audit_events;
drop table if exists public.admin_sessions;
drop table if exists public.admin_users;
drop table if exists public.notification_cooldowns;
drop table if exists public.outbox_messages;
drop table if exists public.rate_limit_buckets;
drop table if exists public.idempotency_keys;
drop table if exists public.application_receipts;
drop table if exists public.applications;
drop table if exists public.requests;
drop table if exists public.campaigns;
