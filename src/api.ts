// Bearer tokens are kept strictly in JS memory for security (never persisted to localStorage).
let activeToken: string | null = null;

export function setAuthToken(token: string | null): void {
  activeToken = token;
}

export function getAuthToken(): string | null {
  return activeToken;
}

export class ApiError extends Error {
  public status: number;
  public code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    throw new ApiError(
      data?.message || `Request failed (${res.status})`,
      res.status,
      data?.error || 'REQUEST_FAILED'
    );
  }
  return data as T;
}

export interface StreamHandlers {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onEvent: (event: string, data: any) => void;
  signal?: AbortSignal;
}

export async function streamChat(
  body: { message: string; sessionId: string },
  handlers: StreamHandlers
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: handlers.signal,
  });

  if (!res.ok) {
    let msg = `Chat request failed (${res.status})`;
    try {
      const errData = await res.json();
      msg = errData.message || msg;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status, 'CHAT_ERROR');
  }

  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      const lines = part.split('\n');
      let event = 'message';
      let dataLine = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          event = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLine += line.slice(5).trim();
        }
      }
      if (!dataLine) continue;
      try {
        handlers.onEvent(event, JSON.parse(dataLine));
      } catch {
        // skip malformed chunk
      }
    }
  }
}
