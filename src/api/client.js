let authToken = null;
let onTokenRefreshed = null;
let onUnauthorized = null;

export function setAuthToken(token) {
  authToken = token;
}

export function getAuthToken() {
  return authToken;
}

/** Register callbacks for a renewed session token and for a session the server rejected. */
export function setAuthHandlers({ tokenRefreshed, unauthorized } = {}) {
  onTokenRefreshed = tokenRefreshed || null;
  onUnauthorized = unauthorized || null;
}

async function request(path, options = {}) {
  const url = path.startsWith('http') ? path : `/api${path}`;
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  const sentToken = authToken;
  if (sentToken) {
    headers.Authorization = `Bearer ${sentToken}`;
  }
  const res = await fetch(url, { ...options, headers });

  const refreshedToken = res.headers.get('X-Refreshed-Token');
  if (refreshedToken && sentToken && authToken === sentToken) {
    authToken = refreshedToken;
    onTokenRefreshed?.(refreshedToken);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Only a rejected session token signs the user out, not a failed login attempt.
    if (res.status === 401 && sentToken && authToken === sentToken) {
      onUnauthorized?.();
    }
    const err = new Error(data.error || res.statusText || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' })
};
