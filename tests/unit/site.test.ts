import test from "node:test";
import assert from "node:assert/strict";

import {
  absoluteUrl,
  parseSiteOrigin,
  resolveSiteEnv,
  siteOrigin,
} from "../../src/lib/site";

const FALLBACK = "https://fallback.example";

test("parseSiteOrigin trả fallback khi không cấu hình", () => {
  assert.equal(parseSiteOrigin(undefined, FALLBACK), FALLBACK);
  assert.equal(parseSiteOrigin("   ", FALLBACK), FALLBACK);
});

test("parseSiteOrigin bỏ trailing slash và giữ origin", () => {
  assert.equal(parseSiteOrigin("https://club.example/", FALLBACK), "https://club.example");
  assert.equal(
    parseSiteOrigin("https://club.example", FALLBACK),
    "https://club.example",
  );
});

test("parseSiteOrigin từ chối origin không an toàn", () => {
  assert.throws(() => parseSiteOrigin("http://club.example", FALLBACK));
  assert.throws(() => parseSiteOrigin("ftp://club.example", FALLBACK));
  assert.throws(() => parseSiteOrigin("https://user:pass@club.example", FALLBACK));
  assert.throws(() => parseSiteOrigin("https://club.example/path", FALLBACK));
  assert.throws(() => parseSiteOrigin("https://club.example/?a=1", FALLBACK));
  assert.throws(() => parseSiteOrigin("https://club.example/#top", FALLBACK));
  assert.throws(() => parseSiteOrigin("not a url", FALLBACK));
});

test("resolveSiteEnv ưu tiên SITE_ENV rồi VERCEL_ENV rồi NODE_ENV", () => {
  assert.equal(
    resolveSiteEnv({
      SITE_ENV: "preview",
      VERCEL_ENV: "production",
      NODE_ENV: "production",
    }),
    "preview",
  );
  assert.equal(
    resolveSiteEnv({ VERCEL_ENV: "production", NODE_ENV: "development" }),
    "production",
  );
  assert.equal(resolveSiteEnv({ VERCEL_ENV: "preview" }), "preview");
  assert.equal(resolveSiteEnv({ NODE_ENV: "production" }), "production");
  assert.equal(resolveSiteEnv({ NODE_ENV: "test" }), "development");
  assert.equal(resolveSiteEnv({}), "development");
});

test("resolveSiteEnv ném lỗi với giá trị lạ, không suy đoán", () => {
  assert.throws(() => resolveSiteEnv({ SITE_ENV: "prod" }));
  assert.throws(() => resolveSiteEnv({ VERCEL_ENV: "staging" }));
});

test("absoluteUrl chỉ nhận path nội bộ", () => {
  assert.equal(absoluteUrl("/"), siteOrigin);
  assert.equal(absoluteUrl("/project-hub"), `${siteOrigin}/project-hub`);
  assert.throws(() => absoluteUrl("about"));
  assert.throws(() => absoluteUrl("//evil.example"));
});
