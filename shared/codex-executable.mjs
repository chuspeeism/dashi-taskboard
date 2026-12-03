import { accessSync, constants } from "node:fs";
import os from "node:os";
import path from "node:path";

function executableFile(candidate) {
  try {
    accessSync(candidate, constants.X_OK);
    return candidate;
  } catch {
    return null;
  }
}

function executableOnPath(env, platform) {
  for (const directory of (env.PATH || "").split(path.delimiter)) {
    if (!directory) continue;
    if (platform === "win32") {
      const nativeExecutable = executableFile(path.join(directory, "codex.exe"));
      if (nativeExecutable) return nativeExecutable;

      const npmEntry = executableFile(path.join(
        directory,
        "node_modules",
        "@openai",
        "codex",
        "bin",
        "codex.js",
      ));
      if (npmEntry) return npmEntry;
      continue;
    }

    const executable = executableFile(path.join(directory, "codex"));
    if (executable) return executable;
  }
  return null;
}

export function codexExecutableInApp(appPath, platform = process.platform) {
  if (platform === "win32") {
    return path.win32.join(path.win32.dirname(appPath), "resources", "codex.exe");
  }
  if (platform === "linux") return "/usr/lib/chatgpt/resources/codex";
  return path.join(appPath, "Contents", "Resources", "codex");
}

// Newer ChatGPT.app builds ship the CLI one level deeper. Both layouts are
// checked wherever the app bundle is scanned.
const DARWIN_APP_BUNDLED_CLI_CANDIDATES = (appPath) => [
  path.join(appPath, "Contents", "Resources", "codex"),
  path.join(
    appPath,
    "Contents",
    "Resources",
    "codex-cli",
    "CodexCLI.app",
    "Contents",
    "MacOS",
    "codex",
  ),
];

// The bare-"codex" fallback is warned about at most once per process: callers
// spawn the resolved name and report ENOENT on their own, so a warn per
// resolution would stack up across quota checks and catalog discovery.
let warnedBareCodexFallback = false;

export function resolveCodexExecutable({
  explicit = process.env.CODEX_EXECUTABLE,
  appPath,
  env = process.env,
  platform = process.platform,
  homeDirectory = os.homedir(),
} = {}) {
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();

  if (appPath) {
    const bundled = executableFile(codexExecutableInApp(appPath, platform));
    if (bundled) return bundled;
    if (platform === "darwin") {
      const deepBundled = executableFile(DARWIN_APP_BUNDLED_CLI_CANDIDATES(appPath)[1]);
      if (deepBundled) return deepBundled;
    }
  }

  const installedCli = executableOnPath(env, platform);
  if (installedCli) return installedCli;

  if (platform === "darwin") {
    for (const applicationDirectory of ["/Applications", path.join(homeDirectory, "Applications")]) {
      for (const applicationName of ["ChatGPT.app", "Codex.app"]) {
        const appPath = path.join(applicationDirectory, applicationName);
        for (const candidate of DARWIN_APP_BUNDLED_CLI_CANDIDATES(appPath)) {
          const bundled = executableFile(candidate);
          if (bundled) return bundled;
        }
      }
    }
  }

  // Every caller spawns the resolved executable and reports ENOENT on its own,
  // so a warn per resolution would stack up across quota checks and catalog
  // discovery. Log the diagnosis once per process instead.
  if (!warnedBareCodexFallback) {
    warnedBareCodexFallback = true;
    console.warn(
      "[codex-executable] Codex CLI not found: no CODEX_EXECUTABLE override, no entry on PATH, and no bundled CLI in the ChatGPT/Codex app bundles. Falling back to the bare name \"codex\"; spawns will fail with ENOENT until the CLI is installed or CODEX_EXECUTABLE is set.",
    );
  }
  return "codex";
}
