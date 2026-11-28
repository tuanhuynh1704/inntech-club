/**
 * Campaign admission state (Wave 3A).
 * Open chỉ khi published và now nằm trong [opens_at, closes_at); mọi lỗi/thiếu
 * đều fail-closed. Không cache trạng thái open.
 */

import { rpc } from "@/lib/server/supabase-rest";

export type CampaignState = {
  slug: string;
  status: string;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
  timezone: string;
};

export type CampaignRow = {
  slug: string;
  status: string;
  opens_at: string;
  closes_at: string;
  timezone: string | null;
};

export function closedCampaign(slug: string, status = "missing"): CampaignState {
  return {
    slug,
    status,
    open: false,
    opensAt: null,
    closesAt: null,
    timezone: "Asia/Ho_Chi_Minh",
  };
}

export function evaluateCampaign(
  row: CampaignRow | null | undefined,
  now: Date,
): CampaignState {
  if (!row) return closedCampaign("", "missing");

  const opens = Date.parse(row.opens_at);
  const closes = Date.parse(row.closes_at);
  const open =
    row.status === "published" &&
    Number.isFinite(opens) &&
    Number.isFinite(closes) &&
    now.getTime() >= opens &&
    now.getTime() < closes;

  return {
    slug: row.slug,
    status: row.status,
    open,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    timezone: row.timezone ?? "Asia/Ho_Chi_Minh",
  };
}

type AdmissionResponse = {
  slug?: unknown;
  status?: unknown;
  open?: unknown;
  opensAt?: unknown;
  closesAt?: unknown;
  timezone?: unknown;
};

/** RPC get_admission_state; lỗi/thiếu → closed (fail-safe cho UI/API). */
export async function getCampaignState(slug: string): Promise<CampaignState> {
  let payload: AdmissionResponse | null = null;
  try {
    payload = await rpc<AdmissionResponse | null>("get_admission_state", {
      p_campaign_slug: slug,
    });
  } catch {
    return closedCampaign(slug, "error");
  }

  if (!payload || typeof payload !== "object") {
    return closedCampaign(slug, "missing");
  }

  return {
    slug: typeof payload.slug === "string" ? payload.slug : slug,
    status: typeof payload.status === "string" ? payload.status : "missing",
    open: payload.open === true,
    opensAt: typeof payload.opensAt === "string" ? payload.opensAt : null,
    closesAt: typeof payload.closesAt === "string" ? payload.closesAt : null,
    timezone:
      typeof payload.timezone === "string" ? payload.timezone : "Asia/Ho_Chi_Minh",
  };
}
