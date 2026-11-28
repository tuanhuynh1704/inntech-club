-- Rollback 0003 — drop triggers & routines.
drop trigger if exists audit_events_append_only on public.audit_events;
drop trigger if exists applications_enforce_transition on public.applications;
drop trigger if exists requests_enforce_transition on public.requests;
drop trigger if exists applications_set_updated_at on public.applications;
drop trigger if exists requests_set_updated_at on public.requests;
drop trigger if exists applications_bump_version on public.applications;
drop trigger if exists requests_bump_version on public.requests;
drop trigger if exists applications_set_purge_after on public.applications;
drop trigger if exists requests_set_purge_after on public.requests;
drop trigger if exists applications_normalize_email on public.applications;
drop trigger if exists requests_normalize_email on public.requests;

drop procedure if exists public.run_retention_job();
drop function if exists public.get_admission_state(text);
drop function if exists public.record_job_health(text, boolean, text);
drop function if exists public.purge_retention(boolean, integer);
drop function if exists public.claim_outbox(integer, integer, text);
drop function if exists public.submit_application(text, text, text, text, text, text, timestamptz, text, text, text, text, integer);
drop function if exists public.submit_request(text, text, jsonb, text, text, text, boolean, timestamptz, text, text, text, text, integer);
drop function if exists public.claim_notification_cooldown(text, text, integer, integer, timestamptz);
drop function if exists public.consume_rate_limit(text, text, integer, integer);

drop function if exists public.tg_audit_append_only();
drop function if exists public.tg_enforce_application_transition();
drop function if exists public.tg_enforce_request_transition();
drop function if exists public.is_valid_application_transition(public.application_status, public.application_status);
drop function if exists public.is_valid_request_transition(public.request_status, public.request_status);
drop function if exists public.tg_set_updated_at();
drop function if exists public.tg_bump_version();
drop function if exists public.tg_set_purge_after();
drop function if exists public.tg_normalize_email();
