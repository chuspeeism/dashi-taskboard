import assert from "node:assert/strict";
import { chmod, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { resolveCodexExecutable } from "../shared/codex-executable.mjs";
import { executableCommand } from "../shared/executable-command.mjs";

// macOS GUI apps get a minimal PATH, so the darwin fallback scans app bundles.
// All parameters are injectable, so these run on any platform.
async function makeDarwinHome(options = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), "codex-executable-darwin-"));
  const paths = {};
  if (options.legacy !== false) {
    paths.legacy = path.join(
      home,
      "Applications",
      "ChatGPT.app",
      "Contents",
      "Resources",
      "codex",
    );
  }
  if (options.newLayout !== false) {
    paths.newLayout = path.join(
      home,
      "Applications",
      "ChatGPT.app",
      "Contents",
      "Resources",
      "codex-cli",
      "CodexCLI.app",
      "Contents",
      "MacOS",
      "codex",
    );
  }
  for (const cli of Object.values(paths)) {
    await mkdir(path.dirname(cli), { recursive: true });
    await writeFile(cli, "");
    await chmod(cli, 0o755);
  }
  return { home, paths };
}

test("darwin app-bundle scan finds the codex-cli layout of newer ChatGPT.app builds", async () => {
  const { home, paths } = await makeDarwinHome({ legacy: false });
  try {
    const executable = resolveCodexExecutable({
      explicit: "",
      env: { PATH: "/usr/bin:/bin" },
      platform: "darwin",
      homeDirectory: home,
    });
    assert.equal(executable, paths.newLayout);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});

test("darwin app-bundle scan still finds the legacy Resources/codex layout", async () => {
  const { home, paths } = await makeDarwinHome({ newLayout: false });
  try {
    const executable = resolveCodexExecutable({
      explicit: "",
      env: { PATH: "/usr/bin:/bin" },
      platform: "darwin",
      homeDirectory: home,
    });
    assert.equal(executable, paths.legacy);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});

test("darwin app-bundle scan prefers the legacy CLI when both layouts exist", async () => {
  const { home, paths } = await makeDarwinHome();
  try {
    const executable = resolveCodexExecutable({
      explicit: "",
      env: { PATH: "/usr/bin:/bin" },
      platform: "darwin",
      homeDirectory: home,
    });
    assert.equal(executable, paths.legacy);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});

test("darwin resolution falls back to the bare name when no bundle carries the CLI", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "codex-executable-darwin-"));
  try {
    const executable = resolveCodexExecutable({
      explicit: "",
      env: { PATH: "/usr/bin:/bin" },
      platform: "darwin",
      homeDirectory: home,
    });
    assert.equal(executable, "codex");
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});

test("Windows PATH resolves the npm Codex shim to its Node entry", {
  skip: process.platform !== "win32",
}, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "codex-executable-test-"));
  try {
    const npmEntry = path.join(
      directory,
      "node_modules",
      "@openai",
      "codex",
      "bin",
      "codex.js",
    );
    await mkdir(path.dirname(npmEntry), { recursive: true });
    await Promise.all([
      writeFile(path.join(directory, "codex"), "#!/bin/sh\n"),
      writeFile(path.join(directory, "codex.cmd"), "@echo off\r\n"),
      writeFile(npmEntry, ""),
    ]);

    const executable = resolveCodexExecutable({
      explicit: "",
      env: { PATH: directory },
      platform: "win32",
    });
    assert.equal(executable, npmEntry);
    assert.deepEqual(executableCommand(executable, ["debug", "models"]), {
      executable: process.execPath,
      args: [npmEntry, "debug", "models"],
    });
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
