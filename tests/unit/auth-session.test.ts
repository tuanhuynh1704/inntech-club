import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSessionCookies,
  clearSessionCookies,
  csrfMatches,
  generateToken,
  hashToken,
  parseCookieHeader,
  safeEqual,
  serializeCookie,
  sessionWindows,
  SESSION_MAX_AGE_SECONDS,
} from "../../src/lib/server/auth-session";

test("token 32 bytes base64url, không trùng", () => {
  const a = generateToken();
  const b = generateToken();
  assert.equal(a.length, 43);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(a, b);
});

test("hash token là SHA-256 hex, so sánh timing-safe đúng độ dài", () => {
  const hash = hashToken("token");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(safeEqual(hash, hash), true);
  assert.equal(safeEqual(hash, hashToken("other")), false);
  assert.equal(safeEqual("a", "ab"), false);
});

test("parse cookie header xử lý nhiều cookie và percent-encoding", () => {
  const cookies = parseCookieHeader("a=1; b=hello%20world; broken; c=x=y");
  assert.equal(cookies.a, "1");
  assert.equal(cookies.b, "hello world");
  assert.equal(cookies.c, "x=y");
  assert.equal(cookies.broken, undefined);
});

test("session cookie: __Host, Secure, HttpOnly, SameSite=Lax, 8h", () => {
  const [session, csrf] = buildSessionCookies("tok", "csrf");
  assert.match(session, /^__Host-inntech_admin=tok/);
  assert.match(session, /Path=\//);
  assert.match(session, /Secure/);
  assert.match(session, /HttpOnly/);
  assert.match(session, /SameSite=Lax/);
  assert.match(session, new RegExp(`Max-Age=${SESSION_MAX_AGE_SECONDS}`));

  assert.match(csrf, /^__Host-inntech_csrf=csrf/);
  assert.match(csrf, /Secure/);
  assert.match(csrf, /SameSite=Strict/);
  assert.equal(csrf.includes("HttpOnly"), false);
});

test("clear cookie có Max-Age=0 cho cả hai cookie", () => {
  for (const cookie of clearSessionCookies()) {
    assert.match(cookie, /Max-Age=0/);
    assert.match(cookie, /Secure/);
  }
});

test("cookie serializer không cho Domain/Path lạ", () => {
  const cookie = serializeCookie("__Host-x", "v", {
    maxAge: 10,
    httpOnly: true,
    sameSite: "Strict",
  });
  assert.equal(cookie.includes("Domain="), false);
  assert.match(cookie, /Path=\//);
});

test("session windows: idle 30 phút, tuyệt đối 8 giờ", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  const windows = sessionWindows(now);
  assert.equal(
    Date.parse(windows.idleExpiresAt) - now.getTime(),
    30 * 60 * 1000,
  );
  assert.equal(
    Date.parse(windows.expiresAt) - now.getTime(),
    8 * 60 * 60 * 1000,
  );
});

test("CSRF double-submit: cookie = header và hash khớp session", () => {
  const csrfToken = "csrf-token-value";
  const session = { csrf_hash: hashToken(csrfToken) };

  assert.equal(csrfMatches(session, csrfToken, csrfToken), true);
  assert.equal(csrfMatches(session, csrfToken, "other"), false);
  assert.equal(csrfMatches(session, null, csrfToken), false);
  assert.equal(csrfMatches(session, csrfToken, null), false);
  assert.equal(csrfMatches({ csrf_hash: hashToken("different") }, csrfToken, csrfToken), false);
});
