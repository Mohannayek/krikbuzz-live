const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, message: string, code = 'ERROR', details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('krikbuzz_token');
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const authToken = token !== undefined ? token : getStoredToken();

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(headers || {}),
    },
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error || `Request failed (${res.status})`,
      data?.code || 'REQUEST_ERROR',
      data?.details || null
    );
  }

  return data as T;
}

export function getWebSocketUrl(matchId: string, since: number): string {
  const explicit = process.env.NEXT_PUBLIC_WS_URL;
  if (explicit) {
    const clean = explicit.replace(/\/$/, '');
    return `${clean}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  if (typeof window === 'undefined') {
    return `ws://localhost:3000/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}
