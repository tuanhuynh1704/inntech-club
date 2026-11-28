import { NextResponse, type NextRequest } from "next/server";

import { isPublishedSlug } from "@/data/project-publication";
import { isProductionSite } from "@/lib/site";

/**
 * Public HTML routes. Anything else that looks like a page request is
 * rewritten to an unmatched path so Next serves not-found.tsx inside the
 * root layout with a real 404 status instead of a soft 200.
 * "/404" cố tình không nằm ở đây: page gate gọi notFound() trong trang tĩnh
 * chỉ trả error shell rỗng, nên request trực tiếp phải đi qua html404().
 */
const HTML_ROUTES = new Set([
  "/",
  "/student-hub",
  "/learning-hub",
  "/opportunity-hub",
  "/project-hub",
  "/mentor-hub",
  "/marketplace",
  "/community",
  "/business-connect",
  "/about",
  "/kho-tai-lieu",
  "/da-luu",
]);

/** Trang quản trị: allowlist chính xác, luôn noindex; path khác dưới /admin → 404. */
const ADMIN_HTML_ROUTES = new Set([
  "/admin",
  "/admin/login",
  "/admin/requests",
  "/admin/applications",
]);

/** Next internals never take the 404 path. */
const TECH_PREFIXES = ["/_next/"];
/** Static assets: luôn noindex — kể cả khi file không tồn tại (404). */
const ASSET_PREFIX = "/assets/";
const TECH_FILES = new Set([
  "/favicon.ico",
  "/icon.png",
  "/apple-icon.png",
  /* File tĩnh có thật trong public/ (Next phục vụ trước khi proxy 404). */
  "/file.svg",
  "/globe.svg",
  "/next.svg",
  "/vercel.svg",
  "/window.svg",
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
  "/opengraph-image.png",
  "/opportunities.ics",
  "/opportunities.xml",
]);

const NO_INDEX = "noindex, nofollow";

/* Wave 3A — API allowlist exact. Known paths đi qua handler (method do route
   quyết định, kể cả 405); mọi `/api/*` khác trả JSON 404, không CORS. */
const API_ROUTES = new Set([
  "/api/requests",
  "/api/applications",
  "/api/admin/session",
  "/api/admin/requests",
  "/api/admin/applications",
  "/api/internal/outbox/run",
  "/api/internal/retention",
]);
const API_DETAIL_ROUTE =
  /^\/api\/admin\/(?:requests|applications)\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;

function api404(): NextResponse {
  return NextResponse.json(
    { error: { code: "not_found", message: "Not found" } },
    { status: 404, headers: { "cache-control": "no-store" } },
  );
}


function plain404(): NextResponse {
  return new NextResponse("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function applyNoIndex(response: NextResponse, active: boolean): NextResponse {
  if (active) response.headers.set("x-robots-tag", NO_INDEX);
  return response;
}

function html404(request: NextRequest, noIndex: boolean): NextResponse {
  const url = request.nextUrl.clone();
  /* Không rewrite về /404: notFound() trong page tĩnh chỉ trả error shell
     rỗng. Trỏ tới một path không tồn tại để Next phục vụ not-found.tsx
     trong root layout (header/footer, noindex) với status 404. */
  url.pathname = "/_khong-ton-tai";
  url.search = "";
  return NextResponse.rewrite(
    url,
    noIndex ? { headers: { "x-robots-tag": NO_INDEX } } : undefined,
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  /* HTML không bao giờ được index ở preview/dev; /admin và /da-luu thì
     không index ở mọi môi trường. */
  const noIndexHtml =
    !isProductionSite ||
    pathname === "/da-luu" ||
    pathname.startsWith("/admin");

  for (const prefix of TECH_PREFIXES) {
    if (pathname.startsWith(prefix)) return NextResponse.next();
  }
  /* Static asset hợp lệ được Next phục vụ bình thường; asset thiếu rơi vào
     404 mặc định của Next. Gắn noindex ở cả hai trường hợp để asset không
     bao giờ được index. Body/content-type của 404 do Next quyết định
     (hiện là HTML) — proxy không đọc được filesystem để biết asset có tồn
     tại hay không, nên không đổi status/content-type tại đây. */
  if (pathname.startsWith(ASSET_PREFIX)) {
    return applyNoIndex(NextResponse.next(), true);
  }
  if (TECH_FILES.has(pathname)) return NextResponse.next();

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (API_ROUTES.has(pathname) || API_DETAIL_ROUTE.test(pathname)) {
      return NextResponse.next();
    }
    return api404();
  }

  /* Encoded dots, control characters and backslashes are never a valid
     page: reject them before any allowlist comparison. */
  if (
    pathname.includes("..") ||
    pathname.includes("\\") ||
    /[\u0000-\u001f%]/.test(pathname)
  ) {
    return html404(request, noIndexHtml);
  }

  if (pathname.length > 1 && pathname.endsWith("/")) {
    const canonical = pathname.replace(/\/+$/, "");
    const known =
      HTML_ROUTES.has(canonical) || ADMIN_HTML_ROUTES.has(canonical);
    if (known) {
      /* Location tuyệt đối, dựng thủ công: NextResponse.redirect(NextURL)
         giữ lại trailing slash của request gốc, gây vòng lặp 308; còn
         Location tương đối bị Next coi là URL không hợp lệ (500). */
      const location = `${request.nextUrl.origin}${canonical}${request.nextUrl.search}`;
      return applyNoIndex(
        new NextResponse(null, { status: 308, headers: { location } }),
        noIndexHtml || ADMIN_HTML_ROUTES.has(canonical),
      );
    }
    return html404(request, noIndexHtml);
  }

  if (ADMIN_HTML_ROUTES.has(pathname)) {
    return applyNoIndex(NextResponse.next(), true);
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return html404(request, true);
  }

  if (HTML_ROUTES.has(pathname)) {
    return applyNoIndex(NextResponse.next(), noIndexHtml);
  }

  /* Trang chi tiết dự án: chỉ slug đã published mới được render; bản nháp
     và slug lạ rơi về 404 full chrome. */
  const projectDetail = /^\/project-hub\/([^/]+)$/.exec(pathname);
  if (projectDetail) {
    if (isPublishedSlug(projectDetail[1])) {
      return applyNoIndex(NextResponse.next(), noIndexHtml);
    }
    return html404(request, noIndexHtml);
  }

  /* Missing static file hoặc path không khớp route nào: 404 HTML đầy đủ. */
  if (/\.[a-zA-Z0-9]+$/.test(pathname)) return plain404();

  return html404(request, noIndexHtml);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
