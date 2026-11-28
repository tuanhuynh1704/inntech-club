/**
 * API error envelope dùng chung (Wave 3A).
 * Pure: không import next/*, không log, không lộ stack/PII.
 */

export type FieldIssue = {
  field: string;
  code: string;
  message: string;
};

export type ErrorBody = {
  error: {
    code: string;
    message: string;
    fields?: FieldIssue[];
  };
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: FieldIssue[];
  readonly headers: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: { fields?: FieldIssue[]; headers?: Record<string, string> },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = options?.fields;
    this.headers = options?.headers ?? {};
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function invalidRequest(message = "Dữ liệu gửi lên không hợp lệ."): ApiError {
  return new ApiError(400, "invalid_request", message);
}

export function validationFailed(fields: FieldIssue[]): ApiError {
  return new ApiError(
    422,
    "validation_failed",
    "Một số trường chưa hợp lệ.",
    { fields },
  );
}

export function methodNotAllowed(allow: string): ApiError {
  return new ApiError(405, "method_not_allowed", "Phương thức không được hỗ trợ.", {
    headers: { allow },
  });
}

export function unauthorized(): ApiError {
  return new ApiError(401, "unauthorized", "Bạn cần đăng nhập.");
}

export function forbidden(message = "Yêu cầu bị từ chối."): ApiError {
  return new ApiError(403, "forbidden", message);
}

export function notFound(): ApiError {
  return new ApiError(404, "not_found", "Không tìm thấy tài nguyên.");
}

export function unconfigured(): ApiError {
  return new ApiError(
    503,
    "unconfigured",
    "Dịch vụ máy chủ chưa được cấu hình.",
  );
}

export function serviceUnavailable(): ApiError {
  return new ApiError(
    503,
    "service_unavailable",
    "Dịch vụ tạm thời không khả dụng.",
  );
}

export function rateLimited(retryAfterSeconds: number): ApiError {
  const retry = Number.isFinite(retryAfterSeconds)
    ? Math.max(1, Math.ceil(retryAfterSeconds))
    : 60;
  return new ApiError(429, "rate_limited", "Bạn thao tác quá nhanh, vui lòng thử lại sau.", {
    headers: { "retry-after": String(retry) },
  });
}

export type ErrorResponse = {
  status: number;
  body: ErrorBody;
  headers: Record<string, string>;
};

/** Map lỗi bất kỳ sang envelope an toàn. Unknown → 500 generic, không lộ message. */
export function toErrorResponse(error: unknown): ErrorResponse {
  if (isApiError(error)) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      },
      headers: { ...error.headers },
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "internal_error",
        message: "Đã xảy ra lỗi. Vui lòng thử lại sau.",
      },
    },
    headers: {},
  };
}
