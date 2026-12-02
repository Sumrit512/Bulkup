import { Platform as RNPlatform } from 'react-native';
import Constants from 'expo-constants';
import { Ping, PairRequest, Platform, CreatePingDTO, PairRequestStatus, ChatMessage } from '@bulkup/shared';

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

// Current active demo user
export const CURRENT_USER = {
  id: 'user_local_me',
  name: 'You (Host)',
  avatar: 'https://api.dicebear.com/7.x/bottts/svg?seed=user_local_me',
};

export const api = {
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

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch nearby pings:', err);
      return [];
    }
  },

  /**
   * Create a new ping
   */
  async createPing(dto: CreatePingDTO): Promise<Ping | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': CURRENT_USER.id,
          'x-user-name': CURRENT_USER.name,
        },
        body: JSON.stringify({
          ...dto,
          userId: CURRENT_USER.id,
          userName: CURRENT_USER.name,
          userAvatar: CURRENT_USER.avatar,
        }),
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      return json.data;
    } catch (err) {
      console.warn('[API] Could not create ping:', err);
      return null;
    }
  },

  /**
   * Get user's own pings
   */
  async getMyPings(): Promise<Ping[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/my`, {
        headers: {
          'x-user-id': CURRENT_USER.id,
        },
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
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
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': CURRENT_USER.id,
        },
      });
      const json = await res.json();
      return !!json.success;
    } catch (err) {
      console.warn('[API] Could not cancel ping:', err);
      return false;
    }
  },

  /**
   * Send a manual pair request
   */
  async sendPairRequest(params: {
    pingId: string;
    targetUserId: string;
    targetUserName?: string;
    platform: Platform;
    message?: string;
  }): Promise<PairRequest | null> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          requesterId: CURRENT_USER.id,
          requesterName: CURRENT_USER.name,
        }),
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      return json.data;
    } catch (err) {
      console.warn('[API] Could not send pair request:', err);
      return null;
    }
  },

  /**
   * Fetch user pair requests
   */
  async getPairRequests(): Promise<PairRequest[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/user/${CURRENT_USER.id}`);
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not fetch pair requests:', err);
      return [];
    }
  },

  /**
   * Accept or decline a pair request
   */
  async respondToPairRequest(requestId: string, status: PairRequestStatus): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${requestId}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUserId: CURRENT_USER.id,
          status,
        }),
      });
      const json = await res.json();
      return !!json.success;
    } catch (err) {
      console.warn('[API] Could not respond to pair request:', err);
      return false;
    }
  },

  /**
   * Fetch chat messages for a pair request
   */
  async getMessages(pairRequestId: string): Promise<ChatMessage[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pairs/${pairRequestId}/messages`);
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderId: CURRENT_USER.id,
          senderName: CURRENT_USER.name,
          text,
        }),
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      return json.data;
    } catch (err) {
      console.warn('[API] Could not send message:', err);
      return null;
    }
  },

  /**
   * Automatically pair with the nearest compatible cart on the platform
   */
  async autoMatch(params: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
    platform?: Platform;
  }): Promise<{ matched: boolean; pairRequest?: PairRequest; candidate?: Ping; message: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/auto-match`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': CURRENT_USER.id,
          'x-user-name': CURRENT_USER.name,
        },
        body: JSON.stringify(params),
      });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      return await res.json();
    } catch (err: any) {
      console.warn('[API] Could not run auto-match:', err);
      return { matched: false, message: err.message || 'Auto-match connection failed' };
    }
  },

  /**
   * Helper to seed realistic demo pings around the user's location
   */
  async seedDemoPings(lat: number, lng: number): Promise<Ping[]> {
    try {
      const res = await fetch(`${API_BASE_URL}/api/pings/seed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      });
      const json = await res.json();
      return json.data || [];
    } catch (err) {
      console.warn('[API] Could not seed pings:', err);
      return [];
    }
  },
};
