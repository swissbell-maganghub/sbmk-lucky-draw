import fs from "node:fs";
import path from "node:path";
import type { OperatorPersistedState } from "./draw-sync";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "draw-state.db");
/** Storage used before SQLite; imported once into an empty database, then left untouched. */
const LEGACY_JSON_FILE = path.join(DATA_DIR, "draw-state.json");

// @types/node 20 has no node:sqlite types yet
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): unknown;
  };
  close(): void;
}
interface SqliteModule {
  DatabaseSync: new (file: string, options?: { timeout?: number }) => SqliteDb;
}

const globalForDb = globalThis as typeof globalThis & { __beyondStateDb?: SqliteDb };

// ponytail: whole state in one row, last write wins; split into tables if several laptops must edit at once
const UPSERT = `INSERT INTO state (id, json, updated_at) VALUES (1, ?, ?)
  ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`;

function getDb(): SqliteDb {
  if (globalForDb.__beyondStateDb) return globalForDb.__beyondStateDb;

  const sqlite = process.getBuiltinModule("node:sqlite") as SqliteModule | undefined;
  if (!sqlite) throw new Error("SQLite needs Node.js 22.13 or newer.");

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new sqlite.DatabaseSync(DB_FILE, { timeout: 3000 });
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated_at TEXT NOT NULL)"
    );
    if (!db.prepare("SELECT 1 FROM state WHERE id = 1").get() && fs.existsSync(LEGACY_JSON_FILE)) {
      // A broken file must throw: starting empty would silently lose the winners
      const legacy = JSON.parse(fs.readFileSync(LEGACY_JSON_FILE, "utf8"));
      db.prepare(UPSERT).run(JSON.stringify(legacy), new Date().toISOString());
    }
  } catch (err) {
    db.close();
    throw err;
  }
  globalForDb.__beyondStateDb = db;
  return db;
}

export async function readServerState(): Promise<OperatorPersistedState | null> {
  try {
    const row = getDb().prepare("SELECT json FROM state WHERE id = 1").get() as { json: string } | undefined;
    const parsed = row ? (JSON.parse(row.json) as OperatorPersistedState) : null;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (err) {
    console.error("[state] SQLite read failed:", err);
    throw err;
  }
}

export async function writeServerState(state: OperatorPersistedState): Promise<void> {
  try {
    getDb().prepare(UPSERT).run(JSON.stringify(state), new Date().toISOString());
  } catch (err) {
    console.error("[state] SQLite write failed:", err);
    throw err;
  }
}
