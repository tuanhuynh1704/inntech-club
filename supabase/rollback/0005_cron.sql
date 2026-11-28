-- Rollback 0005 — bỏ lịch retention (chỉ khi pg_cron tồn tại).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('inntech-retention-every-minute');
  end if;
end $$;
