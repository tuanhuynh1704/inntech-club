import test from "node:test";
import assert from "node:assert/strict";

import {
  FORM_FIELDS,
  isConsentGiven,
  isFormKind,
  isValidEmail,
  validateApplicationPayload,
  validateRequestPayload,
} from "../../src/lib/server/validation";

const validMentor = {
  kind: "mentor",
  name: "Nguyễn Văn A",
  email: "sinhvien@example.test",
  project: "EaAgri",
  goals: "Cần mentor về go-to-market",
  time: "Tối thứ 3",
  consent: true,
};

const validMarketplace = {
  kind: "marketplace",
  name: "Trần B",
  email: "tranb@example.test",
  productType: "Web app / MVP",
  budget: "5–15 triệu",
  description: "Landing page cho câu lạc bộ",
  consent: true,
};

const validBusiness = {
  kind: "business",
  company: "Công ty Mẫu",
  contactName: "Lê C",
  email: "lec@example.test",
  need: "Tài trợ",
  message: "Đồng hành sự kiện học thuật",
  consent: true,
};

const validLibrary = {
  kind: "library",
  hoTen: "Phạm D",
  email: "phamd@example.test",
  monHoc: "Cơ sở dữ liệu",
  hocKy: "HK1",
  link: "https://drive.google.com/file/d/example",
  consent: true,
};

test("form field lists khớp spec", () => {
  assert.deepEqual(FORM_FIELDS.mentor, ["name", "email", "project", "goals", "time"]);
  assert.deepEqual(FORM_FIELDS.marketplace, [
    "name",
    "email",
    "productType",
    "budget",
    "description",
  ]);
  assert.deepEqual(FORM_FIELDS.business, [
    "company",
    "contactName",
    "email",
    "need",
    "message",
  ]);
  assert.deepEqual(FORM_FIELDS.library, [
    "hoTen",
    "email",
    "monHoc",
    "hocKy",
    "link",
    "ghiChu",
  ]);
});

test("4 form hợp lệ pass và giữ email gốc + normalized", () => {
  for (const [kind, payload] of [
    ["mentor", validMentor],
    ["marketplace", validMarketplace],
    ["business", validBusiness],
    ["library", validLibrary],
  ] as const) {
    const result = validateRequestPayload(kind, payload);
    assert.equal(result.ok, true, kind);
    if (result.ok) {
      assert.equal(result.value.email, payload.email);
      assert.equal(result.value.emailNormalized, payload.email.toLowerCase());
      assert.equal(result.value.spam, false);
      assert.equal(result.value.fields.email, payload.email);
    }
  }
});

test("kind lạ bị từ chối", () => {
  assert.equal(isFormKind("mentor"), true);
  assert.equal(isFormKind("contact"), false);
  assert.equal(isFormKind(1), false);
});

test("bounds: name 121 ký tự, goals 2001 ký tự", () => {
  const longName = validateRequestPayload("mentor", {
    ...validMentor,
    name: "a".repeat(121),
  });
  assert.equal(longName.ok, false);
  if (!longName.ok) {
    assert.equal(longName.issues[0]?.field, "name");
    assert.equal(longName.issues[0]?.code, "out_of_range");
  }

  const longGoals = validateRequestPayload("mentor", {
    ...validMentor,
    goals: "a".repeat(2001),
  });
  assert.equal(longGoals.ok, false);
});

test("email: regex thận trọng, 3–254", () => {
  assert.equal(isValidEmail("a@b.co"), true);
  assert.equal(isValidEmail("sinhvien@example.test"), true);
  assert.equal(isValidEmail("a@b"), false);
  assert.equal(isValidEmail("@b.co"), false);
  assert.equal(isValidEmail("a@@b.co"), false);
  assert.equal(isValidEmail("a b@b.co"), false);
  assert.equal(isValidEmail("a..b@b.co"), false);
  assert.equal(isValidEmail(`${"a".repeat(65)}@b.co`), false);
  assert.equal(isValidEmail(`${"a".repeat(250)}@b.co`), false);

  const bad = validateRequestPayload("mentor", { ...validMentor, email: "not-an-email" });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.issues[0]?.field, "email");
});

test("select values đúng options hiện có", () => {
  const badProduct = validateRequestPayload("marketplace", {
    ...validMarketplace,
    productType: "Mobile app",
  });
  assert.equal(badProduct.ok, false);

  const badNeed = validateRequestPayload("business", {
    ...validBusiness,
    need: "Đầu tư",
  });
  assert.equal(badNeed.ok, false);

  const badTerm = validateRequestPayload("library", {
    ...validLibrary,
    hocKy: "HK4",
  });
  assert.equal(badTerm.ok, false);

  const noBudget = validateRequestPayload("marketplace", {
    ...validMarketplace,
    budget: "",
  });
  assert.equal(noBudget.ok, true);
});

test("library link optional, chỉ http/https, tối đa 2048", () => {
  const withoutLink = validateRequestPayload("library", {
    ...validLibrary,
    link: "",
  });
  assert.equal(withoutLink.ok, true);
  if (withoutLink.ok) assert.equal(withoutLink.value.fields.link, null);

  for (const link of ["ftp://example.test/file", "javascript:alert(1)", "not a url"]) {
    const result = validateRequestPayload("library", { ...validLibrary, link });
    assert.equal(result.ok, false, link);
  }

  const tooLong = validateRequestPayload("library", {
    ...validLibrary,
    link: `https://example.test/${"a".repeat(2048)}`,
  });
  assert.equal(tooLong.ok, false);
});

test("honeypot website không drop, gắn spam; timing quá nhanh cũng spam", () => {
  const honeypot = validateRequestPayload("mentor", {
    ...validMentor,
    website: "https://spam.example",
  });
  assert.equal(honeypot.ok, true);
  if (honeypot.ok) assert.equal(honeypot.value.spam, true);

  const fast = validateRequestPayload("mentor", {
    ...validMentor,
    clientElapsedMs: 250,
  });
  assert.equal(fast.ok, true);
  if (fast.ok) assert.equal(fast.value.spam, true);

  const slow = validateRequestPayload("mentor", {
    ...validMentor,
    clientElapsedMs: 5_000,
  });
  assert.equal(slow.ok, true);
  if (slow.ok) assert.equal(slow.value.spam, false);

  const invalidTiming = validateRequestPayload("mentor", {
    ...validMentor,
    clientElapsedMs: 86_400_001,
  });
  assert.equal(invalidTiming.ok, false);
});

test("application: slug kebab, motivation ≤2000, email hợp lệ", () => {
  const valid = validateApplicationPayload({
    campaignSlug: "test-open-campaign",
    name: "Nguyễn Văn A",
    email: "sinhvien@example.test",
    motivation: "Muốn tham gia",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.campaignSlug, "test-open-campaign");
    assert.equal(valid.value.emailNormalized, "sinhvien@example.test");
  }

  for (const slug of ["Test-Campaign", "test_campaign", "-test", "test-", "a".repeat(81)]) {
    const result = validateApplicationPayload({
      campaignSlug: slug,
      name: "A",
      email: "a@b.co",
      motivation: "x",
    });
    assert.equal(result.ok, false, slug);
  }
});

test("consent chỉ nhận boolean true", () => {
  assert.equal(isConsentGiven({ consent: true }), true);
  assert.equal(isConsentGiven({ consent: "true" }), false);
  assert.equal(isConsentGiven({ consent: 1 }), false);
  assert.equal(isConsentGiven({}), false);
});
