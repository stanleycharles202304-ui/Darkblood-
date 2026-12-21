// Password hashing, tokens, reset codes and unsubscribe signatures.
import crypto from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, saltlen: 16 };

function scrypt(password, salt, { N, r, p, keylen }) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key));
  });
}

/** -> "scrypt$16384$8$1$<salt b64>$<key b64>" */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(SCRYPT.saltlen);
  const key = await scrypt(String(password).normalize("NFKC"), salt, SCRYPT);
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, "base64");
  let actual;
  try {
    actual = await scrypt(String(password).normalize("NFKC"), Buffer.from(saltB64, "base64"),
      { N: Number(N), r: Number(r), p: Number(p), keylen: expected.length });
  } catch { return false; }
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Used when a login names no account, so the answer takes as long as a real check.
let dummyHash = null;
export async function burnPasswordCheck(password) {
  dummyHash ??= await hashPassword("xeroyo-dummy-password");
  await verifyPassword(password, dummyHash);
  return false;
}

export const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const newId = (prefix, bytes = 9) => prefix + crypto.randomBytes(bytes).toString("base64url");

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newResetCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s;
}
/** People type codes with spaces, dashes or lowercase; accept that. */
export const normalizeCode = (code) => String(code ?? "").toUpperCase().replace(/[\s-]/g, "");
export const hashCode = (userId, code) => sha256(`reset:${userId}:${normalizeCode(code)}`);

export function safeEqualHex(a, b) {
  const x = Buffer.from(String(a), "utf8");
  const y = Buffer.from(String(b), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const unsubscribeToken = (secret, userId) =>
  crypto.createHmac("sha256", secret).update(String(userId)).digest("hex");
export const checkUnsubscribeToken = (secret, userId, token) =>
  !!userId && !!token && safeEqualHex(unsubscribeToken(secret, userId), token);

/** "alex@example.com" -> "al***@example.com" */
export function maskEmail(email) {
  const [local, domain] = String(email).split("@");
  const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${keep}***@${domain}`;
}
