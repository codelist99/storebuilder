import crypto from "node:crypto";

export const APP_SESSION_COOKIE = "buildmystore_app_session";

function signingKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters");
  return secret;
}

export function createAppSession(shop: string, lifetimeSeconds = 60 * 60 * 8) {
  const expires = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  const encodedShop = Buffer.from(shop, "utf8").toString("base64url");
  const payload = `${encodedShop}.${expires}`;
  const signature = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyAppSession(value: string | undefined, expectedShop: string) {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [encodedShop, expiresText, supplied] = parts;
  const expires = Number(expiresText);
  const payload = `${encodedShop}.${expiresText}`;
  const expected = crypto.createHmac("sha256", signingKey()).update(payload).digest("base64url");
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) return false;
  const shop = Buffer.from(encodedShop, "base64url").toString("utf8");
  return shop === expectedShop && Number.isFinite(expires) && expires >= Math.floor(Date.now() / 1000);
}
