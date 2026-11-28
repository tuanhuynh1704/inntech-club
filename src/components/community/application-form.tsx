"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUpRight } from "@/components/icons";
import { postJson } from "@/lib/client/api";
import {
  buildApplicationPayload,
  isEmailLike,
  resolveIdempotency,
  type IdempotencyState,
} from "@/lib/client/payload";

import shared from "@/components/hub/hub-ui.module.css";
import styles from "./application-form.module.css";

type ApplicationFormProps = {
  campaignSlug: string;
};

type Receipt = {
  reference?: unknown;
  receivedAt?: unknown;
};

const PRIVACY_NOTE =
  "Dữ liệu ứng tuyển được lưu trong database tối đa 90 ngày kể từ khi gửi rồi tự động xoá. Email xác nhận, log của nhà cung cấp email và bản backup có thể được lưu lâu hơn ngoài phạm vi 90 ngày.";

const FALLBACK_MESSAGE =
  "Hệ thống chưa thể nhận ứng tuyển trực tuyến lúc này. Dữ liệu bạn đã nhập vẫn được giữ nguyên — vui lòng thử lại sau hoặc liên hệ CLB qua fanpage.";

export default function ApplicationForm({ campaignSlug }: ApplicationFormProps) {
  const uid = useId().replace(/:/g, "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [motivation, setMotivation] = useState("");
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [consentError, setConsentError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ reference: string } | null>(null);
  const idempotency = useRef<IdempotencyState | null>(null);

  const ids = {
    name: `${uid}-name`,
    email: `${uid}-email`,
    motivation: `${uid}-motivation`,
    consent: `${uid}-consent`,
  };

  const fieldErrors = errors;
  const describedBy = (field: string) =>
    fieldErrors[field] ? `${uid}-${field}-error` : undefined;

  const focus = (id: string) => {
    document.getElementById(id)?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (name.trim() === "") nextErrors.name = "Vui lòng nhập họ tên.";
    if (email.trim() === "") nextErrors.email = "Vui lòng nhập email.";
    else if (!isEmailLike(email)) nextErrors.email = "Email chưa đúng định dạng.";
    if (motivation.trim() === "")
      nextErrors.motivation = "Vui lòng chia sẻ lý do bạn muốn tham gia.";
    if (motivation.trim().length > 2000)
      nextErrors.motivation = "Nội dung tối đa 2000 ký tự.";
    if (name.trim().length > 120)
      nextErrors.name = "Nội dung tối đa 120 ký tự.";

    if (!consent) {
      setConsentError("Bạn cần đồng ý để CLB lưu và xử lý thông tin.");
    } else {
      setConsentError(null);
    }

    const firstInvalid = ["name", "email", "motivation"].find(
      (field) => nextErrors[field],
    );
    if (firstInvalid || !consent) {
      setErrors(nextErrors);
      setGeneralError(null);
      if (firstInvalid) focus(ids[firstInvalid as "name" | "email" | "motivation"]);
      else focus(ids.consent);
      return;
    }

    const payload = buildApplicationPayload(
      campaignSlug,
      { name, email, motivation },
      { consent: true, website: honeypot },
    );
    const resolved = resolveIdempotency(idempotency.current, payload);
    idempotency.current = resolved.state;

    setSubmitting(true);
    setGeneralError(null);
    const result = await postJson<Receipt>("/api/applications", payload, {
      idempotencyKey: resolved.state.key,
    });
    setSubmitting(false);

    if (result.ok) {
      const reference =
        typeof result.data.reference === "string" ? result.data.reference : "";
      idempotency.current = null;
      setSuccess({ reference });
      setErrors({});
      return;
    }

    const failure = result.error;
    if (failure.status === 422 && failure.fields) {
      const mapped: Record<string, string> = {};
      for (const issue of failure.fields) {
        if (issue.field === "name" || issue.field === "email" || issue.field === "motivation") {
          mapped[issue.field] = issue.message;
        }
      }
      setErrors(mapped);
      setGeneralError(failure.message);
      const first = failure.fields.find(
        (issue) =>
          issue.field === "name" ||
          issue.field === "email" ||
          issue.field === "motivation",
      );
      if (first) {
        window.setTimeout(
          () => focus(ids[first.field as "name" | "email" | "motivation"]),
          0,
        );
      }
      return;
    }

    if (failure.status === 403 && failure.code === "campaign_closed") {
      setGeneralError(
        "Đợt ứng tuyển vừa đóng nên hệ thống không nhận thêm hồ sơ. Dữ liệu bạn đã nhập vẫn được giữ nguyên; vui lòng theo dõi fanpage để biết đợt tiếp theo.",
      );
      return;
    }

    if (failure.status === 429) {
      setGeneralError(
        `${failure.message} Vui lòng thử lại sau ${
          failure.retryAfterSeconds ?? 60
        } giây.`,
      );
      return;
    }

    if (
      failure.status === 503 ||
      failure.status === 0 ||
      failure.status >= 500
    ) {
      setGeneralError(FALLBACK_MESSAGE);
      return;
    }

    setGeneralError(failure.message);
  };

  if (success) {
    return (
      <div className={shared.formSuccess} role="status">
        <p>Đã ghi nhận hồ sơ ứng tuyển của bạn.</p>
        {success.reference ? (
          <p className={styles.reference}>
            Mã tham chiếu: <strong>{success.reference}</strong>
          </p>
        ) : null}
        <p>
          Email xác nhận sẽ được gửi tới địa chỉ bạn đã nhập qua hệ thống gửi
          email của CLB; thời gian nhận có thể chậm hơn vài phút.
        </p>
      </div>
    );
  }

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={handleSubmit}
      aria-busy={submitting}
    >
      <div className={shared.formGrid}>
        <div className={shared.field}>
          <label htmlFor={ids.name} className={shared.fieldLabel}>
            Họ tên
            <span aria-hidden="true" className={styles.requiredMark}>
              {" "}
              *
            </span>
            <span className={shared.srOnly}> (bắt buộc)</span>
          </label>
          <input
            id={ids.name}
            name="name"
            className={shared.input}
            type="text"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={describedBy("name")}
            required
          />
          {fieldErrors.name ? (
            <p className={shared.fieldError} id={`${uid}-name-error`}>
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div className={shared.field}>
          <label htmlFor={ids.email} className={shared.fieldLabel}>
            Email
            <span aria-hidden="true" className={styles.requiredMark}>
              {" "}
              *
            </span>
            <span className={shared.srOnly}> (bắt buộc)</span>
          </label>
          <input
            id={ids.email}
            name="email"
            className={shared.input}
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={describedBy("email")}
            required
          />
          {fieldErrors.email ? (
            <p className={shared.fieldError} id={`${uid}-email-error`}>
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className={`${shared.field} ${styles.fieldFull}`}>
          <label htmlFor={ids.motivation} className={shared.fieldLabel}>
            Vì sao bạn muốn tham gia INNTECH?
            <span aria-hidden="true" className={styles.requiredMark}>
              {" "}
              *
            </span>
            <span className={shared.srOnly}> (bắt buộc)</span>
          </label>
          <textarea
            id={ids.motivation}
            name="motivation"
            className={shared.textarea}
            rows={5}
            maxLength={2000}
            value={motivation}
            onChange={(event) => setMotivation(event.target.value)}
            aria-invalid={fieldErrors.motivation ? true : undefined}
            aria-describedby={describedBy("motivation")}
            required
          />
          {fieldErrors.motivation ? (
            <p className={shared.fieldError} id={`${uid}-motivation-error`}>
              {fieldErrors.motivation}
            </p>
          ) : null}
        </div>
      </div>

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
          id={ids.consent}
          name="consent"
          type="checkbox"
          className={styles.checkbox}
          checked={consent}
          required
          aria-invalid={consentError ? true : undefined}
          aria-describedby={
            consentError ? `${uid}-privacy ${uid}-consent-error` : `${uid}-privacy`
          }
          onChange={(event) => {
            setConsent(event.target.checked);
            if (event.target.checked) setConsentError(null);
          }}
        />
        <label htmlFor={ids.consent} className={styles.consentLabel}>
          Tôi đồng ý để INNTECH CLUB lưu và xử lý thông tin đã nhập để xét
          duyệt hồ sơ ứng tuyển.
        </label>
      </div>
      <p id={`${uid}-privacy`} className={styles.privacyNote}>
        {PRIVACY_NOTE}
      </p>
      {consentError ? (
        <p className={shared.fieldError} id={`${uid}-consent-error`}>
          {consentError}
        </p>
      ) : null}

      {generalError ? (
        <div className={styles.errorBanner} role="alert">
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
          {submitting ? "Đang gửi…" : "Gửi hồ sơ ứng tuyển"}
          <ArrowUpRight className={shared.buttonIcon} />
        </button>
      </div>
    </form>
  );
}
