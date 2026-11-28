/**
 * Pure validation cho 4 form public + application (Wave 3A).
 * Không phụ thuộc Next, không đọc env, không network.
 */

import type { FieldIssue } from "@/lib/server/api-errors";

export const FORM_KINDS = ["mentor", "marketplace", "business", "library"] as const;
export type FormKind = (typeof FORM_KINDS)[number];

export function isFormKind(value: unknown): value is FormKind {
  return typeof value === "string" && (FORM_KINDS as readonly string[]).includes(value);
}

export const FORM_FIELDS: Record<FormKind, readonly string[]> = {
  mentor: ["name", "email", "project", "goals", "time"],
  marketplace: ["name", "email", "productType", "budget", "description"],
  business: ["company", "contactName", "email", "need", "message"],
  library: ["hoTen", "email", "monHoc", "hocKy", "link", "ghiChu"],
};

export const APPLICATION_FIELDS = [
  "campaignSlug",
  "name",
  "email",
  "motivation",
] as const;

export const CONSENT_FIELD = "consent";
export const REQUEST_EXTRA_FIELDS = ["website", "clientElapsedMs"] as const;

export const PRODUCT_TYPES = [
  "Landing page",
  "Web app / MVP",
  "Tích hợp AI",
  "Khác",
] as const;

export const BUDGETS = [
  "Chưa xác định",
  "Dưới 5 triệu",
  "5–15 triệu",
  "Trên 15 triệu",
] as const;

export const BUSINESS_NEEDS = [
  "Đặt hàng công nghệ",
  "Hợp tác đào tạo / workshop",
  "Tài trợ",
  "Tuyển dụng",
  "Khác",
] as const;

export const LIBRARY_TERMS = ["HK1", "HK2", "HK3", "Học kỳ hè"] as const;

const CAMPAIGN_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMAIL_LOCAL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Regex thận trọng: 3–254 ký tự, local ≤64, domain label hợp lệ. */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (email.length < 3 || email.length > 254) return false;
  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return false;

  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length < 1 || local.length > 64) return false;
  if (!EMAIL_LOCAL_PATTERN.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }

  const labels = domain.split(".");
  if (labels.length < 2) return false;
  return labels.every(
    (label) => label.length > 0 && label.length <= 63 && EMAIL_DOMAIN_LABEL.test(label),
  );
}

export function isHttpUrl(value: string): boolean {
  if (value.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  return true;
}

type Values = Record<string, string | null>;

type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: FieldIssue[] };

type RequestValue = {
  kind: FormKind;
  fields: Values;
  email: string;
  emailNormalized: string;
  spam: boolean;
};

type ApplicationValue = {
  campaignSlug: string;
  name: string;
  email: string;
  emailNormalized: string;
  motivation: string;
};

function issue(field: string, code: string, message: string): FieldIssue {
  return { field, code, message };
}

function readString(
  payload: Record<string, unknown>,
  field: string,
  issues: FieldIssue[],
): string | null {
  const raw = payload[field];
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    issues.push(issue(field, "invalid_type", "Giá trị phải là chuỗi."));
    return null;
  }
  return raw.trim();
}

function bound(
  value: string | null,
  field: string,
  min: number,
  max: number,
  issues: FieldIssue[],
  options?: { required?: boolean },
): string | null {
  if (value === null || value === "") {
    if (options?.required) {
      issues.push(issue(field, "required", "Trường này là bắt buộc."));
      return null;
    }
    return null;
  }
  if (value.length < min || value.length > max) {
    issues.push(
      issue(
        field,
        "out_of_range",
        `Độ dài phải từ ${min} đến ${max} ký tự.`,
      ),
    );
    return null;
  }
  return value;
}

function enumValue(
  value: string | null,
  field: string,
  allowed: readonly string[],
  issues: FieldIssue[],
  options?: { required?: boolean },
): string | null {
  if (value === null || value === "") {
    if (options?.required) {
      issues.push(issue(field, "required", "Trường này là bắt buộc."));
    }
    return null;
  }
  if (!allowed.includes(value)) {
    issues.push(issue(field, "invalid_option", "Giá trị không nằm trong danh sách cho phép."));
    return null;
  }
  return value;
}

function emailField(
  payload: Record<string, unknown>,
  issues: FieldIssue[],
): { email: string; normalized: string } | null {
  const raw = readString(payload, "email", issues);
  if (raw === null || raw === "") {
    issues.push(issue("email", "required", "Trường này là bắt buộc."));
    return null;
  }
  if (!isValidEmail(raw)) {
    issues.push(issue("email", "invalid_email", "Email chưa đúng định dạng."));
    return null;
  }
  return { email: raw, normalized: normalizeEmail(raw) };
}

function detectSpam(
  payload: Record<string, unknown>,
  issues: FieldIssue[],
): boolean {
  let spam = false;

  const website = payload.website;
  if (website !== undefined && website !== null) {
    if (typeof website !== "string") {
      issues.push(issue("website", "invalid_type", "Giá trị phải là chuỗi."));
    } else if (website.trim() !== "") {
      /* Honeypot: không drop, chỉ gắn spam_flag. */
      spam = true;
    }
  }

  const elapsed = payload.clientElapsedMs;
  if (elapsed !== undefined && elapsed !== null) {
    if (
      typeof elapsed !== "number" ||
      !Number.isInteger(elapsed) ||
      elapsed < 0 ||
      elapsed > 86_400_000
    ) {
      issues.push(issue("clientElapsedMs", "out_of_range", "Giá trị không hợp lệ."));
    } else if (elapsed < 800) {
      spam = true;
    }
  }

  return spam;
}

export function validateRequestPayload(
  kind: FormKind,
  payload: Record<string, unknown>,
): ValidationResult<RequestValue> {
  const issues: FieldIssue[] = [];
  const fields: Values = {};

  const email = emailField(payload, issues);
  const spam = detectSpam(payload, issues);

  switch (kind) {
    case "mentor": {
      fields.name = bound(readString(payload, "name", issues), "name", 1, 120, issues, {
        required: true,
      });
      fields.project = bound(readString(payload, "project", issues), "project", 1, 160, issues, {
        required: true,
      });
      fields.goals = bound(readString(payload, "goals", issues), "goals", 1, 2000, issues, {
        required: true,
      });
      fields.time = bound(readString(payload, "time", issues), "time", 0, 120, issues);
      break;
    }
    case "marketplace": {
      fields.name = bound(readString(payload, "name", issues), "name", 1, 120, issues, {
        required: true,
      });
      fields.productType = enumValue(
        readString(payload, "productType", issues),
        "productType",
        PRODUCT_TYPES,
        issues,
        { required: true },
      );
      fields.budget = enumValue(
        readString(payload, "budget", issues),
        "budget",
        BUDGETS,
        issues,
      );
      fields.description = bound(
        readString(payload, "description", issues),
        "description",
        1,
        2000,
        issues,
        { required: true },
      );
      break;
    }
    case "business": {
      fields.company = bound(readString(payload, "company", issues), "company", 1, 160, issues, {
        required: true,
      });
      fields.contactName = bound(
        readString(payload, "contactName", issues),
        "contactName",
        1,
        120,
        issues,
        { required: true },
      );
      fields.need = enumValue(
        readString(payload, "need", issues),
        "need",
        BUSINESS_NEEDS,
        issues,
        { required: true },
      );
      fields.message = bound(
        readString(payload, "message", issues),
        "message",
        1,
        2000,
        issues,
        { required: true },
      );
      break;
    }
    case "library": {
      fields.hoTen = bound(readString(payload, "hoTen", issues), "hoTen", 1, 120, issues, {
        required: true,
      });
      fields.monHoc = bound(readString(payload, "monHoc", issues), "monHoc", 1, 160, issues, {
        required: true,
      });
      fields.hocKy = enumValue(
        readString(payload, "hocKy", issues),
        "hocKy",
        LIBRARY_TERMS,
        issues,
        { required: true },
      );
      const link = bound(readString(payload, "link", issues), "link", 0, 2048, issues);
      if (link && !isHttpUrl(link)) {
        issues.push(issue("link", "invalid_url", "Link phải là http(s) hợp lệ."));
        fields.link = null;
      } else {
        fields.link = link;
      }
      fields.ghiChu = bound(readString(payload, "ghiChu", issues), "ghiChu", 0, 2000, issues);
      break;
    }
  }

  if (issues.length > 0 || email === null) {
    return { ok: false, issues };
  }

  fields.email = email.email;
  return {
    ok: true,
    value: {
      kind,
      fields,
      email: email.email,
      emailNormalized: email.normalized,
      spam,
    },
  };
}

export function validateApplicationPayload(
  payload: Record<string, unknown>,
): ValidationResult<ApplicationValue> {
  const issues: FieldIssue[] = [];

  const campaignSlug = bound(
    readString(payload, "campaignSlug", issues),
    "campaignSlug",
    1,
    80,
    issues,
    { required: true },
  );
  if (campaignSlug && !CAMPAIGN_SLUG_PATTERN.test(campaignSlug)) {
    issues.push(issue("campaignSlug", "invalid_slug", "Mã chiến dịch không hợp lệ."));
  }

  const name = bound(readString(payload, "name", issues), "name", 1, 120, issues, {
    required: true,
  });
  const email = emailField(payload, issues);
  const motivation = bound(
    readString(payload, "motivation", issues),
    "motivation",
    1,
    2000,
    issues,
    { required: true },
  );

  if (issues.length > 0 || email === null || name === null || motivation === null || campaignSlug === null) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    value: {
      campaignSlug,
      name,
      email: email.email,
      emailNormalized: email.normalized,
      motivation,
    },
  };
}

export function isConsentGiven(payload: Record<string, unknown>): boolean {
  return payload.consent === true;
}
