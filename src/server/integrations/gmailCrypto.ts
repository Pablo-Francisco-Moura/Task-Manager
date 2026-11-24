import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { GMAIL_ENCRYPTION_ALGORITHM } from "@/constants/gmail";

function decodeKey(name: string): Buffer {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);

  let key: Buffer;
  if (/^[a-f0-9]{64}$/i.test(value)) {
    key = Buffer.from(value, "hex");
  } else {
    key = Buffer.from(value, "base64");
  }

  if (key.length !== 32) {
    throw new Error(`${name} must contain a 32-byte key`);
  }
  return key;
}

export function encryptGmailToken(token: string): string {
  const key = decodeKey("GMAIL_TOKEN_ENCRYPTION_KEY");
  const iv = randomBytes(12);
  const cipher = createCipheriv(GMAIL_ENCRYPTION_ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [iv, tag, ciphertext]
    .map((part) => part.toString("base64"))
    .join(".");
}

export function decryptGmailToken(payload: string): string {
  const key = decodeKey("GMAIL_TOKEN_ENCRYPTION_KEY");
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted Gmail token");

  const [iv, tag, ciphertext] = parts.map((part) =>
    Buffer.from(part, "base64"),
  );
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invalid encrypted Gmail token");
  }

  const decipher = createDecipheriv(GMAIL_ENCRYPTION_ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function hashOAuthState(state: string): string {
  const secret = process.env.GMAIL_OAUTH_STATE_SECRET;
  if (!secret) throw new Error("GMAIL_OAUTH_STATE_SECRET is not configured");
  return createHmac("sha256", secret).update(state).digest("hex");
}

export function verifyOAuthState(
  provided: string,
  storedHash: string,
): boolean {
  const providedHash = hashOAuthState(provided);
  const providedBuffer = Buffer.from(providedHash);
  const storedBuffer = Buffer.from(storedHash);
  return (
    providedBuffer.length === storedBuffer.length &&
    timingSafeEqual(providedBuffer, storedBuffer)
  );
}

export function verifyInternalSecret(
  provided: string | undefined,
  expectedName = "GMAIL_SYNC_CRON_SECRET",
): boolean {
  const expected = process.env[expectedName];
  if (!provided || !expected) return false;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

export function validateSecretKey(name: string): boolean {
  try {
    decodeKey(name);
    return true;
  } catch {
    return false;
  }
}

export function fingerprintEmail(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}
