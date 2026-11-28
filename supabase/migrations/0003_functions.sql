-- 0003 — triggers, guards, submit/outbox/retention functions (Wave 3A)
-- Mọi function SECURITY DEFINER đều set search_path=public,pg_temp và bị revoke
-- khỏi PUBLIC ở 0004; chỉ service_role được execute.

/* ------------------------------------------------------------ triggers */

create or replace function public.tg_normalize_email()
returns trigger
language plpgsql
as $$
begin
  new.email := btrim(new.email);
  new.email_normalized := lower(btrim(new.email));
  return new;
end $$;

create or replace function public.tg_set_purge_after()
returns trigger
language plpgsql
as $$
begin
  new.purge_after := coalesce(new.created_at, now()) + interval '90 days';
  return new;
end $$;

create or replace function public.tg_bump_version()
returns trigger
language plpgsql
as $$
begin
  new.version := old.version + 1;
  return new;
end $$;

create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.is_valid_request_transition(
  p_from public.request_status,
  p_to public.request_status
) returns boolean
language sql
immutable
as $$
  select case
    when p_from = p_to then true
    when p_from = 'new' then p_to in ('in_progress', 'resolved', 'spam')
    when p_from = 'in_progress' then p_to in ('resolved', 'spam')
    when p_from = 'resolved' then p_to in ('in_progress', 'spam')
    when p_from = 'spam' then false
    else false
  end
$$;

create or replace function public.is_valid_application_transition(
  p_from public.application_status,
  p_to public.application_status
) returns boolean
language sql
immutable
as $$
  select case
    when p_from = p_to then true
    when p_from = 'new' then p_to in ('reviewing', 'accepted', 'rejected')
    when p_from = 'reviewing' then p_to in ('accepted', 'rejected')
    else false
  end
$$;

create or replace function public.tg_enforce_request_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status <> old.status
     and not public.is_valid_request_transition(old.status, new.status) then
    raise exception 'invalid_transition:%->%', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end $$;

create or replace function public.tg_enforce_application_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status <> old.status
     and not public.is_valid_application_transition(old.status, new.status) then
    raise exception 'invalid_transition:%->%', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end $$;

/* Audit append-only: retention được phép anonymize trong transaction của nó. */
create or replace function public.tg_audit_append_only()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  if coalesce(current_setting('app.retention', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  /* FK ON DELETE SET NULL chỉ được null hoá target; mọi thay đổi nội dung khác
     vẫn bị chặn để giữ audit append-only. */
  if tg_op = 'UPDATE'
     and new.actor_user_id is not distinct from old.actor_user_id
     and new.action = old.action
     and new.details = old.details
     and new.created_at = old.created_at
     and (new.request_id is null or new.request_id = old.request_id)
     and (new.application_id is null or new.application_id = old.application_id) then
    return new;
  end if;
  raise exception 'audit_events is append-only' using errcode = '55000';
end $$;

drop trigger if exists requests_normalize_email on public.requests;
create trigger requests_normalize_email
  before insert or update of email on public.requests
  for each row execute function public.tg_normalize_email();

drop trigger if exists applications_normalize_email on public.applications;
create trigger applications_normalize_email
  before insert or update of email on public.applications
  for each row execute function public.tg_normalize_email();

drop trigger if exists requests_set_purge_after on public.requests;
create trigger requests_set_purge_after
  before insert on public.requests
  for each row execute function public.tg_set_purge_after();

drop trigger if exists applications_set_purge_after on public.applications;
create trigger applications_set_purge_after
  before insert on public.applications
  for each row execute function public.tg_set_purge_after();

drop trigger if exists requests_bump_version on public.requests;
create trigger requests_bump_version
  before update on public.requests
  for each row execute function public.tg_bump_version();

drop trigger if exists applications_bump_version on public.applications;
create trigger applications_bump_version
  before update on public.applications
  for each row execute function public.tg_bump_version();

drop trigger if exists requests_set_updated_at on public.requests;
create trigger requests_set_updated_at
  before update on public.requests
  for each row execute function public.tg_set_updated_at();

drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.tg_set_updated_at();

drop trigger if exists requests_enforce_transition on public.requests;
create trigger requests_enforce_transition
  before update of status on public.requests
  for each row execute function public.tg_enforce_request_transition();

drop trigger if exists applications_enforce_transition on public.applications;
create trigger applications_enforce_transition
  before update of status on public.applications
  for each row execute function public.tg_enforce_application_transition();

drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function public.tg_audit_append_only();

/* --------------------------------------------------- shared helpers */

create or replace function public.consume_rate_limit(
  p_scope text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_window timestamptz;
  v_count integer;
  v_retry integer;
begin
  if p_limit <= 0 or p_window_seconds <= 0 then
    return null;
  end if;

  delete from public.rate_limit_buckets
   where scope = p_scope and expires_at <= v_now;

  v_window := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into public.rate_limit_buckets (scope, key_hash, window_start, count, expires_at)
  values (
    p_scope,
    p_key_hash,
    v_window,
    1,
    v_window + make_interval(secs => p_window_seconds)
  )
  on conflict (scope, key_hash, window_start)
  do update set count = public.rate_limit_buckets.count + 1
  returning count into v_count;

  if v_count > p_limit then
    v_retry := ceil(
      extract(epoch from (v_window + make_interval(secs => p_window_seconds) - v_now))
    )::integer;
    return greatest(v_retry, 1);
  end if;

  return null;
end $$;

/* Atomic cooldown claim. Trả epoch/generation cho logical key của outbox và
   cho biết lần này có được phép enqueue hay không (throttle theo last_enqueued_at). */
create or replace function public.claim_notification_cooldown(
  p_email_hash text,
  p_template text,
  p_epoch_seconds integer,
  p_enqueue_seconds integer,
  p_now timestamptz
) returns table (
  cooldown_epoch uuid,
  generation integer,
  should_enqueue boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_epoch uuid;
  v_generation integer;
  v_last_enqueued timestamptz;
  v_new_epoch boolean := false;
begin
  insert into public.notification_cooldowns (
    email_hash, template, cooldown_epoch, generation, last_claimed_at
  )
  values (p_email_hash, p_template, gen_random_uuid(), 0, p_now)
  on conflict (email_hash, template) do update
    set cooldown_epoch = case
          when public.notification_cooldowns.last_sent_at is null
            or p_now - public.notification_cooldowns.last_sent_at
               >= make_interval(secs => p_epoch_seconds)
          then gen_random_uuid()
          else public.notification_cooldowns.cooldown_epoch
        end,
        generation = case
          when public.notification_cooldowns.last_sent_at is null
            or p_now - public.notification_cooldowns.last_sent_at
               >= make_interval(secs => p_epoch_seconds)
          then 0
          else public.notification_cooldowns.generation + 1
        end,
        last_claimed_at = p_now
  returning
    public.notification_cooldowns.cooldown_epoch,
    public.notification_cooldowns.generation,
    public.notification_cooldowns.last_enqueued_at
  into v_epoch, v_generation, v_last_enqueued;

  if v_last_enqueued is null
     or p_now - v_last_enqueued >= make_interval(secs => p_enqueue_seconds) then
    update public.notification_cooldowns
       set last_enqueued_at = p_now
     where email_hash = p_email_hash and template = p_template;
    return query select v_epoch, v_generation, true;
  end if;

  return query select v_epoch, v_generation, false;
end $$;

/* ------------------------------------------------------- submit_request */

create or replace function public.submit_request(
  p_kind text,
  p_form text,
  p_fields jsonb,
  p_email text,
  p_email_hash text,
  p_ip_hash text,
  p_spam boolean,
  p_consent_at timestamptz,
  p_idem_scope text,
  p_idem_key_hash text,
  p_request_hash text,
  p_admin_to text,
  p_idem_ttl_seconds integer default 86400
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_existing public.idempotency_keys%rowtype;
  v_retry integer;
  v_email_retry integer;
  v_id uuid;
  v_reference text;
  v_response jsonb;
  v_cooldown record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idem_scope || ':' || p_idem_key_hash, 0));

  delete from public.idempotency_keys
   where scope = p_idem_scope
     and key_hash = p_idem_key_hash
     and expires_at <= v_now;

  select * into v_existing
    from public.idempotency_keys
   where scope = p_idem_scope and key_hash = p_idem_key_hash;

  if found then
    if v_existing.request_hash = p_request_hash then
      return jsonb_build_object('outcome', 'replay', 'response', v_existing.response);
    end if;
    return jsonb_build_object('outcome', 'conflict');
  end if;

  v_retry := public.consume_rate_limit('frm:ip', p_ip_hash, 60, 600);
  if v_retry is not null then
    return jsonb_build_object('outcome', 'rate_limited', 'retryAfter', v_retry);
  end if;

  v_email_retry := public.consume_rate_limit('frm:email', p_email_hash, 5, 86400);
  if v_email_retry is not null then
    return jsonb_build_object('outcome', 'rate_limited', 'retryAfter', v_email_retry);
  end if;

  v_reference := 'FRM-'
    || to_char(v_now at time zone 'UTC', 'YYYYMMDD')
    || '-'
    || upper(substr(md5(random()::text || clock_timestamp()::text || gen_random_uuid()::text), 1, 8));

  insert into public.requests (
    reference, kind, form, name, email, consent_at, spam_flag,
    project, goals, "time", product_type, budget, description,
    company, contact_name, need, message,
    ho_ten, mon_hoc, hoc_ky, link, ghi_chu
  ) values (
    v_reference,
    p_kind::public.request_kind,
    p_form,
    p_fields ->> 'name',
    p_email,
    p_consent_at,
    coalesce(p_spam, false),
    p_fields ->> 'project',
    p_fields ->> 'goals',
    p_fields ->> 'time',
    p_fields ->> 'productType',
    p_fields ->> 'budget',
    p_fields ->> 'description',
    p_fields ->> 'company',
    p_fields ->> 'contactName',
    p_fields ->> 'need',
    p_fields ->> 'message',
    p_fields ->> 'hoTen',
    p_fields ->> 'monHoc',
    p_fields ->> 'hocKy',
    p_fields ->> 'link',
    p_fields ->> 'ghiChu'
  )
  returning id into v_id;

  if p_admin_to is not null and btrim(p_admin_to) <> '' then
    insert into public.outbox_messages (
      logical_key, kind, request_id, to_email, subject, payload
    ) values (
      'admin-request:' || v_id,
      'admin_request_notify',
      v_id,
      btrim(p_admin_to),
      'Yêu cầu mới ' || v_reference,
      jsonb_build_object(
        'reference', v_reference,
        'kind', p_kind,
        'spam', coalesce(p_spam, false)
      )
    )
    on conflict (logical_key) do nothing;
  end if;

  if not coalesce(p_spam, false) then
    select * into v_cooldown
      from public.claim_notification_cooldown(
        p_email_hash, 'request_received', 86400, 600, v_now
      );

    if v_cooldown.should_enqueue then
      insert into public.outbox_messages (
        logical_key, kind, request_id, to_email, subject, payload
      ) values (
        'confirm:request_received:' || p_email_hash || ':'
          || v_cooldown.cooldown_epoch::text || ':' || v_cooldown.generation::text,
        'request_confirmation',
        v_id,
        p_email,
        'INNTECH CLUB đã nhận yêu cầu ' || v_reference,
        jsonb_build_object(
          'reference', v_reference,
          'template', 'request_received',
          'cooldown', jsonb_build_object(
            'emailHash', p_email_hash,
            'template', 'request_received',
            'epoch', v_cooldown.cooldown_epoch,
            'generation', v_cooldown.generation
          )
        )
      )
      on conflict (logical_key) do nothing;
    end if;
  end if;

  v_response := jsonb_build_object(
    'id', v_id,
    'reference', v_reference,
    'receivedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  insert into public.idempotency_keys (
    scope, key_hash, request_hash, status, response, request_id, expires_at
  ) values (
    p_idem_scope,
    p_idem_key_hash,
    p_request_hash,
    'completed',
    v_response,
    v_id,
    v_now + make_interval(secs => greatest(60, least(p_idem_ttl_seconds, 604800)))
  );

  return jsonb_build_object('outcome', 'created', 'response', v_response);
end $$;

/* --------------------------------------------------- submit_application */

create or replace function public.submit_application(
  p_campaign_slug text,
  p_name text,
  p_email text,
  p_email_hash text,
  p_ip_hash text,
  p_motivation text,
  p_consent_at timestamptz,
  p_idem_scope text,
  p_idem_key_hash text,
  p_request_hash text,
  p_admin_to text,
  p_idem_ttl_seconds integer default 86400
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_campaign public.campaigns%rowtype;
  v_existing public.idempotency_keys%rowtype;
  v_retry integer;
  v_global_retry integer;
  v_application_id uuid;
  v_receipt_reference text;
  v_response jsonb;
  v_cooldown record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idem_scope || ':' || p_idem_key_hash, 0));

  delete from public.idempotency_keys
   where scope = p_idem_scope
     and key_hash = p_idem_key_hash
     and expires_at <= v_now;

  select * into v_existing
    from public.idempotency_keys
   where scope = p_idem_scope and key_hash = p_idem_key_hash;

  if found then
    if v_existing.request_hash = p_request_hash then
      return jsonb_build_object('outcome', 'replay', 'response', v_existing.response);
    end if;
    return jsonb_build_object('outcome', 'conflict');
  end if;

  select * into v_campaign
    from public.campaigns
   where slug = p_campaign_slug
   for share;

  if not found
     or v_campaign.status <> 'published'
     or v_now < v_campaign.opens_at
     or v_now >= v_campaign.closes_at then
    return jsonb_build_object('outcome', 'campaign_closed');
  end if;

  v_retry := public.consume_rate_limit('rec:ip', p_ip_hash, 60, 600);
  if v_retry is not null then
    return jsonb_build_object('outcome', 'rate_limited', 'retryAfter', v_retry);
  end if;

  v_global_retry := public.consume_rate_limit('rec:global', 'global', 300, 600);
  if v_global_retry is not null then
    return jsonb_build_object('outcome', 'rate_limited', 'retryAfter', v_global_retry);
  end if;

  insert into public.applications (
    campaign_id, name, email, motivation, consent_at
  ) values (
    v_campaign.id, p_name, p_email, p_motivation, p_consent_at
  )
  on conflict (campaign_id, email_normalized) do nothing
  returning id into v_application_id;

  v_receipt_reference := 'REC-'
    || to_char(v_now at time zone 'UTC', 'YYYYMMDD')
    || '-'
    || upper(substr(md5(random()::text || clock_timestamp()::text || gen_random_uuid()::text), 1, 8));

  insert into public.application_receipts (
    reference, campaign_id, application_id, email_hash
  ) values (
    v_receipt_reference, v_campaign.id, v_application_id, p_email_hash
  );

  /* Đơn trùng (on conflict do nothing) vẫn có receipt mới nhưng không gắn
     application_id, nên outbox (bắt buộc đúng 1 target) chỉ enqueue cho đơn mới. */
  if v_application_id is not null then
    select * into v_cooldown
      from public.claim_notification_cooldown(
        p_email_hash, 'application_receipt', 86400, 600, v_now
      );

    if v_cooldown.should_enqueue then
      insert into public.outbox_messages (
        logical_key, kind, application_id, to_email, subject, payload
      ) values (
        'confirm:application_receipt:' || p_email_hash || ':'
          || v_cooldown.cooldown_epoch::text || ':' || v_cooldown.generation::text,
        'application_confirmation',
        v_application_id,
        p_email,
        'INNTECH CLUB đã nhận đơn ' || v_receipt_reference,
        jsonb_build_object(
          'reference', v_receipt_reference,
          'campaignSlug', p_campaign_slug,
          'template', 'application_receipt',
          'cooldown', jsonb_build_object(
            'emailHash', p_email_hash,
            'template', 'application_receipt',
            'epoch', v_cooldown.cooldown_epoch,
            'generation', v_cooldown.generation
          )
        )
      )
      on conflict (logical_key) do nothing;
    end if;
  end if;

  if v_application_id is not null
     and p_admin_to is not null and btrim(p_admin_to) <> '' then
    insert into public.outbox_messages (
      logical_key, kind, application_id, to_email, subject, payload
    ) values (
      'admin-app:' || v_application_id,
      'admin_application_notify',
      v_application_id,
      btrim(p_admin_to),
      'Đơn ứng tuyển mới ' || v_receipt_reference,
      jsonb_build_object(
        'reference', v_receipt_reference,
        'campaignSlug', p_campaign_slug
      )
    )
    on conflict (logical_key) do nothing;
  end if;

  v_response := jsonb_build_object(
    'reference', v_receipt_reference,
    'receivedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  insert into public.idempotency_keys (
    scope, key_hash, request_hash, status, response, application_id, expires_at
  ) values (
    p_idem_scope,
    p_idem_key_hash,
    p_request_hash,
    'completed',
    v_response,
    v_application_id,
    v_now + make_interval(secs => greatest(60, least(p_idem_ttl_seconds, 604800)))
  );

  return jsonb_build_object('outcome', 'created', 'response', v_response);
end $$;

/* ------------------------------------------------------------ outbox */

create or replace function public.claim_outbox(
  p_limit integer,
  p_lease_seconds integer,
  p_token text
) returns setof public.outbox_messages
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 100));
  v_lease integer := greatest(30, least(coalesce(p_lease_seconds, 120), 900));
begin
  return query
  update public.outbox_messages o
     set status = 'leased',
         lease_until = v_now + make_interval(secs => v_lease),
         lease_token = p_token,
         attempts = o.attempts + 1,
         first_attempt_at = coalesce(o.first_attempt_at, v_now),
         updated_at = v_now
   where o.id in (
     select m.id
       from public.outbox_messages m
      where m.status in ('pending', 'leased')
        and m.next_attempt_at <= v_now
        and (m.status = 'pending' or m.lease_until is null or m.lease_until < v_now)
        and m.attempts < 6
      order by m.next_attempt_at
      limit v_limit
      for update skip locked
   )
  returning o.*;
end $$;

/* --------------------------------------------------------- retention */

create or replace function public.purge_retention(
  p_dry_run boolean,
  p_batch integer
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_batch integer := greatest(1, least(coalesce(p_batch, 500), 1000));
  v_counts jsonb := '{}'::jsonb;
  v_count integer := 0;
begin
  if p_dry_run then
    select count(*) into v_count from public.requests where purge_after <= v_now;
    v_counts := v_counts || jsonb_build_object('requests', v_count);

    select count(*) into v_count from public.applications where purge_after <= v_now;
    v_counts := v_counts || jsonb_build_object('applications', v_count);

    select count(*) into v_count
      from public.application_receipts
     where application_id is null
       and created_at <= v_now - interval '90 days';
    v_counts := v_counts || jsonb_build_object('receipts', v_count);

    select count(*) into v_count from public.idempotency_keys where expires_at <= v_now;
    v_counts := v_counts || jsonb_build_object('idempotency_keys', v_count);

    select count(*) into v_count from public.rate_limit_buckets where expires_at <= v_now;
    v_counts := v_counts || jsonb_build_object('rate_limit_buckets', v_count);

    select count(*) into v_count
      from public.outbox_messages
     where status in ('sent', 'failed', 'failed_uncertain')
       and updated_at <= v_now - interval '30 days';
    v_counts := v_counts || jsonb_build_object('outbox_messages', v_count);

    select count(*) into v_count
      from public.notification_cooldowns
     where last_claimed_at is not null
       and last_claimed_at <= v_now - interval '90 days';
    v_counts := v_counts || jsonb_build_object('notification_cooldowns', v_count);

    select count(*) into v_count
      from public.admin_sessions
     where (expires_at <= v_now - interval '30 days')
        or (revoked_at is not null and revoked_at <= v_now - interval '30 days');
    v_counts := v_counts || jsonb_build_object('admin_sessions', v_count);

    select count(*) into v_count
      from public.audit_events
     where created_at <= v_now - interval '365 days'
       and (actor_user_id is not null or details <> '{}'::jsonb);
    v_counts := v_counts || jsonb_build_object('audit_anonymized', v_count);

    select count(*) into v_count
      from public.retention_runs
     where started_at <= v_now - interval '180 days';
    v_counts := v_counts || jsonb_build_object('retention_runs', v_count);

    return v_counts;
  end if;

  /* FK ON DELETE SET NULL trên audit_events cần trigger cho phép null hoá target
     trong transaction retention; mọi update nội dung khác vẫn bị chặn. */
  perform set_config('app.retention', 'on', true);

  delete from public.requests
   where id in (
     select id from public.requests
      where purge_after <= v_now
      order by purge_after
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('requests', v_count);

  delete from public.applications
   where id in (
     select id from public.applications
      where purge_after <= v_now
      order by purge_after
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('applications', v_count);

  delete from public.application_receipts
   where id in (
     select id from public.application_receipts
      where application_id is null
        and created_at <= v_now - interval '90 days'
      order by created_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('receipts', v_count);

  delete from public.idempotency_keys
   where id in (
     select id from public.idempotency_keys
      where expires_at <= v_now
      order by expires_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('idempotency_keys', v_count);

  delete from public.rate_limit_buckets
   where expires_at <= v_now
     and (scope, key_hash, window_start) in (
       select scope, key_hash, window_start
         from public.rate_limit_buckets
        where expires_at <= v_now
        order by expires_at
        limit v_batch
     );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('rate_limit_buckets', v_count);

  delete from public.outbox_messages
   where id in (
     select id from public.outbox_messages
      where status in ('sent', 'failed', 'failed_uncertain')
        and updated_at <= v_now - interval '30 days'
      order by updated_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('outbox_messages', v_count);

  delete from public.notification_cooldowns
   where (email_hash, template) in (
     select email_hash, template
       from public.notification_cooldowns
      where last_claimed_at is not null
        and last_claimed_at <= v_now - interval '90 days'
      order by last_claimed_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('notification_cooldowns', v_count);

  delete from public.admin_sessions
   where id in (
     select id from public.admin_sessions
      where (expires_at <= v_now - interval '30 days')
         or (revoked_at is not null and revoked_at <= v_now - interval '30 days')
      order by expires_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('admin_sessions', v_count);

  perform set_config('app.retention', 'on', true);
  update public.audit_events
     set actor_user_id = null,
         details = '{}'::jsonb
   where id in (
     select id from public.audit_events
      where created_at <= v_now - interval '365 days'
        and (actor_user_id is not null or details <> '{}'::jsonb)
      order by created_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('audit_anonymized', v_count);

  delete from public.retention_runs
   where run_id in (
     select run_id from public.retention_runs
      where started_at <= v_now - interval '180 days'
      order by started_at
      limit v_batch
   );
  get diagnostics v_count = row_count;
  v_counts := v_counts || jsonb_build_object('retention_runs', v_count);

  return v_counts;
end $$;

create or replace function public.record_job_health(
  p_job text,
  p_success boolean,
  p_error text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.job_health (
    job, last_started_at, last_success_at, last_error, consecutive_failures, updated_at
  ) values (
    p_job,
    now(),
    case when p_success then now() else null end,
    case when p_success then null else left(coalesce(p_error, 'job_failed'), 500) end,
    case when p_success then 0 else 1 end,
    now()
  )
  on conflict (job) do update
    set last_success_at = case
          when p_success then now() else public.job_health.last_success_at
        end,
        last_error = case
          when p_success then null
          else left(coalesce(p_error, 'job_failed'), 500)
        end,
        consecutive_failures = case
          when p_success then 0
          else public.job_health.consecutive_failures + 1
        end,
        updated_at = now();
end $$;

create or replace procedure public.run_retention_job()
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_run uuid := gen_random_uuid();
  v_deadline timestamptz := clock_timestamp() + interval '60 seconds';
  v_counts jsonb;
  v_total jsonb := '{}'::jsonb;
  v_rows bigint := 0;
  v_iterations integer := 0;
  v_status public.retention_status := 'success';
  v_error text;
  v_timed_out boolean := false;
begin
  if not pg_try_advisory_xact_lock(hashtext('inntech:retention')) then
    insert into public.retention_runs (
      run_id, started_at, finished_at, mode, counts, status, error
    ) values (
      v_run, v_now, now(), 'real', '{}'::jsonb, 'partial', 'overlap'
    );
    return;
  end if;

  insert into public.retention_runs (
    run_id, started_at, mode, counts, status
  ) values (
    v_run, v_now, 'real', '{}'::jsonb, 'running'
  );

  update public.job_health
     set last_started_at = v_now, updated_at = v_now
   where job = 'retention';

  begin
    loop
      v_iterations := v_iterations + 1;
      v_counts := public.purge_retention(false, 500);

      select coalesce(jsonb_object_agg(key, total), '{}'::jsonb)
        into v_total
        from (
          select key, sum(value::bigint) as total
            from (
              select key, value from jsonb_each_text(v_total)
              union all
              select key, value from jsonb_each_text(v_counts)
            ) merged
           group by key
        ) summed;

      select coalesce(sum(value::bigint), 0)
        into v_rows
        from jsonb_each_text(v_counts);

      exit when v_rows = 0;
      exit when clock_timestamp() >= v_deadline;
      exit when v_iterations >= 100;
    end loop;

    if v_rows > 0 then
      v_timed_out := true;
      v_status := 'partial';
      v_error := 'retention_batch_budget_exhausted';
    end if;
  exception
    when others then
      v_status := 'failed';
      v_error := left(coalesce(sqlerrm, 'retention_failed'), 500);
  end;

  update public.retention_runs
     set finished_at = now(),
         counts = v_total,
         status = v_status,
         error = v_error
   where run_id = v_run;

  if v_status = 'success' then
    perform public.record_job_health('retention', true, null);
    insert into public.system_flags (key, bool_value, updated_at, updated_by)
    values ('retention_active', true, now(), 'run_retention_job')
    on conflict (key) do update
      set bool_value = true,
          updated_at = now(),
          updated_by = 'run_retention_job';
  else
    perform public.record_job_health(
      'retention',
      false,
      coalesce(v_error, case when v_timed_out then 'retention_partial' else 'retention_failed' end)
    );
  end if;
end $$;

/* ------------------------------------------------------------- reads */

create or replace function public.get_admission_state(
  p_campaign_slug text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_row public.campaigns%rowtype;
begin
  select * into v_row
    from public.campaigns
   where slug = p_campaign_slug;

  if not found then
    return jsonb_build_object(
      'slug', p_campaign_slug,
      'status', 'missing',
      'open', false,
      'timezone', 'Asia/Ho_Chi_Minh'
    );
  end if;

  return jsonb_build_object(
    'slug', v_row.slug,
    'status', v_row.status,
    'opensAt', v_row.opens_at,
    'closesAt', v_row.closes_at,
    'timezone', v_row.timezone,
    'open', (
      v_row.status = 'published'
      and v_now >= v_row.opens_at
      and v_now < v_row.closes_at
    )
  );
end $$;
