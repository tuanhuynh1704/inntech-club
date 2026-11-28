-- 0005 — pg_cron schedule (Wave 3A)
-- Retention chạy mỗi phút. Thiếu pg_cron thì fail rõ ràng: activation bị chặn,
-- không fallback sang chạy tay.

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception
      'pg_cron extension is required for retention scheduling — activation blocked';
  end if;
end $$;

select cron.schedule(
  'inntech-retention-every-minute',
  '* * * * *',
  'call public.run_retention_job();'
);
