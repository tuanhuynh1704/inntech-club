import test from "node:test";
import assert from "node:assert/strict";

import {
  APPLICATION_BOUNDS,
  FIELD_BOUNDS,
  IDEMPOTENCY_KEY_PATTERN,
  buildApplicationPayload,
  buildMailtoLink,
  buildRequestPayload,
  fingerprintPayload,
  isEmailLike,
  newIdempotencyKey,
  resolveIdempotency,
} from "../../src/lib/client/payload";

const mentorValues = {
  name: "  Nguyễn Văn A ",
  email: " SinhVien@Example.Test ",
  project: "EaAgri",
  goals: "Cần mentor go-to-market",
  time: "",
};

const marketplaceValues = {
  name: "Trần B",
  email: "tranb@example.test",
  productType: "Web app / MVP",
  budget: "5–15 triệu",
  description: "Landing page",
};

const businessValues = {
  company: "Công ty Mẫu",
  contactName: "Lê C",
  email: "lec@example.test",
  need: "Tài trợ",
  message: "Đồng hành sự kiện",
};

const libraryValues = {
  hoTen: "Phạm D",
  email: "phamd@example.test",
  monHoc: "Cơ sở dữ liệu",
  hocKy: "HK1",
  link: "",
  ghiChu: "",
};

test("FIELD_BOUNDS khớp field list và required của server", () => {
  assert.deepEqual(Object.keys(FIELD_BOUNDS.mentor), [
    "name",
    "email",
    "project",
    "goals",
    "time",
  ]);
  assert.equal(FIELD_BOUNDS.mentor.time.required, false);
  assert.equal(FIELD_BOUNDS.marketplace.budget.required, false);
  assert.equal(FIELD_BOUNDS.library.link.required, false);
  assert.equal(FIELD_BOUNDS.library.ghiChu.required, false);
  assert.equal(FIELD_BOUNDS.marketplace.description.max, 2000);
  assert.equal(APPLICATION_BOUNDS.motivation.max, 2000);
});

test("mentor payload: trim, bỏ field optional rỗng, consent chỉ khi true", () => {
  const payload = buildRequestPayload("mentor", mentorValues, { consent: true });
  assert.deepEqual(payload, {
    kind: "mentor",
    name: "Nguyễn Văn A",
    email: "SinhVien@Example.Test",
    project: "EaAgri",
    goals: "Cần mentor go-to-market",
    consent: true,
  });

  const withoutConsent = buildRequestPayload("mentor", mentorValues, {
    consent: false,
  });
  assert.equal("consent" in withoutConsent, false);
});

test("marketplace/business/library payload đúng allowlist", () => {
  const marketplace = buildRequestPayload("marketplace", marketplaceValues, {
    consent: true,
  });
  assert.deepEqual(Object.keys(marketplace), [
    "kind",
    "name",
    "email",
    "productType",
    "budget",
    "description",
    "consent",
  ]);

  const business = buildRequestPayload("business", businessValues, {
    consent: true,
  });
  assert.deepEqual(Object.keys(business), [
    "kind",
    "company",
    "contactName",
    "email",
    "need",
    "message",
    "consent",
  ]);

  const library = buildRequestPayload("library", libraryValues, {
    consent: true,
  });
  assert.deepEqual(Object.keys(library), [
    "kind",
    "hoTen",
    "email",
    "monHoc",
    "hocKy",
    "consent",
  ]);
});

test("honeypot website chỉ được gửi khi có giá trị và không ảnh hưởng consent", () => {
  const empty = buildRequestPayload("mentor", mentorValues, {
    consent: true,
    website: "   ",
  });
  assert.equal("website" in empty, false);

  const filled = buildRequestPayload("mentor", mentorValues, {
    consent: true,
    website: " https://spam.example ",
  });
  assert.equal(filled.website, "https://spam.example");
  assert.equal(filled.consent, true);
});

test("application payload đúng field và consent", () => {
  const payload = buildApplicationPayload(
    " tuyen-thanh-vien-2026 ",
    {
      name: " Ứng viên ",
      email: " uv@example.test ",
      motivation: "Muốn học hỏi",
    },
    { consent: true, website: "bot" },
  );
  assert.deepEqual(payload, {
    campaignSlug: "tuyen-thanh-vien-2026",
    name: "Ứng viên",
    email: "uv@example.test",
    motivation: "Muốn học hỏi",
    consent: true,
    website: "bot",
  });
});

test("fingerprint ổn định; payload đổi → fingerprint đổi", () => {
  const first = buildRequestPayload("mentor", mentorValues, { consent: true });
  const second = buildRequestPayload("mentor", mentorValues, { consent: true });
  assert.equal(fingerprintPayload(first), fingerprintPayload(second));

  const edited = buildRequestPayload(
    "mentor",
    { ...mentorValues, goals: "Mục tiêu khác" },
    { consent: true },
  );
  assert.notEqual(fingerprintPayload(first), fingerprintPayload(edited));
});

test("idempotency: payload không đổi giữ key, đổi payload sinh key mới", () => {
  const payload = buildRequestPayload("mentor", mentorValues, { consent: true });
  let generated = 0;
  const generate = () => {
    generated += 1;
    return `key${String(generated).padStart(15, "0")}`;
  };

  const first = resolveIdempotency(null, payload, generate);
  assert.equal(first.reused, false);
  assert.equal(generated, 1);

  const retry = resolveIdempotency(first.state, payload, generate);
  assert.equal(retry.reused, true);
  assert.equal(retry.state.key, first.state.key);
  assert.equal(generated, 1);

  const changed = resolveIdempotency(
    first.state,
    { ...payload, goals: "Đổi mục tiêu" },
    generate,
  );
  assert.equal(changed.reused, false);
  assert.notEqual(changed.state.key, first.state.key);
  assert.equal(generated, 2);

  assert.equal(resolveIdempotency(null, payload, generate).state.key.startsWith("key"), true);
});

test("newIdempotencyKey khớp pattern server và không trùng", () => {
  const keys = new Set<string>();
  for (let index = 0; index < 50; index += 1) {
    const key = newIdempotencyKey();
    assert.match(key, IDEMPOTENCY_KEY_PATTERN);
    keys.add(key);
  }
  assert.equal(keys.size, 50);
});

test("isEmailLike phản ánh kiểm tra server", () => {
  assert.equal(isEmailLike("sinhvien@example.test"), true);
  assert.equal(isEmailLike("a@b"), false);
  assert.equal(isEmailLike("a@@b.test"), false);
  assert.equal(isEmailLike("a b@example.test"), false);
  assert.equal(isEmailLike(".a@example.test"), false);
});

test("mailto fallback chứa subject và dữ liệu hiện tại", () => {
  const link = buildMailtoLink(
    "inntechclub@gmail.com",
    "[Mentor Hub] Yêu cầu mentoring",
    [
      { name: "name", label: "Họ tên" },
      { name: "email", label: "Email" },
    ],
    { name: "Nguyễn Văn A", email: "a@example.test" },
  );
  assert.ok(link.startsWith("mailto:inntechclub@gmail.com?subject="));
  const decoded = decodeURIComponent(link);
  assert.ok(decoded.includes("Họ tên: Nguyễn Văn A"));
  assert.ok(decoded.includes("Email: a@example.test"));
  assert.ok(decoded.includes("INNTECH CLUB"));
});
