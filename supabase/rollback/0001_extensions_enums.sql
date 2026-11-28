-- Rollback 0001 — drop enum types (extension pgcrypto giữ nguyên, dùng chung).
drop type if exists public.retention_status;
drop type if exists public.retention_mode;
drop type if exists public.outbox_status;
drop type if exists public.campaign_status;
drop type if exists public.application_status;
drop type if exists public.request_status;
drop type if exists public.request_kind;
