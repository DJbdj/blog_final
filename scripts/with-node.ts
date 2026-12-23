/**
 * Resolves a Node.js >= 22.18.0 binary (from PATH or common local install
 * directories when running in a Bun-only shell) and runs CLI tools whose
 * Cloudflare plugins require Node's module loader (`cloudflare.config.ts`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const KNOWN_CLI_ENTRIES: Record<string, string> = {
  cf: "node_modules/cf/bin/cf",
  vite: "node_modules/vite/bin/vite.js",
  vitest: "node_modules/vitest/vitest.mjs",
};

function parseNodeVersion(output: string): [number, number, number] | null {
  const match = /^v(\d+)\.(\d+)\.(\d+)/.exec(output.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isSupportedVersion(version: [number, number, number]): boolean {
  const [major, minor] = version;
  return major > 22 || (major === 22 && minor >= 18);
}

function probeNodeBinary(binary: string): [number, number, number] | null {
  const probe = spawnSync(binary, ["-v"], { encoding: "utf8" });
  if (probe.status !== 0 || !probe.stdout) return null;
  const parsed = parseNodeVersion(probe.stdout);
  return parsed && isSupportedVersion(parsed) ? parsed : null;
}

function collectVersionedSubdirs(parentDir: string, exeName: string): string[] {
  if (!existsSync(parentDir)) return [];
  try {
    return readdirSync(parentDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(parentDir, entry.name, exeName))
      .filter((candidate) => existsSync(candidate));
  } catch {
    return [];
  }
}

export function resolveSupportedNode(): string | null {
  if (process.env.NODE_BINARY && probeNodeBinary(process.env.NODE_BINARY)) {
    return process.env.NODE_BINARY;
  }
  if (probeNodeBinary("node")) {
    return "node";
  }

  const isWin = process.platform === "win32";
  const exe = isWin ? "node.exe" : "bin/node";
  const home = homedir();
  const candidates: string[] = [];

  if (isWin) {
    candidates.push(
      ...collectVersionedSubdirs(path.join(home, ".cherrystudio", "bin"), exe),
      path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs", exe),
      path.join(process.env.LOCALAPPDATA || "", "Programs", "nodejs", exe),
      path.join(home, ".volta", "bin", exe),
      path.join(home, "scoop", "apps", "nodejs", "current", exe),
      path.join(home, "scoop", "apps", "nodejs-lts", "current", exe),
      ...collectVersionedSubdirs(
        path.join(process.env.APPDATA || "", "nvm"),
        exe,
      ),
      ...collectVersionedSubdirs(
        path.join(process.env.LOCALAPPDATA || "", "fnm_multishells"),
        exe,
      ),
    );
  } else {
    candidates.push(
      path.join(home, ".volta", "bin", "node"),
      "/usr/local/bin/node",
      "/opt/homebrew/bin/node",
      ...collectVersionedSubdirs(
        path.join(home, ".nvm", "versions", "node"),
        exe,
      ),
    );
  }

  let best: { binary: string; version: [number, number, number] } | null = null;
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    const version = probeNodeBinary(candidate);
    if (!version) continue;
    if (
      !best ||
      version[0] > best.version[0] ||
      (version[0] === best.version[0] && version[1] > best.version[1]) ||
      (version[0] === best.version[0] &&
        version[1] === best.version[1] &&
        version[2] > best.version[2])
    ) {
      best = { binary: candidate, version };
    }
  }

  return best?.binary ?? null;
}

export function buildEnvWithNode(nodeBinary: string): NodeJS.ProcessEnv {
  if (nodeBinary === "node") return process.env;
  const nodeDir = path.dirname(nodeBinary);
  const pathKey =
    Object.keys(process.env).find((key) => key.toLowerCase() === "path") ??
    "PATH";
  const currentPath = process.env[pathKey] ?? "";
  return {
    ...process.env,
    [pathKey]: currentPath
      ? `${nodeDir}${path.delimiter}${currentPath}`
      : nodeDir,
  };
}

function main() {
  const args = process.argv.slice(2);
  const nodeBinary = resolveSupportedNode();

  if (args[0] === "--check") {
    process.exit(nodeBinary ? 0 : 1);
  }

  const [tool, ...toolArgs] = args;
  if (!tool) {
    console.error("usage: bun scripts/with-node.ts <--check | tool [...args]>");
    process.exit(2);
  }

  if (!nodeBinary) {
    console.error(
      `${tool}: Node.js >= 22.18.0 was not found in PATH or common local install directories.`,
    );
    process.exit(1);
  }

  const env = buildEnvWithNode(nodeBinary);
  const entry = KNOWN_CLI_ENTRIES[tool];
  const resolvedEntry = entry ? path.resolve(entry) : null;

  const result =
    resolvedEntry && existsSync(resolvedEntry)
      ? spawnSync(nodeBinary, [resolvedEntry, ...toolArgs], {
          stdio: "inherit",
          env,
        })
      : spawnSync(tool, toolArgs, {
          stdio: "inherit",
          env,
          shell: process.platform === "win32",
        });

  if (result.error) {
    console.error(`${tool}: failed to start: ${result.error.message}`);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
