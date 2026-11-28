import type { NextRequest } from "next/server";

import {
  assertAllowedFields,
  assertContentLength,
  assertJsonContentType,
  readJsonBody,
} from "@/lib/server/api-body";
import {
  ApiError,
  invalidRequest,
  methodNotAllowed,
  unauthorized,
} from "@/lib/server/api-errors";
import { assertPostOrigin } from "@/lib/server/api-origin";
import { emptyNoStore, jsonError, jsonNoStore } from "@/lib/server/api-response";
import {
  authenticateAdmin,
  logout,
  requireAdmin,
  requireCsrf,
  sessionTokenFrom,
} from "@/lib/server/admin-auth";
import {
  buildSessionCookies,
  clearSessionCookies,
  findSessionByToken,
} from "@/lib/server/auth-session";
import {
  getOriginPolicy,
  getSupabaseConfig,
  getTrustedProxy,
} from "@/lib/server/env";
import {
  emailRateKey,
  enforceRate,
  extractClientIp,
  ipRateKey,
  RATE_RULES,
} from "@/lib/server/rate-limit";
import { isValidEmail } from "@/lib/server/validation";

export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertJsonContentType(request.headers);
    assertPostOrigin(request.headers, getOriginPolicy(), { requireFetchSite: true });
    assertContentLength(request.headers);

    const body = await readJsonBody(request);
    assertAllowedFields(body, ["email", "password"]);

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!isValidEmail(email) || password.length < 1 || password.length > 200) {
      throw invalidRequest("Email hoặc mật khẩu không hợp lệ.");
    }

    if (!getSupabaseConfig()) {
      throw new ApiError(503, "unconfigured", "Dịch vụ máy chủ chưa được cấu hình.");
    }

    const ip = extractClientIp(request.headers, getTrustedProxy());
    await enforceRate(RATE_RULES.adminIp, ipRateKey(ip));
    await enforceRate(RATE_RULES.adminEmail, emailRateKey(email));

    const authenticated = await authenticateAdmin(email, password);
    const response = jsonNoStore({
      admin: authenticated.admin,
      csrfToken: authenticated.secrets.csrfToken,
    });

    for (const cookie of buildSessionCookies(
      authenticated.secrets.token,
      authenticated.secrets.csrfToken,
    )) {
      response.headers.append("set-cookie", cookie);
    }

    return response;
  } catch (error) {
    return jsonError(error);
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    if (!sessionTokenFrom(request.headers)) throw unauthorized();
    const context = await requireAdmin(request);
    return jsonNoStore({
      admin: {
        id: context.provider.id,
        email: context.provider.email,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: NextRequest): Promise<Response> {
  try {
    assertPostOrigin(request.headers, getOriginPolicy(), { requireFetchSite: true });

    const token = sessionTokenFrom(request.headers);
    if (!token) throw unauthorized();

    const session = await findSessionByToken(token);
    if (!session) throw unauthorized();
    requireCsrf(request, session);

    await logout(request);

    const response = emptyNoStore(204);
    for (const cookie of clearSessionCookies()) {
      response.headers.append("set-cookie", cookie);
    }
    return response;
  } catch (error) {
    return jsonError(error);
  }
}

export function PUT(): Response {
  return jsonError(methodNotAllowed("GET, POST, DELETE"));
}
