import { Platform as RNPlatform } from 'react-native';
import Constants from 'expo-constants';
import {
  AutoMatchResult,
  ChatMessage,
  MessagePayload,
  MessageType,
  PairSummary,
  NeighbourProfile,
  UserStats,
  PairCartState,
  CartItem,
  ReportReason,
  CreatePingDTO,
  MatchMode,
  PairRequest,
  PairRequestStatus,
  Ping,
  Platform,
  RequestOtpResponse,
  UpdateProfileDTO,
  UserProfile,
  VerifyOtpResponse,
  OrderItem,
  OrderMode,
  OrderView,
  PendingOrderPrompt,
  ReviewsPage,
  REVIEWS_PAGE_SIZE,
} from '@bulkup/shared';

// Determine default host based on runtime platform & Expo host IP
const getDefaultBaseUrl = () => {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  // If running in browser (Web)
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    const hostname = window.location.hostname;
    return `http://${hostname}:5000`;
  }

  // When running on a physical phone with Expo Go, extract the laptop/PC IP from Expo
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoClient?.hostUri ||
    (Constants as any).manifest?.debuggerHost;

  if (hostUri) {
    const hostIp = hostUri.split(':')[0];
    return `http://${hostIp}:5000`;
  }

  if (RNPlatform.OS === 'android') {
    // Android emulator alias for host machine
    return 'http://10.0.2.2:5000';
  }

  // iOS simulator or default fallback
  return 'http://192.168.1.5:5000';
};

export const API_BASE_URL = getDefaultBaseUrl();

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiAuthToken(token: string | null) {
  authToken = token;
}

export function setApiUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...extra,
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  };
}

async function parseJsonOrThrow<T>(res: Response, triggerLogoutOn401 = true): Promise<T> {
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok) {
    if (res.status === 401 && triggerLogoutOn401 && authToken && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiRequestError(
      res.status,
      json?.message || json?.error || `HTTP error ${res.status}`,
      json?.error
    );
  }

  return json as T;
}

export const api = {
  /**
   * Request a 6-digit OTP sent to user's WhatsApp
   */
  async requestOtp(phone: string): Promise<RequestOtpResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    return parseJsonOrThrow<RequestOtpResponse>(res, false);
  },

  /**
   * Verify 6-digit WhatsApp OTP and sign in / register
   */
  async verifyOtp(phone: string, code: string): Promise<VerifyOtpResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code }),
    });
    return parseJsonOrThrow<VerifyOtpResponse>(res, false);
  },

  /**
   * Fetch current authenticated user profile
   */
  async getMe(): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/api/users/me`, {
      headers: authHeaders(),
    });
    const json = await parseJsonOrThrow<{ success: boolean; user: UserProfile }>(res);
    return json.user;
  },

  /**
   * Update profile details (name, avatar, upiId, building)
   */
  async updateProfile(dto: UpdateProfileDTO): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/api/users/me`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(dto),
    });
    const json = await parseJsonOrThrow<{ success: boolean; user: UserProfile }>(res);
    return json.user;
  },

  /**
   * Fetch pings within specified radius (10m - 1000m)
   */
  async getNearbyPings(
    lat: number,
    lng: number,
    radiusMeters: number = 100,
    platform?: Platform
  ): Promise<Ping[]> {
    try {
      const url = new URL(`${API_BASE_URL}/api/pings/nearby`);
      url.searchParams.set('lat', lat.toString());
      url.searchParams.set('lng', lng.toString());
      url.searchParams.set('radius', radiusMeters.toString());
      if (platform) {
        url.searchParams.set('platform', platform);
      }

      const res = await fetch(url.toString(), {
        headers: authHeaders(),
      });
      const json = await parseJsonOrThrow<{ data?: Ping[] }>(res, false);
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch nearby pings:', err);
      return [];
    }
  },

  /**
   * Create a new ping (requires user profile name)
   */
  async createPing(dto: CreatePingDTO): Promise<Ping> {
    const res = await fetch(`${API_BASE_URL}/api/pings`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(dto),
    });
    const json = await parseJsonOrThrow<{ data: Ping }>(res);
    return json.data;
  },

  /**
   * Get current user's own pings
   */
  async getMyPings(): Promise<Ping[]> {
    if (!authToken) return [];
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/my`, {
        headers: authHeaders(),
      });
      const json = await parseJsonOrThrow<{ data?: Ping[] }>(res);
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch my pings:', err);
      return [];
    }
  },

  /**
   * Cancel a ping
   */
  async cancelPing(pingId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/${pingId}/cancel`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = await parseJsonOrThrow<{ success: boolean }>(res);
      return !!json.success;
    } catch (err) {
      console.warn('[API] Could not cancel ping:', err);
      return false;
    }
  },

  /**
   * Send a manual pair request (requires user profile name)
   */
  async sendPairRequest(params: {
    pingId: string;
    message?: string;
  }): Promise<PairRequest> {
    const res = await fetch(`${API_BASE_URL}/api/pairs/request`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    const json = await parseJsonOrThrow<{ data: PairRequest }>(res);
    return json.data;
  },

  /**
   * Fetch user pair requests
   */
  async getPairRequests(): Promise<PairRequest[]> {
    if (!authToken) return [];
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/my`, {
        headers: authHeaders(),
      });
      const json = await parseJsonOrThrow<{ data?: PairRequest[] }>(res);
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch pair requests:', err);
      return [];
    }
  },

  /**
   * Accept, decline, or complete a pair request
   */
  async respondToPairRequest(requestId: string, status: PairRequestStatus): Promise<boolean> {
    const res = await fetch(`${API_BASE_URL}/api/pairs/${requestId}/respond`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    const json = await parseJsonOrThrow<{ success: boolean }>(res);
    return !!json.success;
  },

  /**
   * Fetch chat messages for a pair request
   */
  async getMessages(pairRequestId: string): Promise<ChatMessage[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages`, {
        headers: authHeaders(),
      });
      const json = await parseJsonOrThrow<{ data?: ChatMessage[] }>(res);
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch messages:', err);
      return [];
    }
  },

  /**
   * Send a chat message in a pair
   */
  async sendMessage(pairRequestId: string, text: string): Promise<ChatMessage | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text }),
      });
      const json = await parseJsonOrThrow<{ data: ChatMessage }>(res);
      return json.data;
    } catch (err) {
      console.warn('[API] Could not send message:', err);
      return null;
    }
  },

  /**
   * Paged chat history: newest `limit` messages (ascending), optionally older than `before`.
   */
  async getMessagesPage(
    pairRequestId: string,
    opts: { limit?: number; before?: string } = {}
  ): Promise<{ messages: ChatMessage[]; hasMore: boolean } | null> {
    try {
      const qs = new URLSearchParams();
      qs.set('limit', String(opts.limit ?? 30));
      if (opts.before) qs.set('before', opts.before);
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages?${qs.toString()}`, {
        headers: authHeaders(),
      });
      const json = await parseJsonOrThrow<{ data?: ChatMessage[]; hasMore?: boolean }>(res);
      return { messages: json.data || [], hasMore: Boolean(json.hasMore) };
    } catch (err) {
      console.warn('[API] Could not fetch message page:', err);
      return null;
    }
  },

  /**
   * REST fallback for sending any message type; the same clientId makes retries idempotent.
   * Throws on failure so callers can show "Tap to retry".
   */
  async sendChatMessage(
    pairRequestId: string,
    body: {
      clientId: string;
      type?: MessageType;
      text?: string;
      payload?: MessagePayload | null;
      replyTo?: string | null;
    }
  ): Promise<ChatMessage> {
    const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    const json = await parseJsonOrThrow<{ data: ChatMessage }>(res);
    return json.data;
  },

  async deleteChatMessage(pairRequestId: string, messageId: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages/${messageId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return true;
    } catch {
      return false;
    }
  },

  /** REST fallback of message:update (UPI payment status). */
  async updateMessagePayload(pairRequestId: string, messageId: string, payload: { status: string }): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages/${messageId}`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ payload }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not update' };
    }
  },

  async submitRating(pairRequestId: string, stars: number, comment: string): Promise<string | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/rating`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ stars, comment }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return null;
    } catch (err: any) {
      return err?.message || 'Could not send rating';
    }
  },

  async getNeighbourProfile(userId: string): Promise<NeighbourProfile | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/users/${userId}/profile`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data: NeighbourProfile }>(res);
      return json.data;
    } catch {
      return null;
    }
  },

  /** Reviews of a user (or my own with 'me'), newest first. `cursor` comes from the previous page. */
  async getReviews(userId: string | 'me', cursor?: string | null, limit = REVIEWS_PAGE_SIZE): Promise<ReviewsPage | null> {
    try {
      const q = `?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const path = userId === 'me' ? 'me/reviews' : `${userId}/reviews`;
      const res = await fetch(`${API_BASE_URL}/api/users/${path}${q}`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data: ReviewsPage }>(res);
      return json.data;
    } catch {
      return null;
    }
  },

  async getMyStats(): Promise<UserStats | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/users/me/stats`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data: UserStats }>(res);
      return json.data;
    } catch {
      return null;
    }
  },

  async leavePool(pairRequestId: string): Promise<string | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/leave`, { method: 'POST', headers: authHeaders() });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return null;
    } catch (err: any) {
      return err?.message || 'Could not leave the pool';
    }
  },

  async getCart(pairRequestId: string): Promise<PairCartState | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/cart`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data: PairCartState }>(res);
      return json.data;
    } catch (err) {
      console.warn('[API] Could not fetch cart:', err);
      return null;
    }
  },

  /** Replace the caller's own items. Returns the new cart, or an error message. */
  async putCart(pairRequestId: string, items: CartItem[]): Promise<{ cart?: PairCartState; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/cart`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ items }),
      });
      const json = await parseJsonOrThrow<{ data: PairCartState }>(res);
      return { cart: json.data };
    } catch (err: any) {
      return { error: err?.message || 'Could not save items' };
    }
  },

  async getSummary(pairRequestId: string): Promise<PairSummary | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/summary`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data: PairSummary }>(res);
      return json.data;
    } catch (err) {
      console.warn('[API] Could not fetch chat summary:', err);
      return null;
    }
  },

  async setMuted(pairRequestId: string, muted: boolean): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/mute`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ muted }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return true;
    } catch {
      return false;
    }
  },

  async setBlocked(userId: string, blocked: boolean): Promise<boolean> {
    try {
      const res = await fetch(
        blocked ? `${API_BASE_URL}/api/users/block` : `${API_BASE_URL}/api/users/block/${encodeURIComponent(userId)}`,
        {
          method: blocked ? 'POST' : 'DELETE',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: blocked ? JSON.stringify({ userId }) : undefined,
        }
      );
      await parseJsonOrThrow<{ success: boolean }>(res);
      return true;
    } catch {
      return false;
    }
  },

  /** Returns null on success, otherwise an error message. */
  async reportPair(pairRequestId: string, reason: ReportReason, note?: string): Promise<string | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/report`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason, note }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return null;
    } catch (err: any) {
      return err?.message || 'Could not send report';
    }
  },

  /** Remove a completed order chat from the caller's list. Returns null on success, else an error message. */
  async deletePairChat(pairRequestId: string): Promise<string | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/chat`, {
        method: 'DELETE',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return null;
    } catch (err: any) {
      return err?.message || 'Could not delete chat';
    }
  },

  async registerPushToken(token: string): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/users/push-token`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token }),
      });
      await parseJsonOrThrow<{ success: boolean }>(res);
      return true;
    } catch {
      return false;
    }
  },

  async removePushToken(token: string): Promise<void> {
    try {
      await fetch(`${API_BASE_URL}/api/users/push-token`, {
        method: 'DELETE',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token }),
      });
    } catch {
      /* best effort */
    }
  },

  /**
   * Mark all messages in a conversation as read/seen
   */
  async markChatRead(pairRequestId: string): Promise<boolean> {
    if (!authToken) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/read`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = await parseJsonOrThrow<{ success: boolean }>(res);
      return !!json.success;
    } catch {
      return false;
    }
  },

  /**
   * Mark pair requests list as seen
   */
  async markRequestsSeen(): Promise<boolean> {
    if (!authToken) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/seen-requests`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
      });
      const json = await parseJsonOrThrow<{ success: boolean }>(res);
      return !!json.success;
    } catch {
      return false;
    }
  },

  /**
   * Automatically pair with the nearest compatible cart (requires user profile name)
   */
  async autoMatch(params: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
    platform?: Platform;
  }): Promise<AutoMatchResult> {
    const res = await fetch(`${API_BASE_URL}/api/pings/auto-match`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<AutoMatchResult>(res);
  },

  /**
   * Sync the user's active ping matchMode with Home Screen toggle
   */
  async updateMyMatchMode(matchMode: MatchMode): Promise<boolean> {
    if (!authToken) return false;
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/my/match-mode`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ matchMode }),
      });
      const json = await parseJsonOrThrow<{ success: boolean }>(res);
      return !!json.success;
    } catch (err) {
      console.warn('[API] Could not update active ping matchMode:', err);
      return false;
    }
  },

  /**
   * Helper to seed realistic demo pings around the user's location
   */
  async seedDemoPings(lat: number, lng: number): Promise<Ping[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/seed`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ lat, lng }),
      });
      const json = await parseJsonOrThrow<{ data?: Ping[] }>(res, false);
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not seed pings:', err);
      return [];
    }
  },
};

// ---------- guaranteed order flow (additive; nothing above uses this) ----------

export interface OrderApiResult {
  /** Latest order as this user may see it; null when none exists or the call failed. */
  view: OrderView | null;
  /** Error message to show, or null on success. */
  error: string | null;
  /** The server did nothing because it was already done. */
  changed?: boolean;
  /** Extra flags from the server, e.g. { paid: false } after "I've paid". */
  extra?: Record<string, unknown>;
}

async function orderCall(method: 'GET' | 'POST', path: string, body?: unknown): Promise<OrderApiResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/orders/${path}`, {
      method,
      headers: authHeaders(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
    const json = await parseJsonOrThrow<{ data?: OrderView; changed?: boolean } & Record<string, unknown>>(res);
    const { data, changed, success, ...extra } = json;
    return { view: data ?? null, error: null, changed, extra };
  } catch (err: any) {
    return { view: null, error: err?.message || 'Something went wrong' };
  }
}

export const orderApi = {
  get: (pairId: string) => orderCall('GET', pairId),
  start: (pairId: string) => orderCall('POST', `${pairId}/start`),
  proposeHost: (pairId: string, hostUserId: string) => orderCall('POST', `${pairId}/host/propose`, { hostUserId }),
  acceptHost: (pairId: string) => orderCall('POST', `${pairId}/host/accept`),
  offerGuarantee: (pairId: string) => orderCall('POST', `${pairId}/mode/offer`),
  proposeSwitch: (pairId: string) => orderCall('POST', `${pairId}/mode/switch`),
  acceptOffer: (pairId: string) => orderCall('POST', `${pairId}/mode/accept`),
  declineOffer: (pairId: string) => orderCall('POST', `${pairId}/mode/decline`),
  sendItems: (pairId: string, items: OrderItem[], note?: string) => orderCall('POST', `${pairId}/items`, { items, ...(note ? { note } : {}) }),
  sendQuote: (
    pairId: string,
    q: { unitPrices: number[]; deliveryFee: number; platformFee: number; hostItemsTotal?: number; guestShare?: number }
  ) => orderCall('POST', `${pairId}/quote`, q),
  acceptQuote: (pairId: string) => orderCall('POST', `${pairId}/quote/accept`),
  rejectQuote: (pairId: string, reason: string) => orderCall('POST', `${pairId}/quote/reject`, { reason }),
  pay: (pairId: string) => orderCall('POST', `${pairId}/pay`),
  verifyPayment: (pairId: string) => orderCall('POST', `${pairId}/pay/verify`),
  simulatePayment: (pairId: string) => orderCall('POST', `${pairId}/dev/simulate-payment`),
  markPlaced: (pairId: string) => orderCall('POST', `${pairId}/placed`),
  markReceived: (pairId: string) => orderCall('POST', `${pairId}/received`),
  report: (pairId: string, reason: string) => orderCall('POST', `${pairId}/report`, { reason }),
  cancel: (pairId: string, reason?: string) => orderCall('POST', `${pairId}/cancel`, { reason }),
};

// ---------- rating popups after a completed order (additive) ----------

async function promptPost(pairId: string, path: string, body: Record<string, unknown> = {}): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/orders/${pairId}/prompts/${path}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    await parseJsonOrThrow<{ success?: boolean }>(res);
    return null;
  } catch (err: any) {
    return err?.message || 'Something went wrong';
  }
}

export const orderPromptApi = {
  pending: async (): Promise<PendingOrderPrompt[]> => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/orders/pending-prompts`, { headers: authHeaders() });
      const json = await parseJsonOrThrow<{ data?: PendingOrderPrompt[] }>(res);
      return json.data || [];
    } catch {
      return [];
    }
  },
  rate: (pairId: string, stars: number, comment: string, tags: string[]) => promptPost(pairId, 'rating', { stars, comment, tags }),
  skipRating: (pairId: string) => promptPost(pairId, 'rating/skip'),
  rateApp: (pairId: string, stars: number, comment: string, appVersion: string) => promptPost(pairId, 'app', { stars, comment, appVersion }),
  skipApp: (pairId: string) => promptPost(pairId, 'app/skip'),
};
