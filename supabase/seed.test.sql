-- Test-only fixture (không chạy production). Không PII, không email thật.
-- Campaign mở cố định theo Asia/Ho_Chi_Minh để test admission state.
insert into public.campaigns (slug, title, status, opens_at, closes_at, timezone)
values (
  'test-open-campaign',
  'Test campaign (fixture)',
  'published',
  '2026-01-01T00:00:00+07:00',
  '2026-12-31T23:59:59+07:00',
  'Asia/Ho_Chi_Minh'
)
on conflict (slug) do update
  set title = excluded.title,
      status = excluded.status,
      opens_at = excluded.opens_at,
      closes_at = excluded.closes_at,
      timezone = excluded.timezone;
