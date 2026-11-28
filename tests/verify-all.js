/**
 * Chạy TOÀN BỘ verify script rồi mới aggregate exit code.
 *
 * Lý do: chuỗi `a && b && c` dừng ngay khi verify-library fail vì .env có sẵn
 * trong cây làm việc, khiến verify-reveal và verify-api-surface không bao giờ
 * chạy. Runner này chạy hết, in exit code từng script, và trả exit 1 nếu có
 * bất kỳ script nào fail (không nới guard, không bỏ qua lỗi).
 *
 * Run: node tests/verify-all.js
 */
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const SCRIPTS = [
  "tests/verify-platform.js",
  "tests/verify-exports.js",
  "tests/verify-library.js",
  "tests/verify-reveal.js",
  "tests/verify-api-surface.js",
];

const results = [];
for (const script of SCRIPTS) {
  console.log(`\n=== ${script} ===`);
  const result = spawnSync(process.execPath, [script], {
    cwd: ROOT,
    stdio: "inherit",
  });
  const code = typeof result.status === "number" ? result.status : 1;
  results.push({ script, code });
}

console.log("\n=== verify summary ===");
for (const { script, code } of results) {
  console.log(`${code === 0 ? "OK  " : "FAIL"} ${script} (exit ${code})`);
}

process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;
