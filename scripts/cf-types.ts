/**
 * Runs `cf workers types` when Node.js >= 22.18.0 is available in PATH or in a
 * common local Node directory (via `resolveSupportedNode`).
 *
 * In an environment with no Node >= 22.18 anywhere, `cf` refuses to load
 * `cloudflare.config.ts` on Bun; skip gracefully instead of breaking
 * `bun install` or `bun run typecheck`.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { buildEnvWithNode, resolveSupportedNode } from "./with-node.ts";

const TYPES_PATH = path.resolve(".cloudflare/types/index.d.ts");
const nodeBinary = resolveSupportedNode();

if (!nodeBinary) {
  const status = existsSync(TYPES_PATH)
    ? "using existing .cloudflare/types/index.d.ts"
    : ".cloudflare/types/index.d.ts not found — run with Node.js >= 22.18 once to generate it";
  console.warn(
    `cf workers types: skipped (Node.js >= 22.18 not found; ${status})`,
  );
  process.exit(0);
}

const cfEntry = path.resolve("node_modules/cf/bin/cf");
const result = spawnSync(nodeBinary, [cfEntry, "workers", "types"], {
  stdio: "inherit",
  env: buildEnvWithNode(nodeBinary),
});

if (result.error) {
  console.error(
    `cf workers types: failed to start cf: ${result.error.message}`,
  );
  process.exit(1);
}

process.exit(result.status ?? 1);
