import test from "node:test";
import assert from "node:assert/strict";

import {
  assertPostOrigin,
  isOriginAllowed,
  normalizeOrigin,
} from "../../src/lib/server/api-origin";
import { ApiError } from "../../src/lib/server/api-errors";
import {
  emailRateKey,
  extractClientIp,
  hashRateKey,
  ipRateKey,
  RATE_RULES,
} from "../../src/lib/server/rate-limit";

function headers(map: Record<string, string>) {
  return { get: (name: string) => map[name.toLowerCase()] ?? null };
}

const NON_PROD = { production: false, allowedOrigins: ["https://inntech.club"] };
const PROD = { production: true, allowedOrigins: ["https://inntech.club"] };

test("rate rules: scope + limit + window đúng đặc tả", () => {
  assert.deepEqual(RATE_RULES.frmIp, {
    scope: "frm:ip",
    limit: 60,
    windowSeconds: 600,
  });
  assert.deepEqual(RATE_RULES.frmEmail, {
    scope: "frm:email",
    limit: 5,
    windowSeconds: 86_400,
  });
  assert.deepEqual(RATE_RULES.recIp, {
    scope: "rec:ip",
    limit: 60,
    windowSeconds: 600,
  });
  assert.deepEqual(RATE_RULES.recGlobal, {
    scope: "rec:global",
    limit: 300,
    windowSeconds: 600,
  });
  assert.deepEqual(RATE_RULES.adminIp, {
    scope: "admin:ip",
    limit: 10,
    windowSeconds: 900,
  });
  assert.deepEqual(RATE_RULES.adminEmail, {
    scope: "admin:email",
    limit: 5,
    windowSeconds: 900,
  });
});

test("không tin proxy: luôn 'unknown' dù có header", () => {
  const h = headers({
    "x-real-ip": "203.0.113.7",
    "x-forwarded-for": "203.0.113.7",
  });
  assert.equal(extractClientIp(h, null), "unknown");
});

test("TRUSTED_PROXY=vercel: x-real-ip hợp lệ được ưu tiên", () => {
  const h = headers({
    "x-real-ip": "203.0.113.7",
    "x-forwarded-for": "198.51.100.9",
  });
  assert.equal(extractClientIp(h, "vercel"), "203.0.113.7");
});

test("x-real-ip rác bị bỏ, fallback header đầu tiên của x-forwarded-for", () => {
  const h = headers({
    "x-real-ip": "not-an-ip",
    "x-forwarded-for": " 2001:db8::1 , 10.0.0.1",
  });
  assert.equal(extractClientIp(h, "vercel"), "2001:db8::1");
});

test("không có header hoặc toàn rác → 'unknown'", () => {
  assert.equal(extractClientIp(headers({}), "vercel"), "unknown");
  assert.equal(
    extractClientIp(headers({ "x-forwarded-for": "1.2.3.4; drop" }), "vercel"),
    "unknown",
  );
});

test("hash rate key là SHA-256 hex, ổn định và phân biệt loại key", () => {
  const hash = hashRateKey("ip:1.2.3.4");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, hashRateKey("ip:1.2.3.4"));
  assert.notEqual(hash, hashRateKey("ip:1.2.3.5"));
  assert.notEqual(ipRateKey("1.2.3.4"), emailRateKey("1.2.3.4"));
});

test("email rate key chuẩn hoá trim + lowercase", () => {
  assert.equal(
    emailRateKey("  User@Example.TEST "),
    emailRateKey("user@example.test"),
  );
  assert.notEqual(emailRateKey("a@example.test"), emailRateKey("b@example.test"));
});

test("normalizeOrigin chỉ nhận origin thuần", () => {
  assert.equal(normalizeOrigin("https://inntech.club"), "https://inntech.club");
  assert.equal(normalizeOrigin("https://inntech.club/"), "https://inntech.club");
  assert.equal(normalizeOrigin("https://inntech.club/path"), null);
  assert.equal(normalizeOrigin("https://inntech.club/?a=1"), null);
  assert.equal(normalizeOrigin("https://inntech.club/#x"), null);
  assert.equal(normalizeOrigin("https://user:pass@inntech.club"), null);
  assert.equal(normalizeOrigin("ftp://inntech.club"), null);
  assert.equal(normalizeOrigin("nonsense"), null);
  assert.equal(normalizeOrigin(""), null);
  assert.equal(normalizeOrigin(null), null);
});

test("origin allowlist exact ở production", () => {
  assert.equal(isOriginAllowed("https://inntech.club", PROD), true);
  assert.equal(isOriginAllowed("http://inntech.club", PROD), false);
  assert.equal(isOriginAllowed("https://evil.example", PROD), false);
  assert.equal(isOriginAllowed("http://localhost:3000", PROD), false);
  assert.equal(isOriginAllowed("https://sub.inntech.club", PROD), false);
});

test("dev cho phép localhost/127.0.0.1 qua http, không cho site lạ", () => {
  assert.equal(isOriginAllowed("http://localhost:3000", NON_PROD), true);
  assert.equal(isOriginAllowed("http://127.0.0.1:8080", NON_PROD), true);
  assert.equal(isOriginAllowed("http://evil.example", NON_PROD), false);
  assert.equal(isOriginAllowed("https://inntech.club", NON_PROD), true);
});

test("assertPostOrigin: thiếu Origin → 403 forbidden_origin", () => {
  assert.throws(
    () => assertPostOrigin(headers({}), NON_PROD),
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === 403 &&
      error.code === "forbidden_origin",
  );
});

test("assertPostOrigin: Origin lạ hoặc Sec-Fetch-Site cross-site → 403", () => {
  assert.throws(
    () => assertPostOrigin(headers({ origin: "https://evil.example" }), NON_PROD),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
  assert.throws(
    () =>
      assertPostOrigin(
        headers({ origin: "http://localhost:3000", "sec-fetch-site": "cross-site" }),
        NON_PROD,
      ),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
});

test("assertPostOrigin: admin login bắt buộc Sec-Fetch-Site same-origin", () => {
  assert.throws(
    () =>
      assertPostOrigin(
        headers({ origin: "http://localhost:3000" }),
        NON_PROD,
        { requireFetchSite: true },
      ),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
});

test("assertPostOrigin: origin hợp lệ + same-origin đi qua", () => {
  assert.doesNotThrow(() =>
    assertPostOrigin(
      headers({ origin: "http://localhost:3000", "sec-fetch-site": "same-origin" }),
      NON_PROD,
      { requireFetchSite: true },
    ),
  );
  assert.doesNotThrow(() =>
    assertPostOrigin(headers({ origin: "https://inntech.club" }), PROD),
  );
});
