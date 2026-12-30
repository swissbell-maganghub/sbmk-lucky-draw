import crypto from "node:crypto";

const pin = process.argv[2]?.trim();

if (!pin || !/^\d{4,12}$/.test(pin)) {
  console.error("Usage: node scripts/hash-password.mjs \"123456\" (4 sampai 12 digit angka)");
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString("hex");
const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
const secret = crypto.randomBytes(32).toString("hex");

console.log(`OPERATOR_PIN_HASH=${salt}:${derived}`);
console.log(`AUTH_SECRET=${secret}`);
