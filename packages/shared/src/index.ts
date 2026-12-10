// ==========================================
// Shared Types & Constants for CartPool / BulkUp
// ==========================================

export type Platform = 'blinkit' | 'zepto' | 'zomato';

export interface PlatformMeta {
  id: Platform;
  name: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  badgeBg: string;
  textColor: string;
  iconName: string;
  defaultFreeThreshold: number; // e.g., ₹199 or ₹299
}

export const PLATFORMS: Record<Platform, PlatformMeta> = {
  blinkit: {
    id: 'blinkit',
    name: 'Blinkit',
    tagline: 'Groceries in 10 minutes',
    primaryColor: '#F8CB46', // Iconic Blinkit yellow
    accentColor: '#0C831F', // Blinkit green
    badgeBg: 'rgba(248, 203, 70, 0.15)',
    textColor: '#1F1F1F',
    iconName: 'flash',
    defaultFreeThreshold: 199,
  },
  zepto: {
    id: 'zepto',
    name: 'Zepto',
    tagline: '10-minute grocery delivery',
    primaryColor: '#7B2CBF', // Deep purple
    accentColor: '#FF3366', // Electric magenta
    badgeBg: 'rgba(123, 44, 191, 0.18)',
    textColor: '#FFFFFF',
    iconName: 'rocket',
    defaultFreeThreshold: 199,
  },
  zomato: {
    id: 'zomato',
    name: 'Zomato',
    tagline: 'Food delivery & dining',
    primaryColor: '#E23744', // Classic Zomato red
    accentColor: '#FF6B6B', // Vibrant red-coral
    badgeBg: 'rgba(226, 55, 68, 0.16)',
    textColor: '#FFFFFF',
    iconName: 'restaurant',
    defaultFreeThreshold: 249,
  },
};

export type MatchMode = 'manual' | 'auto';

export type PingStatus = 'active' | 'paired' | 'expired' | 'cancelled';

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude] GeoJSON standard
}

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  avatar?: string;
  upiId?: string;
  building?: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface RequestOtpResponse {
  success: boolean;
  phone: string;
  via: 'whatsapp' | 'dev_fallback';
  expiresInSeconds: number;
  devOtp?: string;
  notice?: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  token: string;
  user: UserProfile;
}

export interface UpdateProfileDTO {
  name?: string;
  avatar?: string;
  upiId?: string;
  building?: string;
}

export interface Ping {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  platform: Platform;
  cartShortageAmount?: number; // e.g. need ₹80 more to hit free delivery
  currentCartAmount?: number;
  note?: string; // e.g. "Ordering from Sector 62, snacks & cold drinks"
  location: GeoPoint;
  addressName?: string;
  searchRadiusMeters: number; // 10 to 1000m
  matchMode: MatchMode;
  status: PingStatus;
  isDemo?: boolean;
  expiresAt: string | Date;
  createdAt: string | Date;
  distanceMeters?: number; // calculated relative to query location
}

export type PairRequestStatus = 'pending' | 'accepted' | 'declined' | 'completed';

export interface PairRequest {
  id: string;
  pingId: string;
  requesterId: string;
  requesterName: string;
  requesterAvatar?: string;
  targetUserId: string;
  targetUserName?: string;
  targetUserAvatar?: string;
  platform: Platform;
  status: PairRequestStatus;
  isDemo?: boolean;
  message?: string;
  unseenMessageCount?: number;
  isRequestSeen?: boolean;
  lastMessageAt?: string | Date;
  lastMessageSenderId?: string;
  createdAt: string | Date;
  updatedAt?: string | Date;
}

export interface ChatMessage {
  id: string;
  pairRequestId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string | Date;
}

export interface CreatePingDTO {
  platform: Platform;
  cartShortageAmount?: number;
  currentCartAmount?: number;
  note?: string;
  latitude: number;
  longitude: number;
  addressName?: string;
  searchRadiusMeters: number;
  matchMode?: MatchMode;
  durationMinutes?: number; // defaults to 45 mins
}

export interface QueryNearbyPingsDTO {
  latitude: number;
  longitude: number;
  radiusMeters?: number; // 10 to 1000
  platform?: Platform;
}

export interface AutoMatchResult {
  matched: boolean;
  pairRequest?: PairRequest;
  candidate?: Ping;
  partnerName?: string;
  distanceMeters?: number;
  cartAmount?: number;
  platform?: Platform;
  message: string;
}

// Config Constants
export const APP_CONFIG = {
  appName: 'CartPool', // Easy to change anytime
  minRadiusMeters: 10,
  maxRadiusMeters: 1000,
  defaultRadiusMeters: 100,
  defaultPingDurationMinutes: 45,
};
