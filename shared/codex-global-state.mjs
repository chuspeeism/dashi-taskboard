import { readFile, stat } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

export async function readCodexGlobalState(codexStatePath) {
  let state = {};
  let found = false;

  if (!/\.sqlite$/i.test(codexStatePath)) {
    try {
      const parsed = JSON.parse(await readFile(codexStatePath, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        state = parsed;
        found = true;
      }
    } catch {}
  }

  const sqlitePath = /\.sqlite$/i.test(codexStatePath)
    ? codexStatePath
    : /\.json$/i.test(codexStatePath)
      ? codexStatePath.replace(/\.json$/i, ".sqlite")
      : null;

  if (sqlitePath) {
    try {
      await stat(sqlitePath);
      const database = new DatabaseSync(sqlitePath, { readOnly: true });
      try {
        try {
          database.exec("PRAGMA busy_timeout = 1000");
        } catch {}
        const rows = database
          .prepare("SELECT key, value FROM settings WHERE scope = 'global'")
          .all();
        found = true;
        for (const row of rows) {
          if (typeof row?.key !== "string" || typeof row?.value !== "string") continue;
          try {
            state[row.key] = JSON.parse(row.value);
          } catch {}
        }
      } finally {
        database.close();
      }
    } catch {}
  }

  if (!found) {
    throw new Error("Codex global state is unavailable");
  }
  return state;
}
