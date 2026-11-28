import test from "node:test";
import assert from "node:assert/strict";

import {
  ApiError,
  methodNotAllowed,
  rateLimited,
  toErrorResponse,
  validationFailed,
} from "../../src/lib/server/api-errors";

test("ApiError giữ status/code/fields trong envelope", () => {
  const error = validationFailed([
    { field: "email", code: "invalid_email", message: "Email chưa đúng định dạng." },
  ]);
  const response = toErrorResponse(error);

  assert.equal(response.status, 422);
  assert.equal(response.body.error.code, "validation_failed");
  assert.equal(response.body.error.fields?.[0]?.field, "email");
  assert.equal(response.body.error.fields?.length, 1);
});

test("lỗi unknown bị mask thành 500 generic, không lộ message", () => {
  const response = toErrorResponse(new Error("database password leaked"));
  assert.equal(response.status, 500);
  assert.equal(response.body.error.code, "internal_error");
  assert.equal(JSON.stringify(response.body).includes("password"), false);
});

test("405 có Allow, 429 có Retry-After tối thiểu 1 giây", () => {
  const notAllowed = toErrorResponse(methodNotAllowed("POST"));
  assert.equal(notAllowed.status, 405);
  assert.equal(notAllowed.headers.allow, "POST");

  const limited = toErrorResponse(rateLimited(0.2));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers["retry-after"], "1");

  const limitedLarge = toErrorResponse(rateLimited(90));
  assert.equal(limitedLarge.headers["retry-after"], "90");
});

test("ApiError 503 giữ mã unconfigured / service_unavailable", () => {
  const error = new ApiError(503, "unconfigured", "Dịch vụ chưa cấu hình.");
  const response = toErrorResponse(error);
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, "unconfigured");
});
