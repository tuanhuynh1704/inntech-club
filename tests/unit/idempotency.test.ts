import test from "node:test";
import assert from "node:assert/strict";

import {
  canonicalPayload,
  hashIdempotencyKey,
  hashRequestPayload,
  isValidIdempotencyKey,
} from "../../src/lib/server/idempotency";

test("Idempotency-Key: đúng 16–128 ký tự [A-Za-z0-9_-]", () => {
  assert.equal(isValidIdempotencyKey("a".repeat(16)), true);
  assert.equal(isValidIdempotencyKey("a".repeat(128)), true);
  assert.equal(isValidIdempotencyKey("A-Z_09".repeat(4)), true);
  assert.equal(isValidIdempotencyKey("a".repeat(15)), false);
  assert.equal(isValidIdempotencyKey("a".repeat(129)), false);
  assert.equal(isValidIdempotencyKey("a".repeat(15) + " "), false);
  assert.equal(isValidIdempotencyKey("a".repeat(15) + "!"), false);
  assert.equal(isValidIdempotencyKey(""), false);
  assert.equal(isValidIdempotencyKey(null), false);
});

test("hash key phụ thuộc scope, ổn định và không chứa key thô", () => {
  const a = hashIdempotencyKey("frm:mentor", "a".repeat(16));
  const b = hashIdempotencyKey("frm:mentor", "a".repeat(16));
  const c = hashIdempotencyKey("frm:business", "a".repeat(16));

  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a.includes("a".repeat(16)), false);
});

test("canonical payload: sort, trim, lowercase email, bỏ website/timing", () => {
  const canonical = canonicalPayload(["b", "email", "a"], {
    a: "  x  ",
    b: "y",
    email: "  User@Example.Test ",
    website: "https://spam.example",
    clientElapsedMs: 100,
  });

  assert.equal(canonical, '{"a":"x","b":"y","email":"user@example.test"}');
});

test("canonical payload không phụ thuộc thứ tự key và giữ consent boolean", () => {
  const first = canonicalPayload(["name", "email", "consent"], {
    name: "A",
    email: "a@b.co",
    consent: true,
  });
  const second = canonicalPayload(["consent", "email", "name"], {
    consent: true,
    email: "a@b.co",
    name: "A",
  });
  assert.equal(first, second);
  assert.equal(first.includes('"consent":true'), true);
});

test("request hash khác nhau giữa kind và nội dung", () => {
  const fields = ["name", "email"];
  const base = { name: "A", email: "a@b.co" };
  const mentor = hashRequestPayload("mentor", fields, base);
  const business = hashRequestPayload("business", fields, base);
  const changed = hashRequestPayload("mentor", fields, { ...base, name: "B" });

  assert.match(mentor, /^[0-9a-f]{64}$/);
  assert.notEqual(mentor, business);
  assert.notEqual(mentor, changed);
});
