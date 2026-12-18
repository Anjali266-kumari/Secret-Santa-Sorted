import type {
  AssignmentResponse,
  CreateExchangeInput,
  DemoUser,
  Exchange,
  ExchangeService,
  GiftStatus,
  RecoveryPreview,
  WishlistData,
} from '../model/types';
import { authService, encodeDevAccessToken, isLocalDevAuthEnabled } from './auth.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE = import.meta.env?.VITE_API_URL || '';

export function extractInviteUuid(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return match ? match[0].toLowerCase() : trimmed.toLowerCase();
}

async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  overrideToken?: string,
): Promise<T> {
  const token = overrideToken ?? (await authService.getAccessToken());
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message =
      typeof payload.message === 'string' && payload.message
        ? payload.message
        : `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }

  return payload as T;
}

export class HttpExchangeService implements ExchangeService {
  async list(): Promise<Exchange[]> {
    const data = await request<{ events: Exchange[] }>('/events');
    return data.events;
  }

  async get(id: string): Promise<Exchange> {
    return request<Exchange>(`/events/${id}`);
  }

  async create(input: CreateExchangeInput): Promise<Exchange> {
    return request<Exchange>('/events', 'POST', input);
  }

  async join(id: string, input: { name: string; city: string }): Promise<Exchange> {
    const uuid = extractInviteUuid(id);
    return request<Exchange>(`/events/${uuid}/join`, 'POST', input);
  }

  async getWishlist(id: string): Promise<WishlistData> {
    return request<WishlistData>(`/events/${id}/wishlist`);
  }

  async saveWishlist(id: string, data: WishlistData): Promise<WishlistData> {
    return request<WishlistData>(`/events/${id}/wishlist`, 'PUT', data);
  }

  async saveRestrictions(id: string, pairs: [string, string][]): Promise<Exchange> {
    return request<Exchange>(`/events/${id}/restrictions`, 'PUT', { pairs });
  }

  async runDraw(id: string): Promise<{ drawn: boolean; participantCount: number; version: number }> {
    return request<{ drawn: boolean; participantCount: number; version: number }>(
      `/events/${id}/draw`,
      'POST',
      {},
    );
  }

  async getMyAssignment(id: string): Promise<AssignmentResponse> {
    return request<AssignmentResponse>(`/events/${id}/my-assignment`);
  }

  async updateGiftStatus(
    id: string,
    status: GiftStatus,
    assignmentVersion: number,
  ): Promise<{ giftStatus: GiftStatus }> {
    return request<{ giftStatus: GiftStatus }>(`/events/${id}/gift-status`, 'PATCH', {
      status,
      assignmentVersion,
    });
  }

  async previewRecovery(id: string, participantId: string): Promise<RecoveryPreview> {
    return request<RecoveryPreview>(`/events/${id}/recovery-preview`, 'POST', { participantId });
  }

  async confirmDropout(
    id: string,
    participantId: string,
    version?: number,
  ): Promise<{ affected?: number; participants?: number; removed?: boolean; version?: number }> {
    return request(`/events/${id}/dropout`, 'POST', {
      participantId,
      ...(version === undefined ? {} : { version }),
    });
  }
}

export const exchangeService = new HttpExchangeService();

/** Dev-only helper: add another fictional persona to an open exchange via the real join endpoint. */
export async function joinAsDevPersona(
  exchangeId: string,
  persona: DemoUser,
): Promise<Exchange> {
  if (!isLocalDevAuthEnabled()) {
    throw new Error('Development-only helper cannot run in production.');
  }
  const token = encodeDevAccessToken(persona);
  return request<Exchange>(
    `/events/${exchangeId}/join`,
    'POST',
    { name: persona.name, city: persona.city || '' },
    token,
  );
}

/** Dev-only helper: fetch built-in and discovered custom personas from the local dev server. */
export async function fetchDevPersonas(): Promise<DemoUser[]> {
  if (!isLocalDevAuthEnabled()) {
    throw new Error('Development-only persona discovery cannot run in production.');
  }
  const response = await fetch(`${API_BASE}/__dev/personas`);
  const payload = (await response.json()) as { personas?: DemoUser[]; message?: string };
  if (!response.ok) {
    throw new ApiError(response.status, payload.message || 'Failed to load demo personas');
  }
  return Array.isArray(payload.personas) ? payload.personas : [];
}

/** Dev-only helper: reset DynamoDB Local seed data. */
export async function resetLocalDemoData(): Promise<{ reset: boolean; seeded: number }> {
  if (!isLocalDevAuthEnabled()) {
    throw new Error('Development-only reset cannot run in production.');
  }
  const response = await fetch(`${API_BASE}/__dev/reset`, { method: 'POST' });
  const payload = (await response.json()) as { reset?: boolean; seeded?: number; message?: string };
  if (!response.ok) {
    throw new ApiError(response.status, payload.message || 'Failed to reset demo data');
  }
  return { reset: Boolean(payload.reset), seeded: payload.seeded ?? 0 };
}
