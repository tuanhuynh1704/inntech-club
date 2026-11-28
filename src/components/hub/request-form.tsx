"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { FormField } from "@/data/types";
import { ArrowUpRight } from "@/components/icons";
import { postJson } from "@/lib/client/api";
import {
  FIELD_BOUNDS,
  buildMailtoLink,
  buildRequestPayload,
  isEmailLike,
  resolveIdempotency,
  type IdempotencyState,
  type RequestKind,
} from "@/lib/client/payload";

import shared from "./hub-ui.module.css";
import styles from "./request-form.module.css";

type RequestFormProps = {
  kind: RequestKind;
  /** Định danh biểu mẫu theo hợp đồng W3A (vd. mentor-request). */
  form: string;
  fields: FormField[];
  to: string;
  subject: string;
  successMessage: string;
  submitLabel?: string;
  note?: string;
  aside?: ReactNode;
};

type SubmitResponse = {
  reference?: unknown;
  receivedAt?: unknown;
};

const PRIVACY_NOTE =
  "Dữ liệu được lưu trong database tối đa 90 ngày kể từ khi gửi rồi tự động xoá. Email xác nhận, log của nhà cung cấp email và bản backup có thể được lưu lâu hơn ngoài phạm vi 90 ngày.";

const FALLBACK_MESSAGE =
  "Hệ thống chưa thể nhận yêu cầu trực tuyến lúc này. Dữ liệu bạn đã nhập vẫn được giữ nguyên — bạn có thể gửi qua email bằng liên kết bên dưới.";

const RETRY_MESSAGE =
  "Không gửi được do lỗi kết nối hoặc máy chủ. Dữ liệu bạn đã nhập vẫn được giữ nguyên — bạn có thể thử lại hoặc gửi qua email.";

export default function RequestForm({
  kind,
  form,
  fields,
  to,
  subject,
  successMessage,
  submitLabel,
  note,
  aside,
}: RequestFormProps) {
  const uid = useId().replace(/:/g, "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ reference: string } | null>(null);
  const idempotency = useRef<IdempotencyState | null>(null);
  const bounds = FIELD_BOUNDS[kind];

  const fieldId = (name: string) => `${uid}-${name}`;
  const errorId = (name: string) => `${uid}-${name}-error`;
  const consentId = `${uid}-consent`;
  const consentErrorId = `${uid}-consent-error`;
  const privacyId = `${uid}-privacy`;
  const formErrorId = `${uid}-form-error`;

  const handleChange = (name: string, value: string) => {
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => {
      if (!previous[name]) {
        return previous;
      }
      const next = { ...previous };
      delete next[name];
      return next;
    });
    setGeneralError(null);
  };

  const validate = () => {
    const next: Record<string, string> = {};
    for (const field of fields) {
      const value = (values[field.name] ?? "").trim();
      const max = bounds[field.name]?.max;
      if (field.required && value === "") {
        next[field.name] = "Vui lòng nhập thông tin này.";
        continue;
      }
      if (field.type === "email" && value !== "" && !isEmailLike(value)) {
        next[field.name] = "Email chưa đúng định dạng.";
        continue;
      }
      if (max !== undefined && value.length > max) {
        next[field.name] = `Nội dung tối đa ${max} ký tự.`;
      }
    }
    return next;
  };

  const focusField = (name: string) => {
    const target = document.getElementById(fieldId(name)) as
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement
      | null;
    target?.focus();
  };

  const describeFailure = (status: number, code: string, message: string) => {
    if (status === 429) {
      return `${message} Vui lòng thử lại sau ít phút.`;
    }
    if (status === 503 || status === 0 || status >= 500) {
      if (
        code === "unconfigured" ||
        code === "retention_unhealthy" ||
        code === "service_unavailable" ||
        status === 0
      ) {
        return FALLBACK_MESSAGE;
      }
      return RETRY_MESSAGE;
    }
    return message;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validate();
    if (!consent) {
      setConsentError("Bạn cần đồng ý để CLB lưu và xử lý thông tin.");
    } else {
      setConsentError(null);
    }

    const firstInvalid = fields.find((field) => nextErrors[field.name]);
    if (firstInvalid || !consent) {
      setErrors(nextErrors);
      setGeneralError(null);
      if (firstInvalid) focusField(firstInvalid.name);
      else document.getElementById(consentId)?.focus();
      return;
    }

    const payload = buildRequestPayload(kind, values, {
      consent: true,
      website: honeypot,
    });
    const resolved = resolveIdempotency(idempotency.current, payload);
    idempotency.current = resolved.state;

    setSubmitting(true);
    setGeneralError(null);
    const result = await postJson<SubmitResponse>("/api/requests", payload, {
      idempotencyKey: resolved.state.key,
    });
    setSubmitting(false);

    if (result.ok) {
      const reference =
        typeof result.data.reference === "string" ? result.data.reference : "";
      idempotency.current = null;
      setSuccess({ reference });
      setErrors({});
      setGeneralError(null);
      return;
    }

    const failure = result.error;
    if (failure.status === 422 && failure.fields) {
      const mapped: Record<string, string> = {};
      for (const issue of failure.fields) {
        if (fields.some((field) => field.name === issue.field)) {
          mapped[issue.field] = issue.message;
        }
      }
      setErrors(mapped);
      setGeneralError(failure.message);
      const first = failure.fields.find((issue) =>
        fields.some((field) => field.name === issue.field),
      );
      if (first) {
        window.setTimeout(() => focusField(first.field), 0);
      } else {
        window.setTimeout(
          () => document.getElementById(formErrorId)?.focus(),
          0,
        );
      }
      return;
    }

    if (failure.status === 403 && failure.code === "csrf_invalid") {
      idempotency.current = null;
    }

    setGeneralError(
      describeFailure(failure.status, failure.code, failure.message),
    );
  };

  const renderField = (field: FormField) => {
    const id = fieldId(field.name);
    const error = errors[field.name];
    const describedBy = error ? errorId(field.name) : undefined;
    const max = bounds[field.name]?.max;
    const sharedProps = {
      id,
      name: field.name,
      required: field.required,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": describedBy,
    };

    return (
      <div
        key={field.name}
        className={`${shared.field}${
          field.type === "textarea" ? ` ${styles.fieldFull}` : ""
        }`}
      >
        <label htmlFor={id} className={shared.fieldLabel}>
          {field.label}
          {field.required ? (
            <>
              <span aria-hidden="true" className={styles.requiredMark}>
                {" "}
                *
              </span>
              <span className={shared.srOnly}> (bắt buộc)</span>
            </>
          ) : null}
        </label>

        {field.type === "textarea" ? (
          <textarea
            {...sharedProps}
            className={shared.textarea}
            rows={4}
            maxLength={max}
            placeholder={field.placeholder}
            value={values[field.name] ?? ""}
            onChange={(event) => handleChange(field.name, event.target.value)}
          />
        ) : field.type === "select" ? (
          <select
            {...sharedProps}
            className={shared.select}
            value={values[field.name] ?? ""}
            onChange={(event) => handleChange(field.name, event.target.value)}
          >
            <option value="">{field.placeholder ?? "Chọn…"}</option>
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...sharedProps}
            className={shared.input}
            type={field.type}
            inputMode={field.type === "email" ? "email" : undefined}
            maxLength={max}
            placeholder={field.placeholder}
            value={values[field.name] ?? ""}
            onChange={(event) => handleChange(field.name, event.target.value)}
          />
        )}

        {error ? (
          <p className={shared.fieldError} id={errorId(field.name)}>
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const mailto = buildMailtoLink(to, subject, fields, values);

  return (
    <div
      className={`${styles.split}${aside ? ` ${styles.withAside}` : ""}`}
      data-reveal
      data-form={form}
    >
      {success ? (
        <div className={styles.successColumn}>
          <div className={shared.formSuccess} role="status" id={formErrorId}>
            <p>{successMessage}</p>
            {success.reference ? (
              <p className={styles.reference}>
                Mã tham chiếu: <strong>{success.reference}</strong>
              </p>
            ) : null}
            <p>
              Email xác nhận sẽ được gửi tới địa chỉ bạn đã nhập qua hệ thống
              gửi email của CLB; thời gian nhận có thể chậm hơn vài phút.
            </p>
          </div>
        </div>
      ) : (
        <form
          className={styles.form}
          noValidate
          onSubmit={handleSubmit}
          aria-busy={submitting}
        >
          <div className={shared.formGrid}>{fields.map(renderField)}</div>

          <div className={styles.honeypot} aria-hidden="true">
            <label htmlFor={`${uid}-website`}>Website</label>
            <input
              id={`${uid}-website`}
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(event) => setHoneypot(event.target.value)}
            />
          </div>

          <div className={styles.consentRow}>
            <input
              id={consentId}
              name="consent"
              type="checkbox"
              className={styles.checkbox}
              checked={consent}
              required
              aria-invalid={consentError ? true : undefined}
              aria-describedby={
                consentError
                  ? `${privacyId} ${consentErrorId}`
                  : privacyId
              }
              onChange={(event) => {
                setConsent(event.target.checked);
                if (event.target.checked) setConsentError(null);
              }}
            />
            <label htmlFor={consentId} className={styles.consentLabel}>
              Tôi đồng ý để INNTECH CLUB lưu và xử lý thông tin đã nhập để phản
              hồi yêu cầu này.
            </label>
          </div>
          <p id={privacyId} className={styles.privacyNote}>
            {PRIVACY_NOTE}
          </p>
          {consentError ? (
            <p className={shared.fieldError} id={consentErrorId}>
              {consentError}
            </p>
          ) : null}

          {generalError ? (
            <div
              className={styles.errorBanner}
              role="alert"
              tabIndex={-1}
              id={formErrorId}
            >
              {generalError}
            </div>
          ) : null}

          <div className={shared.formActions}>
            <button
              type="submit"
              className={shared.buttonPrimary}
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? "Đang gửi…" : submitLabel ?? "Gửi yêu cầu"}
              <ArrowUpRight className={shared.buttonIcon} />
            </button>
            <a className={shared.buttonGhost} href={mailto}>
              Gửi qua email
            </a>
          </div>
          {note ? <p className={shared.formNote}>{note}</p> : null}
        </form>
      )}

      {aside ? <aside className={styles.aside}>{aside}</aside> : null}
    </div>
  );
}
