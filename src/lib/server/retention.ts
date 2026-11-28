/**
 * Retention health & triggers (Wave 3A).
 * Cron chạy mỗi phút; API fail-closed nếu lần real run thành công gần nhất >15 phút.
 */

import { ApiError, serviceUnavailable } from "@/lib/server/api-errors";
import { rpc, selectRows } from "@/lib/server/supabase-rest";

export const RETENTION_STALE_MINUTES = 15;
export const RETENTION_PURGE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * DB đặt purge_after = created_at + 90 ngày; đây là luật thuần tương ứng.
 * Giữ export dù production chưa gọi trực tiếp: unit test retention dùng hàm
 * này để khoá ranh giới 89/90/91 ngày với SQL (xem tests/unit/retention.test.ts).
 */
export function isPurgeEligible(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() >= RETENTION_PURGE_DAYS * DAY_MS;
}

export type RetentionHealth = {
  healthy: boolean;
  lastSuccessAt: string | null;
  active: boolean;
  reason: "ok" | "never_ran" | "stale" | "inactive";
};

export function assessRetentionHealth(input: {
  lastSuccessAt: string | null | undefined;
  active: boolean;
  now: Date;
}): RetentionHealth {
  const lastSuccessAt = input.lastSuccessAt ?? null;
  if (!lastSuccessAt) {
    return {
      healthy: false,
      lastSuccessAt: null,
      active: input.active,
      reason: "never_ran",
    };
  }

  const timestamp = Date.parse(lastSuccessAt);
  if (!Number.isFinite(timestamp)) {
    return {
      healthy: false,
      lastSuccessAt,
      active: input.active,
      reason: "never_ran",
    };
  }

  const staleAfter = RETENTION_STALE_MINUTES * 60 * 1000;
  if (input.now.getTime() - timestamp > staleAfter) {
    return { healthy: false, lastSuccessAt, active: input.active, reason: "stale" };
  }

  if (!input.active) {
    return { healthy: false, lastSuccessAt, active: false, reason: "inactive" };
  }

  return { healthy: true, lastSuccessAt, active: true, reason: "ok" };
}

type JobHealthRow = { job: string; last_success_at: string | null };
type FlagRow = { key: string; bool_value: boolean };

export async function loadRetentionHealth(
  now: Date = new Date(),
): Promise<RetentionHealth> {
  try {
    const [jobs, flags] = await Promise.all([
      selectRows<JobHealthRow>(
        "job_health",
        "job=eq.retention&select=job,last_success_at&limit=1",
      ),
      selectRows<FlagRow>(
        "system_flags",
        "key=eq.retention_active&select=key,bool_value&limit=1",
      ),
    ]);

    return assessRetentionHealth({
      lastSuccessAt: jobs[0]?.last_success_at ?? null,
      active: flags[0]?.bool_value === true,
      now,
    });
  } catch {
    throw serviceUnavailable();
  }
}

export async function assertRetentionHealthy(
  now: Date = new Date(),
): Promise<void> {
  const health = await loadRetentionHealth(now);
  if (!health.healthy) {
    throw new ApiError(
      503,
      "retention_unhealthy",
      "Hệ thống lưu trữ tạm thời không sẵn sàng.",
    );
  }
}

export type RetentionCounts = Record<string, number>;

export async function requestRetention(dryRun: boolean): Promise<RetentionCounts> {
  const counts = await rpc<RetentionCounts | null>("purge_retention", {
    p_dry_run: dryRun,
    p_batch: 500,
  });
  return counts ?? {};
}
