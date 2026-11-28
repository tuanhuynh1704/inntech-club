"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  REQUEST_KINDS,
  STATUS_LABEL,
  asNumber,
  asString,
  deleteRecord,
  formatDateTime,
  listRecords,
  nextStatuses,
  patchStatus,
  session,
  statusesFor,
  type AdminRecord,
  type CollectionName,
} from "@/lib/client/admin";
import { readCsrfToken } from "@/lib/client/api";

import styles from "./admin.module.css";

type AuthState = "checking" | "ready" | "unconfigured" | "login" | "error";

type Props = { collection: CollectionName };

const PAGE_SIZE = 20;

function recordTitle(record: AdminRecord): string {
  return (
    asString(record.name) ||
    asString(record.contactName) ||
    asString(record.company) ||
    asString(record.hoTen) ||
    asString(record.reference) ||
    "—"
  );
}

function detailEntries(record: AdminRecord): { key: string; value: string }[] {
  const hidden = new Set(["id"]);
  return Object.entries(record)
    .filter(([key]) => !hidden.has(key))
    .map(([key, value]) => ({
      key,
      value:
        value === null || value === undefined
          ? "—"
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value),
    }));
}

export default function AdminCollection({ collection }: Props) {
  const router = useRouter();
  const [auth, setAuth] = useState<AuthState>("checking");
  const [items, setItems] = useState<AdminRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const statusOptions = statusesFor(collection);
  const cursor = cursorStack[cursorStack.length - 1] ?? null;

  useEffect(() => {
    let active = true;
    session().then((result) => {
      if (!active) return;
      if (result.ok) {
        setAuth("ready");
        return;
      }
      if (result.error.status === 401) {
        setAuth("login");
        router.replace("/admin/login");
        return;
      }
      if (result.error.status === 503) {
        setAuth("unconfigured");
        return;
      }
      setAuth("error");
      setError(result.error.message);
    });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (auth !== "ready") return;
    let active = true;
    listRecords(collection, {
      status: status || undefined,
      kind: collection === "requests" ? kind || undefined : undefined,
      cursor,
      limit: PAGE_SIZE,
    }).then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.ok) {
        setItems(Array.isArray(result.data.items) ? result.data.items : []);
        setNextCursor(
          typeof result.data.nextCursor === "string" ? result.data.nextCursor : null,
        );
        return;
      }
      if (result.error.status === 401) {
        setAuth("login");
        router.replace("/admin/login");
        return;
      }
      if (result.error.status === 503) {
        setAuth("unconfigured");
        return;
      }
      setError(result.error.message);
    });
    return () => {
      active = false;
    };
  }, [auth, collection, status, kind, cursor, reloadToken, router]);

  const reload = useCallback(() => {
    setExpanded(null);
    setLoading(true);
    setError(null);
    setReloadToken((value) => value + 1);
  }, []);

  const changeFilter = (next: { status?: string; kind?: string }) => {
    if (next.status !== undefined) setStatus(next.status);
    if (next.kind !== undefined) setKind(next.kind);
    setCursorStack([null]);
    setExpanded(null);
    setNotice(null);
    setLoading(true);
    setError(null);
  };

  const toggleDetail = (id: string, record: AdminRecord) => {
    setExpanded((current) => (current === id ? null : id));
    setStatusDraft((current) => ({
      ...current,
      [id]: current[id] ?? asString(record.status),
    }));
  };

  const handlePatch = async (record: AdminRecord) => {
    const id = asString(record.id);
    const expectedVersion = asNumber(record.version);
    const target = statusDraft[id] ?? asString(record.status);
    if (!id || expectedVersion === null) {
      setError("Bản ghi thiếu id hoặc version; không thể cập nhật.");
      return;
    }
    if (!readCsrfToken()) {
      setError(
        "Không tìm thấy CSRF token của phiên. Vui lòng đăng nhập lại trước khi cập nhật.",
      );
      return;
    }

    setBusyId(id);
    setError(null);
    setNotice(null);
    const result = await patchStatus(collection, id, target, expectedVersion);
    setBusyId(null);

    if (result.ok) {
      setNotice(
        `Đã cập nhật trạng thái ${asString(record.reference) || id} thành “${
          STATUS_LABEL[target] ?? target
        }”.`,
      );
      reload();
      return;
    }

    const failure = result.error;
    if (failure.status === 401) {
      setAuth("login");
      router.replace("/admin/login");
      return;
    }
    if (failure.status === 409) {
      setError(
        "Dữ liệu đã thay đổi ở nơi khác. Danh sách sẽ được tải lại — kiểm tra rồi thao tác lại.",
      );
      reload();
      return;
    }
    if (failure.status === 403) {
      setError(
        "Yêu cầu bị từ chối (CSRF/origin). Vui lòng đăng nhập lại rồi thử lại.",
      );
      return;
    }
    if (failure.status === 404) {
      setError("Bản ghi không còn tồn tại. Danh sách sẽ được tải lại.");
      reload();
      return;
    }
    setError(failure.message);
  };

  const handleDelete = async (record: AdminRecord) => {
    const id = asString(record.id);
    if (!id) return;
    if (!readCsrfToken()) {
      setError(
        "Không tìm thấy CSRF token của phiên. Vui lòng đăng nhập lại trước khi xoá.",
      );
      return;
    }
    const label = asString(record.reference) || id;
    const confirmed = window.confirm(
      `Xoá vĩnh viễn bản ghi ${label}? Thao tác này không hoàn tác được.`,
    );
    if (!confirmed) return;

    setBusyId(id);
    setError(null);
    setNotice(null);
    const result = await deleteRecord(collection, id);
    setBusyId(null);

    if (result.ok) {
      setNotice(`Đã xoá bản ghi ${label}.`);
      reload();
      return;
    }
    const failure = result.error;
    if (failure.status === 401) {
      setAuth("login");
      router.replace("/admin/login");
      return;
    }
    if (failure.status === 404) {
      setError("Bản ghi không còn tồn tại. Danh sách sẽ được tải lại.");
      reload();
      return;
    }
    if (failure.status === 403) {
      setError(
        "Yêu cầu bị từ chối (CSRF/origin). Vui lòng đăng nhập lại rồi thử lại.",
      );
      return;
    }
    setError(failure.message);
  };

  if (auth === "checking") {
    return (
      <p className={styles.hint} role="status">
        Đang kiểm tra phiên đăng nhập…
      </p>
    );
  }

  if (auth === "login") {
    return (
      <p className={styles.hint} role="status">
        Phiên đăng nhập không hợp lệ. Đang chuyển đến trang đăng nhập…
      </p>
    );
  }

  if (auth === "unconfigured") {
    return (
      <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
        Hệ thống quản trị chưa được cấu hình trên máy chủ này (thiếu Supabase
        hoặc cấu hình liên quan). Vui lòng liên hệ người vận hành.
      </div>
    );
  }

  if (auth === "error") {
    return (
      <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
        {error ?? "Không kiểm tra được phiên đăng nhập."}
        <div className={styles.hintSpaced}>
          <button
            type="button"
            className={styles.buttonSecondary}
            onClick={() => window.location.reload()}
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  const pageNumber = cursorStack.length;

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`filter-status-${collection}`}>
            Trạng thái
          </label>
          <select
            id={`filter-status-${collection}`}
            className={styles.select}
            value={status}
            onChange={(event) => changeFilter({ status: event.target.value })}
          >
            <option value="">Tất cả</option>
            {statusOptions.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value] ?? value}
              </option>
            ))}
          </select>
        </div>

        {collection === "requests" ? (
          <div className={styles.field}>
            <label className={styles.label} htmlFor="filter-kind">
              Loại yêu cầu
            </label>
            <select
              id="filter-kind"
              className={styles.select}
              value={kind}
              onChange={(event) => changeFilter({ kind: event.target.value })}
            >
              <option value="">Tất cả</option>
              {REQUEST_KINDS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className={styles.toolbarSpacer} />
        <button
          type="button"
          className={styles.buttonSecondary}
          onClick={reload}
          disabled={loading}
        >
          {loading ? "Đang tải…" : "Làm mới"}
        </button>
      </div>

      {notice ? (
        <p className={`${styles.banner} ${styles.bannerSuccess}`} role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className={`${styles.banner} ${styles.bannerError}`} role="alert">
          {error}
        </p>
      ) : null}

      {loading && items.length === 0 ? (
        <p className={styles.hint} role="status">
          Đang tải danh sách…
        </p>
      ) : null}

      {!loading && items.length === 0 ? (
        <p className={styles.empty}>
          Không có bản ghi nào khớp bộ lọc hiện tại.
        </p>
      ) : null}

      {items.length > 0 ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>
              Danh sách {collection === "requests" ? "yêu cầu" : "hồ sơ ứng tuyển"}
            </caption>
            <thead>
              <tr>
                <th scope="col">Mã</th>
                {collection === "requests" ? <th scope="col">Loại</th> : null}
                <th scope="col">Người gửi</th>
                <th scope="col">Email</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thời gian</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((record, index) => {
                const id = asString(record.id);
                const reference = asString(record.reference) || id;
                const isOpen = expanded === id;
                const currentStatus = asString(record.status);
                const options = nextStatuses(collection, currentStatus);
                const canMove = options.length > 1;
                return (
                  <Fragment key={id || `row-${index}`}>
                    <tr>
                      <td className={styles.mono}>{reference}</td>
                      {collection === "requests" ? (
                        <td>{asString(record.kind)}</td>
                      ) : null}
                      <td>{recordTitle(record)}</td>
                      <td>{asString(record.email)}</td>
                      <td>
                        <span className={styles.badge}>
                          {STATUS_LABEL[currentStatus] ?? currentStatus}
                        </span>
                      </td>
                      <td className={styles.mono}>
                        {formatDateTime(record.created_at)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.buttonSecondary}
                          aria-expanded={isOpen}
                          aria-controls={`detail-${id}`}
                          onClick={() => toggleDetail(id, record)}
                        >
                          {isOpen ? "Thu gọn" : "Xem chi tiết"}
                        </button>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr className={styles.detailRow} id={`detail-${id}`}>
                        <td colSpan={collection === "requests" ? 7 : 6}>
                          <div className={styles.detailGrid}>
                            {detailEntries(record).map((entry) => (
                              <div className={styles.detailItem} key={entry.key}>
                                <span className={styles.detailLabel}>
                                  {entry.key}
                                </span>
                                <span className={styles.detailValue}>
                                  {entry.value}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className={styles.detailActions}>
                            <div className={styles.field}>
                              <label
                                className={styles.label}
                                htmlFor={`status-${id}`}
                              >
                                Chuyển trạng thái
                              </label>
                              <select
                                id={`status-${id}`}
                                className={styles.select}
                                value={statusDraft[id] ?? currentStatus}
                                disabled={!canMove || busyId === id}
                                onChange={(event) =>
                                  setStatusDraft((current) => ({
                                    ...current,
                                    [id]: event.target.value,
                                  }))
                                }
                              >
                                {options.map((value) => (
                                  <option key={value} value={value}>
                                    {STATUS_LABEL[value] ?? value}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <button
                              type="button"
                              className={styles.button}
                              disabled={!canMove || busyId === id}
                              onClick={() => handlePatch(record)}
                            >
                              {busyId === id ? "Đang lưu…" : "Lưu trạng thái"}
                            </button>
                            <button
                              type="button"
                              className={styles.buttonDanger}
                              disabled={busyId === id}
                              onClick={() => handleDelete(record)}
                            >
                              {busyId === id ? "Đang xử lý…" : "Xoá bản ghi"}
                            </button>
                          </div>
                          {!canMove ? (
                            <p className={styles.hintSpaced}>
                              Trạng thái này không còn bước chuyển tiếp hợp lệ.
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className={styles.pager}>
        <button
          type="button"
          className={styles.buttonSecondary}
          disabled={cursorStack.length <= 1 || loading}
          onClick={() => {
            setLoading(true);
            setCursorStack((current) => current.slice(0, Math.max(1, current.length - 1)));
          }}
        >
          Trang trước
        </button>
        <span className={styles.hint}>Trang {pageNumber}</span>
        <button
          type="button"
          className={styles.buttonSecondary}
          disabled={!nextCursor || loading}
          onClick={() => {
            if (!nextCursor) return;
            setLoading(true);
            setCursorStack((current) => [...current, nextCursor]);
          }}
        >
          Trang sau
        </button>
      </div>
    </div>
  );
}
