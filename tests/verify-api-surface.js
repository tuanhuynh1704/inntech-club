/**
 * Static verification for the Wave 3A server surface (read-only).
 *
 * Guards:
 *  1. API allowlist is exact: disk route handlers, proxy allowlist and the
 *     documented surface match; unknown /api paths stay a JSON 404; no CORS.
 *  2. Route-handler hygiene: nodejs runtime, no-store envelope, no logging,
 *     no process.env reads in handlers.
 *  3. Secret isolation: service key / Resend / cron secret only read in
 *     src/lib/server/env.ts; no NEXT_PUBLIC_ leak; no key literals.
 *  4. Client boundary: "use client" files never import src/lib/server; those
 *     modules never import UI code and contain no "use client".
 *  5. Admin API: session cookie auth, CSRF double-submit, optimistic version,
 *     audit trail, explicit delete confirmation.
 *  6. Public intake: origin + idempotency + size + validation + rate keys +
 *     retention gate before any write; no public list; no returned ids.
 *  7. Internal jobs: Bearer CRON_SECRET, outbox lease/fencing/cutoff, retention
 *     dry-run.
 *  8. SQL: 5 migrations + rollbacks + test seed, 14 RLS tables, SECURITY
 *     DEFINER with pinned search_path, advisory locks, pg_cron schedule.
 *  9. Wiring: vercel.json cron target, package.json test/verify entries.
 *
 * Run: node tests/verify-api-surface.js
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const API_DIR = path.join(SRC, "app", "api");
const SERVER_DIR = path.join(SRC, "lib", "server");
const SUPABASE_DIR = path.join(ROOT, "supabase");

const problems = [];
const info = [];
const warn = (msg) => problems.push(msg);
const ok = (msg) => info.push(msg);

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, "/");

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const codeFiles = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f));

/* --------------------------------------------------- 0. required modules */

const SERVER_MODULES = [
  "env.ts",
  "supabase-rest.ts",
  "auth-session.ts",
  "admin-auth.ts",
  "api-errors.ts",
  "api-body.ts",
  "api-origin.ts",
  "api-response.ts",
  "idempotency.ts",
  "validation.ts",
  "rate-limit.ts",
  "campaigns.ts",
  "resend.ts",
  "outbox.ts",
  "retention.ts",
  "audit.ts",
  "admin-records.ts",
];
const missingModules = SERVER_MODULES.filter(
  (name) => !fs.existsSync(path.join(SERVER_DIR, name)),
);
if (missingModules.length) {
  warn(`[lib] missing server modules: ${missingModules.join(", ")}`);
} else {
  ok(`[lib] ${SERVER_MODULES.length} server-only modules present`);
}

/* --------------------------------------------- 1. exact API allowlist */

const EXPECTED_ROUTES = [
  "/api/applications",
  "/api/requests",
  "/api/admin/session",
  "/api/admin/requests",
  "/api/admin/requests/[id]",
  "/api/admin/applications",
  "/api/admin/applications/[id]",
  "/api/internal/outbox/run",
  "/api/internal/retention",
];
const DETAIL_ROUTES = new Set([
  "/api/admin/requests/[id]",
  "/api/admin/applications/[id]",
]);

const apiPageFiles = walk(API_DIR).filter((f) => path.basename(f) === "page.tsx");
if (apiPageFiles.length) {
  warn(
    `[api] page.tsx under src/app/api: ${apiPageFiles.map(rel).join(", ")} (API stays JSON only)`,
  );
} else {
  ok("[api] no page.tsx under src/app/api (JSON only)");
}

const routeFiles = walk(API_DIR).filter((f) => path.basename(f) === "route.ts");
const diskRoutes = routeFiles
  .map((f) => "/" + path.relative(SRC, f).replace(/\\/g, "/"))
  .map((p) => p.replace(/^\/app/, "").replace(/\/route\.ts$/, ""))
  .sort();

const expectedSorted = [...EXPECTED_ROUTES].sort();
const unexpectedRoutes = diskRoutes.filter((r) => !EXPECTED_ROUTES.includes(r));
const missingRoutes = EXPECTED_ROUTES.filter((r) => !diskRoutes.includes(r));
if (unexpectedRoutes.length) {
  warn(`[api] unexpected route handlers: ${unexpectedRoutes.join(", ")}`);
}
if (missingRoutes.length) {
  warn(`[api] missing route handlers: ${missingRoutes.join(", ")}`);
}
if (!unexpectedRoutes.length && !missingRoutes.length) {
  ok(`[api] route handlers match the exact allowlist (${diskRoutes.length})`);
  if (JSON.stringify(diskRoutes) !== JSON.stringify(expectedSorted)) {
    warn("[api] route list differs from expectation after sorting");
  }
}

const proxySrc = read(path.join(SRC, "proxy.ts"));
const proxyBlock = proxySrc.match(/const API_ROUTES = new Set\(\[([\s\S]*?)\]\);/);
if (!proxyBlock) {
  warn("[proxy] API_ROUTES allowlist not found in src/proxy.ts");
} else {
  const proxyRoutes = [...proxyBlock[1].matchAll(/"(\/api\/[^"]+)"/g)]
    .map((m) => m[1])
    .sort();
  const expectedPublic = EXPECTED_ROUTES.filter((r) => !DETAIL_ROUTES.has(r)).sort();
  const extra = proxyRoutes.filter((r) => !expectedPublic.includes(r));
  const missing = expectedPublic.filter((r) => !proxyRoutes.includes(r));
  if (extra.length || missing.length) {
    warn(
      `[proxy] API allowlist mismatch (extra: ${extra.join(", ") || "-"}; missing: ${
        missing.join(", ") || "-"
      })`,
    );
  } else {
    ok(`[proxy] exact-path allowlist matches (${proxyRoutes.length} routes)`);
  }
}

const detailLiteral = proxySrc.match(/const API_DETAIL_ROUTE\s*=\s*(\/\^[\s\S]*?\/);/);
if (!detailLiteral) {
  warn("[proxy] API_DETAIL_ROUTE regex not found");
} else {
  const literal = detailLiteral[1];
  if (!literal.startsWith("/^") || !literal.endsWith("$/")) {
    warn("[proxy] API_DETAIL_ROUTE must be anchored with ^ and $");
  }
  if (!literal.includes("(?:requests|applications)")) {
    warn("[proxy] API_DETAIL_ROUTE must only cover requests|applications");
  }
  let detailRe = null;
  try {
    detailRe = new RegExp(literal.slice(1, -1));
  } catch {
    warn("[proxy] API_DETAIL_ROUTE is not a parseable regex");
  }
  if (detailRe) {
    const uuid = "123e4567-e89b-42d3-a456-426614174000";
    const samples = [
      [`/api/admin/requests/${uuid}`, true],
      [`/api/admin/applications/${uuid}`, true],
      ["/api/admin/requests/123", false],
      [`/api/admin/requests/${uuid}/extra`, false],
      [`/api/admin/requests/${uuid}?x=1`, false],
      ["/api/admin/outbox/123e4567-e89b-42d3-a456-426614174000", false],
      ["/api/admin/requests/123E4567-E89B-42D3-A456-426614174000", true],
    ];
    for (const [value, expected] of samples) {
      if (detailRe.test(value) !== expected) {
        warn(`[proxy] API_DETAIL_ROUTE ${expected ? "must" : "must not"} match ${value}`);
      }
    }
  }
}

if (
  !/function api404\(\)[\s\S]*?not_found[\s\S]*?no-store/.test(proxySrc) &&
  !/api404[\s\S]*?not_found/.test(proxySrc)
) {
  warn("[proxy] unknown /api path must return JSON not_found with no-store");
}
if (!/pathname\s*===\s*"\/api"\s*\|\|\s*pathname\.startsWith\("\/api\/"\)/.test(proxySrc)) {
  warn("[proxy] /api branch not found before the HTML gate");
}
if (proxySrc.includes("/api/") && /HTML_ROUTES[\s\S]{0,400}\/api\//.test(proxySrc)) {
  warn("[proxy] /api must not be part of HTML_ROUTES");
}

/* Wave 3B: /admin allowlist chính xác, không mở rộng route public. */
const adminSet = proxySrc.match(/const ADMIN_HTML_ROUTES = new Set\(\[([\s\S]*?)\]\);/);
const expectedAdmin = ["/admin", "/admin/login", "/admin/requests", "/admin/applications"];
if (!adminSet) {
  warn("[admin] proxy missing ADMIN_HTML_ROUTES exact allowlist");
} else {
  const actual = [...adminSet[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  if (actual.join("|") !== [...expectedAdmin].sort().join("|")) {
    warn(`[admin] ADMIN_HTML_ROUTES mismatch (${actual.join(", ")})`);
  } else {
    ok("[admin] proxy allowlist exposes exactly 4 /admin HTML routes");
  }
}
if (
  !/ADMIN_HTML_ROUTES\.has\(pathname\)[\s\S]{0,120}applyNoIndex\(NextResponse\.next\(\), true\)/.test(
    proxySrc,
  )
) {
  warn("[admin] admin HTML routes must always be noindex");
}
if (
  !/pathname\.startsWith\("\/admin\/"\)[\s\S]{0,120}html404\(request, true\)/.test(
    proxySrc,
  )
) {
  warn("[admin] unknown /admin/* paths must fall through to html404");
}

const adminPages = [
  ["src/app/admin/page.tsx", true],
  ["src/app/admin/login/page.tsx", false],
  ["src/app/admin/requests/page.tsx", false],
  ["src/app/admin/applications/page.tsx", false],
];
for (const [file, isRedirect] of adminPages) {
  const pagePath = path.join(ROOT, file);
  if (!fs.existsSync(pagePath)) {
    warn(`[admin] missing page ${file}`);
    continue;
  }
  const pageSrc = read(pagePath);
  if (!/export\s+const\s+metadata/.test(pageSrc)) {
    warn(`[admin] ${file} must export static metadata`);
  }
  if (isRedirect && !/redirect\(\s*"\/admin\/login"\s*\)/.test(pageSrc)) {
    warn(`[admin] ${file} must redirect to /admin/login`);
  }
  if (/data-reveal|ScrollReveal/.test(pageSrc)) {
    warn(`[admin] ${file} must stay animation-free`);
  }
}

const adminMetaFile = path.join(SRC, "app", "admin", "metadata.ts");
if (!fs.existsSync(adminMetaFile)) {
  warn("[admin] missing admin metadata helper");
} else {
  const metaSrc = read(adminMetaFile);
  if (!/index:\s*false/.test(metaSrc) || !/follow:\s*false/.test(metaSrc)) {
    warn("[admin] admin metadata must set robots index:false, follow:false");
  }
}

const adminClientFiles = walk(path.join(SRC, "components", "admin")).filter(
  (f) => /\.(ts|tsx)$/.test(f),
);
for (const file of adminClientFiles) {
  const src = read(file);
  if (/@\/lib\/server/.test(src)) {
    warn(`[admin] ${rel(file)} must not import server-only modules`);
  }
  if (/SUPABASE_SERVICE_ROLE_KEY|RESEND_API_KEY|CRON_SECRET/.test(src)) {
    warn(`[admin] ${rel(file)} references a server secret name`);
  }
  if (/data-reveal/.test(src)) {
    warn(`[admin] ${rel(file)} must stay animation-free`);
  }
}

const corsHits = codeFiles.filter((f) =>
  /access-control-allow-origin/i.test(read(f)),
);
if (corsHits.length) {
  warn(`[cors] CORS headers must not be set (${corsHits.map(rel).join(", ")})`);
} else {
  ok("[cors] no access-control-allow-origin anywhere in src");
}

/* ------------------------------------------- 2. route handler hygiene */

for (const file of routeFiles) {
  const src = read(file);
  const name = rel(file);
  if (
    /export const (runtime|dynamic|revalidate|fetchCache|preferredRegion)\b/.test(src)
  ) {
    warn(
      `[api] ${name}: route segment config is incompatible with nextConfig.cacheComponents (nodejs is the default)`,
    );
  }
  if (!/catch \(error\)[\s\S]{0,120}jsonError\(error\)/.test(src)) {
    warn(`[api] ${name}: errors must go through jsonError(error)`);
  }
  if (/console\.(log|error|warn|info|debug)\s*\(/.test(src)) {
    warn(`[api] ${name}: console output is not allowed (PII/secret risk)`);
  }
  if (/useSearchParams\s*\(/.test(src)) {
    warn(`[api] ${name}: useSearchParams used in a server route`);
  }
  if (/NEXT_PUBLIC_/.test(src)) {
    warn(`[api] ${name}: NEXT_PUBLIC_ reference would leak to the client`);
  }
  if (/process\.env\./.test(src)) {
    warn(`[api] ${name}: read env through src/lib/server/env.ts, not process.env`);
  }
  if (!/methodNotAllowed|jsonNoStore|emptyNoStore/.test(src)) {
    warn(`[api] ${name}: no no-store/405 helpers used`);
  }
  if (!/export (async )?function (GET|POST|PATCH|DELETE|PUT|HEAD|OPTIONS)/.test(src)) {
    warn(`[api] ${name}: no exported HTTP method`);
  }
}
ok(`[api] ${routeFiles.length} route handlers checked (no segment config, envelope, no logging)`);

const responseSrc = read(path.join(SERVER_DIR, "api-response.ts"));
if (!/cache-control"\s*:\s*"no-store"/.test(responseSrc)) {
  warn("[api] api-response.ts must set cache-control: no-store on every response");
} else {
  ok("[api] api-response.ts forces cache-control: no-store");
}

/* --------------------------------------------- 3. secret isolation */

const secretOnlyInEnv = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_ANON_KEY",
  "RESEND_API_KEY",
  "ADMIN_NOTIFY_TO",
  "CRON_SECRET",
];
for (const name of secretOnlyInEnv) {
  const readers = codeFiles.filter((f) =>
    new RegExp(`process\\.env(?:\\[|\\."?)${name}`).test(read(f)) ||
    read(f).includes(`process.env.${name}`),
  );
  const outside = readers.filter((f) => rel(f) !== "src/lib/server/env.ts");
  if (outside.length) {
    warn(`[env] ${name} read outside src/lib/server/env.ts: ${outside.map(rel).join(", ")}`);
  }
}
ok("[env] secrets are read only in src/lib/server/env.ts (lazy, no module-load throw)");

const publicLeaks = codeFiles.filter((f) => read(f).includes("NEXT_PUBLIC_"));
if (publicLeaks.length) {
  warn(`[env] NEXT_PUBLIC_ used in ${publicLeaks.map(rel).join(", ")}`);
} else {
  ok("[env] no NEXT_PUBLIC_ anywhere in src");
}

const secretish = /(eyJ[A-Za-z0-9_-]{10,}\.|re_[A-Za-z0-9]{12,}|sk_live_[A-Za-z0-9]{8,})/;
const secretFiles = [
  ...codeFiles,
  ...walk(path.join(SUPABASE_DIR, "migrations")),
  ...walk(path.join(SUPABASE_DIR, "rollback")),
  path.join(SUPABASE_DIR, "seed.test.sql"),
  path.join(ROOT, "vercel.json"),
].filter((f) => fs.existsSync(f) && secretish.test(read(f)));
if (secretFiles.length) {
  warn(`[secret] key-like literal found in ${secretFiles.map(rel).join(", ")}`);
} else {
  ok("[secret] no API key / JWT literals in src, SQL or vercel.json");
}

if (!/const read = \(name: string\)[\s\S]*?process\.env\[name\]/.test(read(path.join(SERVER_DIR, "env.ts")))) {
  warn("[env] env.ts must read values lazily via process.env[name]");
}
if (/throw new Error\(/.test(read(path.join(SERVER_DIR, "env.ts")))) {
  warn("[env] env.ts must not throw (build must pass without env)");
} else {
  ok("[env] env.ts never throws at module load");
}

/* ------------------------------------------- 4. client/server boundary */

function hasUseClient(file) {
  const src = read(file);
  const head = src.slice(0, 400);
  return /^\s*(?:\/\*[\s\S]*?\*\/\s*|"use [^"]+"[;\s]*)*"use client"/.test(head) ||
    /^"use client";?/m.test(head);
}

const clientFiles = codeFiles.filter(hasUseClient);
const clientLeaks = clientFiles.filter((f) => /@\/lib\/server/.test(read(f)));
if (clientLeaks.length) {
  warn(
    `[boundary] client component imports server libs: ${clientLeaks.map(rel).join(", ")}`,
  );
} else {
  ok(`[boundary] ${clientFiles.length} client components import no @/lib/server module`);
}

const componentLeaks = walk(path.join(SRC, "components"))
  .filter((f) => /\.(ts|tsx)$/.test(f))
  .filter((f) => /@\/lib\/server/.test(read(f)));
if (componentLeaks.length) {
  warn(`[boundary] src/components imports server libs: ${componentLeaks.map(rel).join(", ")}`);
} else {
  ok("[boundary] src/components never reaches server-only code");
}

const serverImporters = codeFiles.filter((f) => /@\/lib\/server/.test(read(f)));
const badImporters = serverImporters.filter((f) => {
  const name = rel(f);
  if (name.startsWith("src/app/api/") || name.startsWith("src/lib/server/")) {
    return false;
  }
  /* Wave 3B: server components/pages under src/app may read server libs.
     Files with "use client" stay forbidden (also covered by clientLeaks). */
  if (name.startsWith("src/app/") && !/^\s*"use client"/.test(read(f))) {
    return false;
  }
  return true;
});
if (badImporters.length) {
  warn(
    `[boundary] @/lib/server imported outside routes/server libs: ${badImporters.map(rel).join(", ")}`,
  );
} else {
  const appServerImporters = serverImporters.filter((f) =>
    rel(f).startsWith("src/app/"),
  );
  ok(
    `[boundary] @/lib/server only imported by ${routeFiles.length} route handlers, ${appServerImporters.length} app server component(s) and server libs`,
  );
}

const serverClientDirective = walk(SERVER_DIR).filter(
  (f) => /\.ts$/.test(f) && /^"use client"/m.test(read(f).slice(0, 200)),
);
if (serverClientDirective.length) {
  warn(`[boundary] "use client" inside src/lib/server: ${serverClientDirective.map(rel).join(", ")}`);
} else {
  ok("[boundary] no \"use client\" inside src/lib/server");
}

const serverUI = walk(SERVER_DIR).filter((f) => /@\/components|from "react"/.test(read(f)));
if (serverUI.length) {
  warn(`[boundary] server libs must stay UI-free: ${serverUI.map(rel).join(", ")}`);
} else {
  ok("[boundary] server libs import no React/UI components");
}

/* -------------------------------------------------- 5. admin auth API */

const adminDir = path.join(API_DIR, "admin");
const adminRouteFiles = walk(adminDir).filter((f) => path.basename(f) === "route.ts");

const sessionFile = path.join(adminDir, "session", "route.ts");
const sessionSrc = read(sessionFile);
for (const needle of [
  "authenticateAdmin",
  "requireAdmin",
  "requireCsrf",
  "buildSessionCookies",
  "clearSessionCookies",
  "getSupabaseConfig",
]) {
  if (!sessionSrc.includes(needle)) {
    warn(`[admin] session route missing ${needle}`);
  }
}
if ((sessionSrc.match(/requireFetchSite:\s*true/g) || []).length < 2) {
  warn("[admin] session route must require Sec-Fetch-Site for POST and DELETE");
}
if (!/requireCsrf\(request, session\)/.test(sessionSrc)) {
  warn("[admin] session DELETE must verify CSRF against the stored hash");
}
if (/csrf_hash|token_hash|password/.test(
  sessionSrc.slice(sessionSrc.indexOf("jsonNoStore("), sessionSrc.indexOf("jsonNoStore(") + 200),
)) {
  warn("[admin] session POST response must expose only admin + csrfToken");
}
if (!/sessionTokenFrom\(request\.headers\)[\s\S]{0,120}requireAdmin\(request\)/.test(sessionSrc)) {
  warn("[admin] session GET must require the session cookie before requireAdmin");
}
ok("[admin] session route: login/logout + cookie rotation + CSRF verified");

const adminAuthSrc = read(path.join(SERVER_DIR, "admin-auth.ts"));
if (!/export async function authenticateAdmin/.test(adminAuthSrc)) {
  warn("[admin] admin-auth.ts missing authenticateAdmin");
}
if (!/revokeAllSessions/.test(adminAuthSrc)) {
  warn("[admin] admin-auth.ts must revoke all sessions on epoch/ban mismatch");
}
if (!/export async function requireAdmin/.test(adminAuthSrc)) {
  warn("[admin] admin-auth.ts missing requireAdmin");
}
if (!/export function requireCsrf/.test(adminAuthSrc)) {
  warn("[admin] admin-auth.ts missing requireCsrf");
}

const envSrcForCookie = read(path.join(SERVER_DIR, "env.ts"));
if (!/"__Host-inntech_admin"/.test(envSrcForCookie) || !/"__Host-inntech_csrf"/.test(envSrcForCookie)) {
  warn("[admin] cookie names must stay __Host-inntech_admin / __Host-inntech_csrf");
}

for (const file of adminRouteFiles) {
  const src = read(file);
  const name = rel(file);
  const isSession = name.endsWith("admin/session/route.ts");
  const isDetail = name.endsWith("/[id]/route.ts");

  if (!isSession && !src.includes("requireAdmin(")) {
    warn(`[admin] ${name}: missing requireAdmin`);
  }
  if (isDetail) {
    for (const needle of ["requireAdmin", "requireCsrf", "assertPostOrigin", "recordAudit"]) {
      if (!src.includes(needle)) warn(`[admin] ${name}: missing ${needle}`);
    }
    if (!/version=eq\.\$\{expectedVersion\}/.test(src)) {
      warn(`[admin] ${name}: update must filter on version=expectedVersion (optimistic lock)`);
    }
    for (const code of ["stale_version", "invalid_transition"]) {
      if (!src.includes(code)) warn(`[admin] ${name}: missing ${code} handling`);
    }
    if (!/body\.confirm\s*!==\s*"DELETE"/.test(src)) {
      warn(`[admin] ${name}: destructive DELETE needs {"confirm":"DELETE"}`);
    }
    if (!/application\.(status_changed|deleted)|request\.(status_changed|deleted)/.test(src)) {
      warn(`[admin] ${name}: missing audit action`);
    }
  }
}
if (adminRouteFiles.length !== 5) {
  warn(`[admin] expected 5 admin route handlers (session + 2 collections + 2 details), got ${adminRouteFiles.length}`);
} else {
  ok("[admin] 5 admin handlers: auth required, CSRF + audit + optimistic version on mutations");
}

/* --------------------------------------------------- 6. public intake */

const requestsSrc = read(path.join(API_DIR, "requests", "route.ts"));
const applicationsSrc = read(path.join(API_DIR, "applications", "route.ts"));

const intakeShared = [
  "assertJsonContentType",
  "assertPostOrigin",
  "assertContentLength",
  "readJsonBody",
  "assertAllowedFields",
  "isValidIdempotencyKey",
  "hashIdempotencyKey",
  "probeIdempotency",
  "getSupabaseConfig",
  "getResendConfig",
  "getAdminNotifyTo",
  "assertRetentionHealthy",
  "methodNotAllowed(\"POST\")",
];
for (const [name, src] of [
  ["/api/requests", requestsSrc],
  ["/api/applications", applicationsSrc],
]) {
  for (const needle of intakeShared) {
    if (!src.includes(needle)) warn(`[intake] ${name}: missing ${needle}`);
  }
  if (!/Idempotency-Key/.test(src)) warn(`[intake] ${name}: must require Idempotency-Key`);
  if (!/p_idem_key_hash/.test(src)) warn(`[intake] ${name}: must persist idempotency hash`);
  if (!/p_ip_hash/.test(src) || !/p_email_hash/.test(src)) {
    warn(`[intake] ${name}: must pass ip + email rate keys`);
  }
  if (/selectRows|updateRows|deleteRows/.test(src)) {
    warn(`[intake] ${name}: public route must not expose list/mutation helpers`);
  }
  if (/jsonNoStore\([^)]*201/.test(src) && !/outcome === "created"/.test(src)) {
    warn(`[intake] ${name}: 201 must only follow the created outcome`);
  }
  if (/success\s*:\s*true/.test(src)) {
    warn(`[intake] ${name}: fabricated success flag`);
  }
}

for (const needle of [
  "submit_request",
  "p_spam",
  "isConsentGiven",
  "validateRequestPayload",
  "FORM_FIELDS",
]) {
  if (!requestsSrc.includes(needle)) warn(`[intake] /api/requests: missing ${needle}`);
}
for (const needle of ["submit_application", "campaign_closed", "getCampaignState", "validateApplicationPayload"]) {
  if (!applicationsSrc.includes(needle)) warn(`[intake] /api/applications: missing ${needle}`);
}
if (!/return \{ reference: response\.reference, receivedAt: response\.receivedAt \}/.test(applicationsSrc)) {
  warn("[intake] /api/applications: response must be narrowed to reference + receivedAt");
}
if (/application_id|applicationId/.test(applicationsSrc)) {
  warn("[intake] /api/applications: application id must never be returned");
}
if (!/const scope = "rec"/.test(applicationsSrc)) {
  warn("[intake] /api/applications: idempotency scope must be rec");
}
if (!/const scope = `frm:\$\{kind\}`/.test(requestsSrc)) {
  warn("[intake] /api/requests: idempotency scope must be frm:<kind>");
}
ok("[intake] both public POST routes: origin → idempotency → size → consent → validation → DB");

const bodySrc = read(path.join(SERVER_DIR, "api-body.ts"));
if (!/MAX_BODY_BYTES\s*=\s*32\s*\*\s*1024/.test(bodySrc)) {
  warn("[body] MAX_BODY_BYTES must stay 32 KiB");
}
if (!/fatal:\s*true/.test(bodySrc)) {
  warn("[body] UTF-8 decoding must be fatal (no replacement chars)");
}
if (!/415/.test(bodySrc) || !/413/.test(bodySrc)) {
  warn("[body] content-type 415 and content-length 413 required");
} else {
  ok("[body] 32 KiB cap, fatal UTF-8, 415/413 enforced");
}

/* -------------------------------------------------- 7. internal jobs */

const cronRoutes = [
  path.join(API_DIR, "internal", "outbox", "run", "route.ts"),
  path.join(API_DIR, "internal", "retention", "route.ts"),
];
for (const file of cronRoutes) {
  const src = read(file);
  const name = rel(file);
  for (const needle of ["getCronSecret", "safeEqual", "authorization", "methodNotAllowed(\"GET\")"]) {
    if (!src.includes(needle)) warn(`[internal] ${name}: missing ${needle}`);
  }
  if (!/Bearer /.test(src)) warn(`[internal] ${name}: must parse Bearer token`);
  if (!/getSupabaseConfig/.test(src)) warn(`[internal] ${name}: must fail unconfigured without Supabase`);
}
const outboxRouteSrc = read(cronRoutes[0]);
if (!/processOutbox/.test(outboxRouteSrc)) warn("[internal] outbox route must call processOutbox");
const retentionRouteSrc = read(cronRoutes[1]);
if (!/requestRetention\(dryRun\)/.test(retentionRouteSrc)) {
  warn("[internal] retention route must call requestRetention(dryRun)");
}
ok("[internal] outbox + retention jobs require Bearer CRON_SECRET");

const outboxSrc = read(path.join(SERVER_DIR, "outbox.ts"));
for (const needle of [
  "claim_outbox",
  "lease_token",
  "failed_uncertain",
  "send_cutoff_24h",
  "MAX_ATTEMPTS = 6",
  "lease_token=eq.",
]) {
  if (!outboxSrc.includes(needle)) warn(`[outbox] missing ${needle}`);
}
if (!/setInterval\(/.test(outboxSrc) || !/clearInterval\(/.test(outboxSrc)) {
  warn("[outbox] heartbeat interval must be cleared in finally");
}
const resendSrc = read(path.join(SERVER_DIR, "resend.ts"));
for (const needle of [
  "https://api.resend.com/emails",
  "idempotency-key",
  "AbortController",
  "authorization",
]) {
  if (!resendSrc.toLowerCase().includes(needle.toLowerCase())) {
    warn(`[resend] missing ${needle}`);
  }
}
if (/console\./.test(resendSrc)) warn("[resend] must not log API responses");
ok("[outbox] lease + fencing token + 24h cutoff; [resend] idempotent server-side send");

/* --------------------------------------------------------- 8. SQL */

const MIGRATIONS = [
  "0001_extensions_enums.sql",
  "0002_tables.sql",
  "0003_functions.sql",
  "0004_rls_grants.sql",
  "0005_cron.sql",
];
const ROLLBACKS = MIGRATIONS.map((n) => path.join(SUPABASE_DIR, "rollback", n));
const missingSql = [
  ...MIGRATIONS.map((n) => path.join(SUPABASE_DIR, "migrations", n)),
  ...ROLLBACKS,
  path.join(SUPABASE_DIR, "seed.test.sql"),
].filter((f) => !fs.existsSync(f));
if (missingSql.length) {
  warn(`[sql] missing files: ${missingSql.map(rel).join(", ")}`);
} else {
  ok("[sql] 5 migrations + 5 rollbacks + seed.test.sql present");
}
if (fs.existsSync(path.join(SUPABASE_DIR, "config.toml"))) {
  warn("[sql] supabase/config.toml must not be added");
} else {
  ok("[sql] no supabase/config.toml");
}

const migrationSrc = MIGRATIONS.map((n) =>
  read(path.join(SUPABASE_DIR, "migrations", n)),
).join("\n");
const allSql = migrationSrc + "\n" + read(path.join(SUPABASE_DIR, "seed.test.sql"));

const ENUMS = [
  "request_kind",
  "request_status",
  "application_status",
  "campaign_status",
  "outbox_status",
  "retention_mode",
  "retention_status",
];
const missingEnums = ENUMS.filter(
  (name) => !new RegExp(`create type public\\.${name}`, "i").test(migrationSrc),
);
if (missingEnums.length) warn(`[sql] missing enums: ${missingEnums.join(", ")}`);
else ok(`[sql] ${ENUMS.length} enums defined`);

const TABLES = [
  "campaigns",
  "requests",
  "applications",
  "application_receipts",
  "idempotency_keys",
  "rate_limit_buckets",
  "outbox_messages",
  "notification_cooldowns",
  "admin_users",
  "admin_sessions",
  "audit_events",
  "job_health",
  "retention_runs",
  "system_flags",
];
const missingTables = TABLES.filter(
  (name) => !new RegExp(`create table if not exists public\\.${name}`, "i").test(migrationSrc),
);
if (missingTables.length) warn(`[sql] missing tables: ${missingTables.join(", ")}`);
else ok(`[sql] ${TABLES.length} tables created idempotently`);

const rlsBlock = read(path.join(SUPABASE_DIR, "migrations", "0004_rls_grants.sql"));
const rlsTables = [...rlsBlock.matchAll(/alter table public\.([a-z_]+)\s+enable row level security/gi)].map(
  (m) => m[1],
);
const missingRls = TABLES.filter((t) => !rlsTables.includes(t));
if (missingRls.length) warn(`[sql] tables without RLS: ${missingRls.join(", ")}`);
else ok(`[sql] RLS enabled on all ${TABLES.length} tables`);
if (!/revoke all/i.test(rlsBlock)) warn("[sql] 0004 must revoke all from public roles");
if (!/to service_role/i.test(rlsBlock)) warn("[sql] 0004 must grant service_role access");
if (/\bto anon\b|\bto authenticated\b/i.test(rlsBlock.replace(/revoke[\s\S]*?;/gi, ""))) {
  warn("[sql] 0004 must not grant to anon/authenticated");
}

const functionsSrc = read(path.join(SUPABASE_DIR, "migrations", "0003_functions.sql"));
const FUNCTIONS = [
  "consume_rate_limit",
  "claim_notification_cooldown",
  "submit_request",
  "submit_application",
  "claim_outbox",
  "purge_retention",
  "record_job_health",
  "run_retention_job",
  "get_admission_state",
];
const missingFunctions = FUNCTIONS.filter(
  (name) => !new RegExp(`(?:function|procedure) public\\.${name}\\b`, "i").test(functionsSrc),
);
if (missingFunctions.length) warn(`[sql] missing functions: ${missingFunctions.join(", ")}`);
else ok(`[sql] ${FUNCTIONS.length} SECURITY DEFINER functions/procedure present`);

/* Chỉ đếm dòng khai báo (bỏ comment đầu file) để không lệch với search_path. */
const definerCount = (functionsSrc.match(/^\s*security definer/gim) || []).length;
const pinnedCount = (functionsSrc.match(/set search_path = public, pg_temp/gi) || []).length;
if (definerCount === 0) warn("[sql] no SECURITY DEFINER function found");
else if (definerCount !== pinnedCount) {
  warn(`[sql] ${definerCount} SECURITY DEFINER vs ${pinnedCount} pinned search_path (must match)`);
} else {
  ok(`[sql] all ${definerCount} SECURITY DEFINER routines pin search_path`);
}

for (const needle of [
  "pg_advisory_xact_lock",
  "for update skip locked",
]) {
  if (!functionsSrc.toLowerCase().includes(needle)) warn(`[sql] functions missing ${needle}`);
}
if (!migrationSrc.toLowerCase().includes("num_nonnulls")) {
  warn("[sql] single-target checks must use num_nonnulls");
}
if (!migrationSrc.toLowerCase().includes("on conflict")) {
  warn("[sql] idempotent inserts must use on conflict");
}
if (!/app\.retention/.test(functionsSrc)) warn("[sql] retention bypass flag app.retention missing");
if (!/invalid_transition/.test(functionsSrc)) warn("[sql] transition guard trigger missing");

for (const needle of [
  "tg_normalize_email",
  "tg_set_purge_after",
  "interval '90 days'",
  "tg_bump_version",
  "tg_set_updated_at",
]) {
  if (!migrationSrc.includes(needle)) warn(`[sql] migrations missing ${needle}`);
}

const cronSrc = read(path.join(SUPABASE_DIR, "migrations", "0005_cron.sql"));
if (!/raise exception/i.test(cronSrc)) warn("[sql] 0005 must block activation without pg_cron");
if (!/cron\.schedule\(\s*'inntech-retention-every-minute',\s*'\* \* \* \* \*'/.test(cronSrc)) {
  warn("[sql] 0005 must schedule the retention job every minute");
}
if (!/call public\.run_retention_job\(\)/.test(cronSrc)) {
  warn("[sql] cron job must call public.run_retention_job()");
}
if (!/cron\.unschedule/.test(read(ROLLBACKS[4]))) {
  warn("[sql] rollback 0005 must unschedule the cron job");
}

const seedSrc = read(path.join(SUPABASE_DIR, "seed.test.sql"));
if (!/test-open-campaign/.test(seedSrc)) warn("[sql] seed.test.sql must insert test-open-campaign");
if (/inntechclub@gmail\.com|@gmail\.com/i.test(allSql)) {
  warn("[sql] SQL must not contain real inbox addresses");
}
if (/@[a-z0-9.-]+\.(com|vn|net)\b/i.test(seedSrc)) {
  warn("[sql] seed must not contain real email addresses");
} else {
  ok("[sql] seed contains only the synthetic campaign, no PII");
}

/* ------------------------------------------------------- 9. wiring */

const vercelPath = path.join(ROOT, "vercel.json");
if (!fs.existsSync(vercelPath)) {
  warn("[wiring] vercel.json missing");
} else {
  let vercel = null;
  try {
    vercel = JSON.parse(read(vercelPath));
  } catch {
    warn("[wiring] vercel.json is not valid JSON");
  }
  if (vercel) {
    const crons = Array.isArray(vercel.crons) ? vercel.crons : [];
    const outboxCron = crons.find((c) => c && c.path === "/api/internal/outbox/run");
    if (!outboxCron) {
      warn("[wiring] vercel.json must schedule /api/internal/outbox/run");
    } else if (!/^\d+ \d+ \* \* \*$/.test(String(outboxCron.schedule))) {
      warn(`[wiring] unexpected cron schedule: ${outboxCron.schedule}`);
    }
    if (JSON.stringify(vercel).includes("access-control-allow-origin")) {
      warn("[wiring] vercel.json must not add CORS headers");
    }
    if (JSON.stringify(vercel).includes("CRON_SECRET")) {
      warn("[wiring] vercel.json must not embed CRON_SECRET");
    }
    if (!outboxCron) {
      // already reported
    } else {
      ok("[wiring] vercel.json runs the outbox worker daily, no secret in config");
    }
  }
}

const pkg = JSON.parse(read(path.join(ROOT, "package.json")));
const testScript = String(pkg.scripts?.test ?? "");
const verifyScriptRaw = String(pkg.scripts?.verify ?? "");
/* Nếu scripts.verify gọi runner aggregate, đọc danh sách script trong runner
   để vẫn xác nhận đủ guard (không nới điều kiện). */
const verifyRunnerFile = path.join(ROOT, "tests", "verify-all.js");
const verifyScript =
  verifyScriptRaw.includes("verify-all.js") && fs.existsSync(verifyRunnerFile)
    ? `${verifyScriptRaw}\n${fs.readFileSync(verifyRunnerFile, "utf8")}`
    : verifyScriptRaw;
const REQUIRED_TESTS = [
  "api-validation.test.ts",
  "api-errors.test.ts",
  "idempotency.test.ts",
  "auth-session.test.ts",
  "campaign.test.ts",
  "rate-limit.test.ts",
  "outbox.test.ts",
  "retention.test.ts",
];
const missingTests = REQUIRED_TESTS.filter((t) => !testScript.includes(`tests/unit/${t}`));
if (missingTests.length) {
  warn(`[wiring] package.json test script missing: ${missingTests.join(", ")}`);
} else {
  ok(`[wiring] all ${REQUIRED_TESTS.length} Wave 3A unit tests are wired into npm test`);
}
if (!verifyScript.includes("verify-api-surface.js")) {
  warn("[wiring] package.json verify must include tests/verify-api-surface.js");
} else {
  ok("[wiring] npm run verify includes the API surface guard");
}
if (!verifyScript.includes("verify-platform.js") || !verifyScript.includes("verify-library.js") || !verifyScript.includes("verify-reveal.js")) {
  warn("[wiring] existing verify scripts must stay in the chain");
}

/* ---------------------------------------------------------------- output */

console.log("=== INNTECH Wave 3A API surface verification ===\n");
if (info.length) {
  console.log("PASSED CHECKS:");
  for (const line of info) console.log("  ✔ " + line);
  console.log("");
}
if (problems.length) {
  console.log(`PROBLEMS (${problems.length}):`);
  for (const line of problems) console.log("  ✖ " + line);
  console.log("");
}
if (!problems.length) {
  console.log("No problems found.");
}
process.exitCode = problems.length ? 1 : 0;
