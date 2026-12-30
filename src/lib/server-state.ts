import fs from "node:fs/promises";
import path from "node:path";
import type { OperatorPersistedState } from "./draw-sync";

const DATA_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "draw-state.json");

export async function readServerState(): Promise<OperatorPersistedState | null> {
  try {
    const raw = await fs.readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw) as OperatorPersistedState;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") return null;
    throw err;
  }
}

export async function writeServerState(state: OperatorPersistedState): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmpFile, STATE_FILE);
}
