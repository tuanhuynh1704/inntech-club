"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";

import { login, session } from "@/lib/client/admin";
import { isEmailLike } from "@/lib/client/payload";

import styles from "./admin.module.css";

export default function AdminLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    session()
      .then((result) => {
        if (!active) return;
        setChecking(false);
        if (result.ok) {
          router.replace("/admin/requests");
          return;
        }
        if (result.error.status === 503) {
          setNotice(
            "Hệ thống quản trị chưa được cấu hình trên máy chủ này. Vui lòng liên hệ người vận hành.",
          );
        }
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);

    if (!isEmailLike(email) || password.length === 0) {
      setError("Vui lòng nhập email hợp lệ và mật khẩu.");
      return;
    }

    setSubmitting(true);
    const result = await login(email.trim(), password);
    setSubmitting(false);

    if (result.ok) {
      router.replace("/admin/requests");
      return;
    }

    const failure = result.error;
    if (failure.status === 401) {
      setError("Email hoặc mật khẩu không đúng.");
      return;
    }
    if (failure.status === 429) {
      setError(
        `${failure.message} Vui lòng thử lại sau ${
          failure.retryAfterSeconds ?? 60
        } giây.`,
      );
      return;
    }
    if (failure.status === 503) {
      setNotice(
        "Hệ thống quản trị chưa được cấu hình trên máy chủ này. Vui lòng liên hệ người vận hành.",
      );
      return;
    }
    if (failure.status === 403) {
      setError(
        "Yêu cầu bị từ chối do origin không hợp lệ. Kiểm tra địa chỉ truy cập rồi thử lại.",
      );
      return;
    }
    setError(failure.message);
  };

  return (
    <div className={`${styles.card} ${styles.narrow}`}>
      {notice ? (
        <p className={`${styles.banner} ${styles.bannerError}`} role="alert">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className={`${styles.banner} ${styles.bannerError}`} role="alert">
          {error}
        </p>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="admin-email">
            Email
          </label>
          <input
            id="admin-email"
            name="email"
            className={styles.input}
            type="email"
            inputMode="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="admin-password">
            Mật khẩu
          </label>
          <input
            id="admin-password"
            name="password"
            className={styles.input}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        <button
          type="submit"
          className={styles.button}
          disabled={submitting || checking}
          aria-busy={submitting}
        >
          {checking ? "Đang kiểm tra phiên…" : submitting ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
      </form>
      <p className={`${styles.hint} ${styles.hintSpaced}`}>
        Chỉ tài khoản quản trị được cấp quyền mới đăng nhập được. Không chia sẻ
        mật khẩu hoặc cookie phiên.
      </p>
    </div>
  );
}
