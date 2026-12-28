import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { loadDeviceWorkspaces } from "../server/ai-chat-catalog.mjs";
import { createTaskboardServer } from "../server/app.mjs";
import { readCodexGlobalState } from "../shared/codex-global-state.mjs";

async function withTempDir(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "taskboard-global-state-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function writeSqliteSettings(sqlitePath, rows) {
  const database = new DatabaseSync(sqlitePath);
  try {
    database.exec("CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT)");
    const insert = database.prepare("INSERT INTO settings (scope, key, value) VALUES (?, ?, ?)");
    for (const [scope, key, value] of rows) {
      insert.run(scope, key, value);
    }
  } finally {
    database.close();
  }
}

test("readCodexGlobalState reads legacy JSON when no SQLite file exists", async (t) => {
  const directory = await withTempDir(t);
  const statePath = path.join(directory, ".codex-global-state.json");
  await writeFile(statePath, JSON.stringify({
    "local-projects": { p1: { rootPaths: ["/legacy/p1"] } },
  }));

  const state = await readCodexGlobalState(statePath);
  assert.deepEqual(state, {
    "local-projects": { p1: { rootPaths: ["/legacy/p1"] } },
  });
});

test("readCodexGlobalState reads SQLite when JSON file does not exist", async (t) => {
  const directory = await withTempDir(t);
  const jsonPath = path.join(directory, ".codex-global-state.json");
  const sqlitePath = path.join(directory, ".codex-global-state.sqlite");
  writeSqliteSettings(sqlitePath, [
    ["global", "local-projects", JSON.stringify({ p2: { rootPaths: ["/sqlite/p2"] } })],
  ]);

  const fromJsonPath = await readCodexGlobalState(jsonPath);
  assert.deepEqual(fromJsonPath, {
    "local-projects": { p2: { rootPaths: ["/sqlite/p2"] } },
  });

  const fromSqlitePath = await readCodexGlobalState(sqlitePath);
  assert.deepEqual(fromSqlitePath, {
    "local-projects": { p2: { rootPaths: ["/sqlite/p2"] } },
  });
});

test("readCodexGlobalState overlays global SQLite keys over JSON and ignores non-global or invalid rows", async (t) => {
  const directory = await withTempDir(t);
  const jsonPath = path.join(directory, ".codex-global-state.json");
  const sqlitePath = path.join(directory, ".codex-global-state.sqlite");
  await writeFile(jsonPath, JSON.stringify({
    "local-projects": {},
    "untouched-key": { kept: true },
    "bad-override-key": "keep-json",
  }));
  writeSqliteSettings(sqlitePath, [
    ["global", "local-projects", JSON.stringify({ p3: { rootPaths: ["/sqlite/p3"] } })],
    ["project", "local-projects", JSON.stringify({ wrong: { rootPaths: ["/wrong"] } })],
    ["global", "bad-override-key", "{not-json"],
    ["global", "null-value", null],
  ]);

  const state = await readCodexGlobalState(jsonPath);
  assert.deepEqual(state, {
    "local-projects": { p3: { rootPaths: ["/sqlite/p3"] } },
    "untouched-key": { kept: true },
    "bad-override-key": "keep-json",
  });
});

test("readCodexGlobalState throws when neither JSON nor SQLite is available", async (t) => {
  const directory = await withTempDir(t);
  const statePath = path.join(directory, ".codex-global-state.json");
  await assert.rejects(
    () => readCodexGlobalState(statePath),
    /Codex global state is unavailable/,
  );
});

test("loadDeviceWorkspaces and /api/device-workspaces read projects from SQLite", async (t) => {
  const directory = await withTempDir(t);
  const workspaceDir = path.join(directory, "workspace-alpha");
  await mkdir(workspaceDir);

  const jsonPath = path.join(directory, ".codex-global-state.json");
  const sqlitePath = path.join(directory, ".codex-global-state.sqlite");
  await writeFile(jsonPath, JSON.stringify({ "local-projects": {} }));
  writeSqliteSettings(sqlitePath, [
    ["global", "local-projects", JSON.stringify({
      "proj-alpha": { rootPaths: [workspaceDir] },
    })],
  ]);

  const loaded = await loadDeviceWorkspaces(jsonPath, { listProjects: async () => [] });
  assert.equal(loaded.has("proj-alpha"), true);

  const app = createTaskboardServer({
    dataDirectory: directory,
    codexStatePath: jsonPath,
  });
  try {
    const address = await app.listen({ port: 0 });
    const response = await fetch(`http://127.0.0.1:${address.port}/api/device-workspaces`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.workspaces, {
      "proj-alpha": workspaceDir,
    });
  } finally {
    await app.close();
  }
});
