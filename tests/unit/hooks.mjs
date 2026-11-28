import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, "..", "..", "src");
const ROOT = path.resolve(here, "..", "..");

function withTs(base) {
  if (existsSync(base) && !base.endsWith(path.sep)) {
    try {
      const stat = existsSync(base);
      if (stat && base.match(/\.(ts|tsx|mts|cts|js|mjs|cjs|json)$/)) return base;
    } catch {}
  }
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const resolved = withTs(path.join(SRC, specifier.slice(2)));
    if (resolved) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const base = path.resolve(parentDir, specifier);
    if (!/\.(ts|tsx|mts|cts|js|mjs|cjs|json)$/.test(specifier)) {
      const resolved = withTs(base);
      if (resolved) {
        return { url: pathToFileURL(resolved).href, shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}
