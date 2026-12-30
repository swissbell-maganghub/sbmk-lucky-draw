import crypto from "node:crypto";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 60_000;

interface RateEntry {
  count: number;
  resetAt: number;
}

const failedAttempts = new Map<string, RateEntry>();

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    if (entry) failedAttempts.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function clearLoginFailures(key: string): void {
  failedAttempts.delete(key);
}

export function verifyOperatorPin(pin: string): boolean {
  const storedHash = process.env.OPERATOR_PIN_HASH?.trim() || "";
  if (!storedHash) return false;

  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;

  let storedKey: Buffer;
  try {
    storedKey = Buffer.from(keyHex, "hex");
  } catch {
    return false;
  }
  if (storedKey.length === 0) return false;

  const derivedKey = crypto.scryptSync(pin.trim(), salt, storedKey.length);
  return derivedKey.length === storedKey.length && crypto.timingSafeEqual(derivedKey, storedKey);
}
