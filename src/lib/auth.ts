export const SESSION_COOKIE_NAME = "beyond2027_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface SessionPayload {
  sub: string;
  role: "operator";
  iat: number;
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getAuthSecret(): string | null {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 16) return null;
  return secret;
}

export function isAuthConfigured(): { ok: boolean; reason?: string } {
  const pinHash = process.env.OPERATOR_PIN_HASH?.trim();
  const secret = getAuthSecret();

  if (!pinHash || !pinHash.includes(":")) {
    return { ok: false, reason: "OPERATOR_PIN_HASH is not configured in .env.local." };
  }
  if (!secret) {
    return { ok: false, reason: "AUTH_SECRET (min 16 characters) is required in .env.local." };
  }
  return { ok: true };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function signSessionToken(
  subject = "operator",
  secretOverride?: string
): Promise<string> {
  const secret = secretOverride ?? getAuthSecret();
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET (min 16 characters) is required.");
  }

  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: subject,
    role: "operator",
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };

  const payloadEncoded = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadEncoded)
  );
  const sigEncoded = bytesToBase64Url(new Uint8Array(signature));
  return `${payloadEncoded}.${sigEncoded}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  secretOverride?: string
): Promise<SessionPayload | null> {
  if (!token) return null;
  const secret = secretOverride ?? getAuthSecret();
  if (!secret || secret.length < 16) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  if (token.indexOf(".", dotIdx + 1) !== -1) return null;

  const payloadEncoded = token.slice(0, dotIdx);
  const sigEncoded = token.slice(dotIdx + 1);
  const providedSig = base64UrlToBytes(sigEncoded);
  if (!providedSig) return null;

  const key = await importHmacKey(secret);
  const expectedSig = new Uint8Array(
    await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(payloadEncoded))
  );

  if (!constantTimeEqual(providedSig, expectedSig)) return null;

  const payloadBytes = base64UrlToBytes(payloadEncoded);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(decoder.decode(payloadBytes)) as Partial<SessionPayload>;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      parsed.role !== "operator" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= now
    ) {
      return null;
    }
    return parsed as SessionPayload;
  } catch {
    return null;
  }
}
