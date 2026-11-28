-- 0001 — extensions & enum types (Wave 3A)
-- Chạy được trên Postgres thường: role/extension thiếu được bỏ qua bằng DO block.
-- Không tạo schema auth; nếu môi trường Supabase có auth thì 0002 tự thêm FK.

do $$
begin
  begin
    create extension if not exists pgcrypto;
  exception
    when insufficient_privilege or feature_not_supported then
      raise notice 'pgcrypto không tạo được — bỏ qua (không bắt buộc cho 0001-0004)';
  end;
end $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise notice 'role service_role chưa tồn tại — grants cho service_role sẽ bỏ qua';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    raise notice 'role anon chưa tồn tại — revoke cho anon sẽ bỏ qua';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise notice 'role authenticated chưa tồn tại — revoke cho authenticated sẽ bỏ qua';
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'request_kind') then
    create type public.request_kind as enum ('mentor', 'marketplace', 'business', 'library');
  end if;
  if not exists (select 1 from pg_type where typname = 'request_status') then
    create type public.request_status as enum ('new', 'in_progress', 'resolved', 'spam');
  end if;
  if not exists (select 1 from pg_type where typname = 'application_status') then
    create type public.application_status as enum ('new', 'reviewing', 'accepted', 'rejected');
  end if;
  if not exists (select 1 from pg_type where typname = 'campaign_status') then
    create type public.campaign_status as enum ('draft', 'published', 'archived');
  end if;
  if not exists (select 1 from pg_type where typname = 'outbox_status') then
    create type public.outbox_status as enum (
      'pending', 'leased', 'sent', 'failed', 'failed_uncertain'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'retention_mode') then
    create type public.retention_mode as enum ('dry_run', 'real');
  end if;
  if not exists (select 1 from pg_type where typname = 'retention_status') then
    create type public.retention_status as enum ('running', 'success', 'partial', 'failed');
  end if;
end $$;
