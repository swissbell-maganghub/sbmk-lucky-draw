// Self-check for src/lib/server-state.ts, in a temp folder: node scripts/test-server-state.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const source = pathToFileURL(path.resolve(import.meta.dirname, "../src/lib/server-state.ts")).href;
const home = process.cwd();
let run = 0;

/** Loads the module as a fresh server process would, with its own data folder. */
async function start(dir) {
  globalThis.__beyondStateDb?.close();
  delete globalThis.__beyondStateDb;
  process.chdir(dir);
  return import(`${source}?run=${(run += 1)}`);
}
function tempDir(json) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "draw-state-"));
  fs.mkdirSync(path.join(dir, "data"));
  if (json !== undefined) fs.writeFileSync(path.join(dir, "data/draw-state.json"), json);
  return dir;
}

const old = { prizes: [{ id: "a" }], rooms: [{ roomNo: "101" }], winners: [] };
const next = { ...old, winners: [{ roomNo: "101" }] };
const migrated = tempDir(JSON.stringify(old));
const empty = tempDir();
const broken = tempDir("{ broken");

let db = await start(migrated);
assert.deepEqual(await db.readServerState(), old, "imports the old JSON");
await db.writeServerState(next);
db = await start(migrated);
assert.deepEqual(await db.readServerState(), next, "keeps saves after restart, no second import");

db = await start(empty);
assert.equal(await db.readServerState(), null, "empty start");

db = await start(broken);
console.error = () => {};
await assert.rejects(db.readServerState(), "broken JSON is an error");
await assert.rejects(db.writeServerState(old), "broken JSON is never overwritten by a save");

globalThis.__beyondStateDb?.close();
process.chdir(home);
for (const dir of [migrated, empty, broken]) fs.rmSync(dir, { recursive: true, force: true });
console.log("server-state OK");
