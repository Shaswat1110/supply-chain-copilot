const KEY = "copilot-session";

export function getSession() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveSession(session) {
  if (session) sessionStorage.setItem(KEY, JSON.stringify(session));
  else sessionStorage.removeItem(KEY);
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = "GET", body } = {}) {
  const session = getSession();
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check that it is running, then try again.", 0);
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && session) {
    saveSession(null);
    window.dispatchEvent(new Event("session-ended"));
  }
  if (!response.ok) {
    const detail = Array.isArray(data.detail) ? "Check the values you entered" : data.detail;
    throw new ApiError(detail || `Request failed (${response.status})`, response.status);
  }
  return data;
}
