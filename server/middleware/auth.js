import User from '../models/User.js';
import { REFRESHED_TOKEN_HEADER, issueToken, shouldRenewToken, verifyToken } from '../lib/authToken.js';

export function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  User.findById(payload.userId)
    .then((user) => {
      if (!user) {
        return res.status(401).json({ error: 'User not found' });
      }
      req.user = { id: user._id.toString(), email: user.email, name: user.name };
      if (shouldRenewToken(payload)) {
        res.set(REFRESHED_TOKEN_HEADER, issueToken(user._id));
      }
      next();
    })
    .catch(next);
}
