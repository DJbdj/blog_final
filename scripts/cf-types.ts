/**
 * Runs `cf workers types` when Node.js >= 22.18.0 is available in PATH
 * (such as on Cloudflare Workers Builds or CI).
 *
 * In a Bun-only local environment without Node in PATH, `cf` refuses to load
 * `cloudflare.config.ts` on Bun; skip gracefully instead of breaking
 * `bun install` or `bun run typecheck`.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const TYPES_PATH = path.resolve(".cloudflare/types/index.d.ts");

function hasSupportedNode(): boolean {
  const probe = spawnSync("node", ["-v"], { encoding: "utf8" });
  if (probe.status !== 0 || !probe.stdout) return false;
  const match = /^v(\d+)\.(\d+)\./.exec(probe.stdout.trim());
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return major > 22 || (major === 22 && minor >= 18);
}

if (!hasSupportedNode()) {
  const status = existsSync(TYPES_PATH)
    ? "using existing .cloudflare/types/index.d.ts"
    : ".cloudflare/types/index.d.ts not found — run with Node.js >= 22.18 once to generate it";
  console.warn(
    `cf workers types: skipped (Node.js >= 22.18 not found in PATH; ${status})`,
  );
  process.exit(0);
}

const cfEntry = path.resolve("node_modules/cf/bin/cf");
const result = spawnSync("node", [cfEntry, "workers", "types"], {
  stdio: "inherit",
});

if (result.error) {
  console.error(
    `cf workers types: failed to start cf: ${result.error.message}`,
  );
  process.exit(1);
}

process.exit(result.status ?? 1);
