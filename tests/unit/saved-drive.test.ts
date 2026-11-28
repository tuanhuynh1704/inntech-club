import test from "node:test";
import assert from "node:assert/strict";

import {
  isDriveSnapshotComplete,
  resolveDriveSavedItem,
  type DriveDoc,
} from "../../src/lib/saved/drive-resolve";

const doc: DriveDoc = {
  id: "file-1",
  title: "Đề cương",
  driveUrl: "https://drive.google.com/file/d/file-1/view",
  previewUrl: "https://drive.google.com/file/d/file-1/preview",
  downloadUrl: "https://drive.google.com/uc?export=download&id=file-1",
};

test("snapshot complete = ok && !truncated && failedFolders === 0", () => {
  assert.equal(
    isDriveSnapshotComplete({ status: "ok", truncated: false, failedFolders: 0 }),
    true,
  );
  assert.equal(
    isDriveSnapshotComplete({ status: "ok", truncated: true, failedFolders: 0 }),
    false,
  );
  assert.equal(
    isDriveSnapshotComplete({ status: "ok", truncated: false, failedFolders: 1 }),
    false,
  );
  assert.equal(
    isDriveSnapshotComplete({ status: "error", truncated: false, failedFolders: 0 }),
    false,
  );
  assert.equal(
    isDriveSnapshotComplete({ status: "unconfigured" }),
    false,
  );
});

test("doc tìm thấy → item hợp lệ, không unavailable", () => {
  const item = resolveDriveSavedItem("drive:file-1", [doc], true);
  assert.equal(item.title, doc.title);
  assert.equal(item.href, doc.driveUrl);
  assert.equal(item.unavailable, false);
  assert.equal(item.temporary, false);
  assert.equal(item.group, "Kho tài liệu");
});

test("snapshot chưa complete + không thấy doc → tạm thời không tải được", () => {
  for (const docs of [null, [] as DriveDoc[]]) {
    const item = resolveDriveSavedItem("drive:file-1", docs, false);
    assert.equal(item.title, "Tài liệu tạm thời không tải được");
    assert.equal(item.unavailable, true);
    assert.equal(item.temporary, true);
    assert.equal(item.href, "");
    assert.notEqual(item.title, "Tài liệu không còn trong kho");
  }
});

test("snapshot complete + không thấy doc → không còn trong kho", () => {
  const item = resolveDriveSavedItem("drive:file-1", [doc], true);
  assert.equal(item.title, doc.title);

  const missing = resolveDriveSavedItem("drive:file-9", [doc], true);
  assert.equal(missing.title, "Tài liệu không còn trong kho");
  assert.equal(missing.unavailable, true);
  assert.equal(missing.temporary, false);
  assert.equal(missing.href, "");
});

test("giữ nguyên key và không purge (resolver thuần)", () => {
  const key = "drive:AbC_9-xY";
  const item = resolveDriveSavedItem(key, null, false);
  assert.equal(item.key, key);
});
