import type { AgentState } from '../types/agent';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: unknown };
      if (typeof data.detail === 'string') {
        detail = data.detail;
      } else if (data.detail) {
        detail = JSON.stringify(data.detail);
      }
    } catch {
      // Ignore JSON parse failure on error body
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export async function runOrderAgent(request: string): Promise<AgentState> {
  const res = await fetch(`${API_BASE_URL}/agent/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request }),
  });
  return parseResponse<AgentState>(res);
}

export async function resumeOrderAgent(
  threadId: string,
  payload: { approved: boolean; reviewer_note: string },
  reviewerToken?: string,
): Promise<AgentState> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (payload.approved && reviewerToken) {
    headers['X-Reviewer-Token'] = reviewerToken;
  }

  const res = await fetch(
    `${API_BASE_URL}/agent/resume/${encodeURIComponent(threadId)}`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
  );
  return parseResponse<AgentState>(res);
}

export async function getOrderThread(threadId: string): Promise<AgentState> {
  const res = await fetch(
    `${API_BASE_URL}/agent/threads/${encodeURIComponent(threadId)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    },
  );
  return parseResponse<AgentState>(res);
}
