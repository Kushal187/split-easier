import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is required in .env');
}

// Sliding session: a token lives this long without use, and is reissued while the app is in use.
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '60d';
const RENEW_AFTER_SECONDS = 24 * 60 * 60;

export const REFRESHED_TOKEN_HEADER = 'X-Refreshed-Token';

export function issueToken(userId) {
  return jwt.sign({ userId: String(userId) }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function shouldRenewToken(payload) {
  if (!payload?.iat) return true;
  return Math.floor(Date.now() / 1000) - payload.iat >= RENEW_AFTER_SECONDS;
}
