import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Platform as RNPlatform } from 'react-native';
import {
  AutoMatchResult,
  ChatMessage,
  CreatePingDTO,
  MatchMode,
  PairRequest,
  PairRequestStatus,
  Ping,
  Platform,
  PLATFORMS,
  formatMessagePreview,
} from '@bulkup/shared';
import { api } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useLocation } from './LocationContext';
import { useAuth } from './AuthContext';

export interface LiveBannerNotification {
  id: string;
  title: string;
  subtitle: string;
  pairRequest: PairRequest;
  targetScreen: 'chat' | 'myPings';
}

interface PingsContextType {
  pings: Ping[];
  myPings: Ping[];
  pairRequests: PairRequest[];
  activeOwnPlatforms: Platform[];
  getPlatformRestrictionReason: (targetPlatform: Platform, action: 'send' | 'accept') => string | null;
  unseenCount: number;
  selectedPlatform: Platform | null;
  radiusMeters: number;
  matchMode: MatchMode;
  isLoading: boolean;
  isRefreshing: boolean;
  isLiveConnected: boolean;
  liveBanner: LiveBannerNotification | null;
  autoMatchResult: AutoMatchResult | null;
  dismissLiveBanner: () => void;
  dismissAutoMatchResult: () => void;
  setSelectedPlatform: (p: Platform | null) => void;
  setRadiusMeters: (radius: number) => void;
  setMatchMode: (mode: MatchMode) => void;
  setActiveChatPairId: (pairId: string | null) => void;
  setIsMyPingsOpen: (open: boolean) => void;
  markChatSeen: (pairRequestId: string) => Promise<void>;
  markRequestsSeen: () => Promise<void>;
  refreshPings: () => Promise<void>;
  createPing: (dto: Omit<CreatePingDTO, 'latitude' | 'longitude' | 'searchRadiusMeters'>) => Promise<boolean>;
  cancelPing: (pingId: string) => Promise<boolean>;
  requestPair: (ping: Ping, message?: string) => Promise<boolean>;
  respondPair: (requestId: string, status: PairRequestStatus) => Promise<boolean>;
  deletePairChat: (pairRequestId: string) => Promise<string | null>;
  leavePairCart: (pairRequestId: string) => Promise<string | null>;
  triggerAutoMatch: () => Promise<AutoMatchResult>;
  seedDemo: () => Promise<void>;
}

const PingsContext = createContext<PingsContextType>({} as PingsContextType);

export const PingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { latitude, longitude, addressName } = useLocation();
  const { user, token, isAuthenticated } = useAuth();

  const [pings, setPings] = useState<Ping[]>([]);
  const [myPings, setMyPings] = useState<Ping[]>([]);
  const [pairRequests, setPairRequests] = useState<PairRequest[]>([]);
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(100);
  const [matchMode, setMatchModeState] = useState<MatchMode>('manual');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(false);
  const [liveBanner, setLiveBanner] = useState<LiveBannerNotification | null>(null);
  const [autoMatchResult, setAutoMatchResult] = useState<AutoMatchResult | null>(null);

  const hasManuallyChangedModeRef = useRef(false);
  const shownAutoMatchIdsRef = useRef<Set<string>>(new Set());
  const activeChatPairIdRef = useRef<string | null>(null);
  const isMyPingsOpenRef = useRef<boolean>(false);

  const setActiveChatPairId = useCallback((pairId: string | null) => {
    activeChatPairIdRef.current = pairId;
  }, []);

  const setIsMyPingsOpen = useCallback((open: boolean) => {
    isMyPingsOpenRef.current = open;
  }, []);

  const markChatSeen = useCallback(async (pairRequestId: string) => {
    setPairRequests((prev) =>
      prev.map((r) =>
        r.id === pairRequestId ? { ...r, unseenMessageCount: 0, isRequestSeen: true } : r
      )
    );
    await api.markChatRead(pairRequestId);
  }, []);

  const showNotice = useCallback((title: string, msg: string) => {
    if (RNPlatform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  }, []);

  const activeOwnPlatforms = useMemo<Platform[]>(() => {
    const now = Date.now();
    return Array.from(
      new Set(
        myPings
          .filter((p) => p.status === 'active' && new Date(p.expiresAt).getTime() > now)
          .map((p) => p.platform)
      )
    );
  }, [myPings]);

  const getPlatformRestrictionReason = useCallback(
    (targetPlatform: Platform, action: 'send' | 'accept'): string | null => {
      if (activeOwnPlatforms.length === 0 || activeOwnPlatforms.includes(targetPlatform)) {
        return null;
      }
      const activeNames = activeOwnPlatforms.map((p) => PLATFORMS[p]?.name || p).join(' / ');
      const targetName = PLATFORMS[targetPlatform]?.name || targetPlatform;
      const actionPhrase =
        action === 'accept'
          ? `accept requests for ${activeNames} orders`
          : `send requests to ${activeNames} orders`;
      return `You have an active ${activeNames} ping, so you can only ${actionPhrase} (not ${targetName}). Cancel your active ping to switch apps.`;
    },
    [activeOwnPlatforms]
  );

  const markRequestsSeen = useCallback(async () => {
    setPairRequests((prev) => prev.map((r) => ({ ...r, isRequestSeen: true })));
    await api.markRequestsSeen();
    await fetchMyDataRef.current();
  }, []);

  const unseenCount = useMemo(
    () =>
      pairRequests.reduce((sum, r) => {
        const msgUnread = r.unseenMessageCount || 0;
        if (msgUnread > 0) return sum + msgUnread;
        return sum + (r.isRequestSeen === false ? 1 : 0);
      }, 0),
    [pairRequests]
  );

  const showAutoMatchPopupOnce = useCallback((res: AutoMatchResult) => {
    const pairId = res.pairRequest?.id;
    if (!pairId) return;
    if (shownAutoMatchIdsRef.current.has(pairId)) return;
    shownAutoMatchIdsRef.current.add(pairId);
    setAutoMatchResult(res);
  }, []);

  const dismissAutoMatchResult = useCallback(() => {
    setAutoMatchResult(null);
  }, []);

  const fetchPings = useCallback(async () => {
    if (!latitude || !longitude || !isAuthenticated) return;
    try {
      const data = await api.getNearbyPings(
        latitude,
        longitude,
        radiusMeters,
        selectedPlatform || undefined
      );
      setPings(data);
    } catch (err) {
      console.warn('Failed to load pings:', err);
    }
  }, [latitude, longitude, radiusMeters, selectedPlatform, isAuthenticated]);

  const fetchMyData = useCallback(async () => {
    if (!isAuthenticated) {
      setMyPings([]);
      setPairRequests([]);
      return;
    }
    try {
      const [mine, reqs] = await Promise.all([api.getMyPings(), api.getPairRequests()]);
      setMyPings(mine);

      // Keep whichever chat or request list is currently open marked seen
      setPairRequests(
        reqs.map((r) => ({
          ...r,
          ...(activeChatPairIdRef.current === r.id
            ? { unseenMessageCount: 0, isRequestSeen: true }
            : isMyPingsOpenRef.current
            ? { isRequestSeen: true }
            : {}),
        }))
      );

      // Keep Home Screen matchMode aligned with user's active ping on initial load
      if (!hasManuallyChangedModeRef.current) {
        const activeOwn = mine.find(
          (p) => p.status === 'active' && new Date(p.expiresAt).getTime() > Date.now()
        );
        if (activeOwn?.matchMode) {
          setMatchModeState(activeOwn.matchMode);
        }
      }
    } catch (err) {
      console.warn('Failed to load user data:', err);
    }
  }, [isAuthenticated, user?.id]);

  // Keep latest callbacks in refs so socket listeners never miss updated radius/platform/coords
  const fetchPingsRef = useRef(fetchPings);
  const fetchMyDataRef = useRef(fetchMyData);
  const currentUserIdRef = useRef(user?.id);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetchPingsRef.current = fetchPings;
  }, [fetchPings]);

  useEffect(() => {
    fetchMyDataRef.current = fetchMyData;
  }, [fetchMyData]);

  useEffect(() => {
    currentUserIdRef.current = user?.id;
  }, [user?.id]);

  const dismissLiveBanner = useCallback(() => {
    setLiveBanner(null);
  }, []);

  const setMatchMode = useCallback((mode: MatchMode) => {
    hasManuallyChangedModeRef.current = true;
    setMatchModeState(mode);
    setMyPings((prev) =>
      prev.map((p) => (p.status === 'active' ? { ...p, matchMode: mode } : p))
    );
    api.updateMyMatchMode(mode).catch(() => {});
  }, []);

  const refreshPings = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([fetchPings(), fetchMyData()]);
    setIsRefreshing(false);
  }, [fetchPings, fetchMyData]);

  useEffect(() => {
    if (!isAuthenticated) {
      setPings([]);
      hasManuallyChangedModeRef.current = false;
      shownAutoMatchIdsRef.current.clear();
      setAutoMatchResult(null);
      return;
    }
    setIsLoading(true);
    fetchPings().finally(() => setIsLoading(false));
  }, [fetchPings, isAuthenticated]);

  useEffect(() => {
    fetchMyData();
  }, [fetchMyData]);

  // Real-time Socket.io connection + immediate event handlers
  useEffect(() => {
    if (!isAuthenticated || !token) {
      disconnectSocket();
      setIsLiveConnected(false);
      setLiveBanner(null);
      setAutoMatchResult(null);
      return;
    }

    const socket = connectSocket(token);
    setIsLiveConnected(socket.connected);

    const scheduleNearbySync = () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        fetchPingsRef.current();
      }, 150);
    };

    const handleConnect = () => {
      setIsLiveConnected(true);
      fetchPingsRef.current();
      fetchMyDataRef.current();
    };

    const handleDisconnect = () => {
      setIsLiveConnected(false);
    };

    const handlePingsChanged = () => {
      scheduleNearbySync();
    };

    const handleMyPingsChanged = () => {
      fetchMyDataRef.current();
    };

    const handlePairCreated = (pair: PairRequest) => {
      const myId = currentUserIdRef.current;
      const seenNow =
        pair.requesterId === myId ||
        isMyPingsOpenRef.current ||
        activeChatPairIdRef.current === pair.id;

      if (isMyPingsOpenRef.current && pair.targetUserId === myId) {
        api.markRequestsSeen().catch(() => {});
      }

      setPairRequests((prev) => [
        { ...pair, unseenMessageCount: 0, isRequestSeen: seenNow },
        ...prev.filter((r) => r.id !== pair.id),
      ]);

      if (pair.targetUserId === myId && pair.status === 'pending' && !isMyPingsOpenRef.current) {
        setLiveBanner({
          id: `${pair.id}_created`,
          title: `🤝 Pair request from ${pair.requesterName}`,
          subtitle: `${pair.platform.toUpperCase()} • Tap to review & accept`,
          pairRequest: pair,
          targetScreen: 'myPings',
        });
      }
    };

    const handlePairUpdated = (pair: PairRequest) => {
      const myId = currentUserIdRef.current;
      const isCurrentlyOpen =
        isMyPingsOpenRef.current || activeChatPairIdRef.current === pair.id;

      if (isMyPingsOpenRef.current) {
        api.markRequestsSeen().catch(() => {});
      }

      setPairRequests((prev) => {
        const existing = prev.find((r) => r.id === pair.id);
        const merged: PairRequest = {
          ...pair,
          unseenMessageCount: existing?.unseenMessageCount ?? pair.unseenMessageCount ?? 0,
          isRequestSeen: isCurrentlyOpen || (pair.requesterId === myId && pair.status === 'pending'),
        };
        return existing
          ? prev.map((r) => (r.id === pair.id ? merged : r))
          : [merged, ...prev];
      });

      if (pair.status === 'accepted') {
        scheduleNearbySync();
        fetchMyDataRef.current();

        const partner =
          pair.requesterId === myId ? pair.targetUserName || 'Neighbor' : pair.requesterName;
        if (pair.requesterId === myId && !shownAutoMatchIdsRef.current.has(pair.id)) {
          setLiveBanner({
            id: `${pair.id}_accepted`,
            title: `🎉 ${partner} accepted your match!`,
            subtitle: `${pair.platform.toUpperCase()} cart paired • Tap to open chat`,
            pairRequest: pair,
            targetScreen: 'chat',
          });
        }
      }
    };

    const handleChatMessage = (msg: ChatMessage) => {
      const myId = currentUserIdRef.current;
      if (!msg || msg.senderId === myId) return;

      if (activeChatPairIdRef.current === msg.pairRequestId) {
        // User is actively viewing this chat -> immediately mark as seen
        api.markChatRead(msg.pairRequestId).catch(() => {});
        setPairRequests((prev) =>
          prev.map((r) =>
            r.id === msg.pairRequestId
              ? {
                  ...r,
                  unseenMessageCount: 0,
                  isRequestSeen: true,
                  lastMessageAt: msg.createdAt,
                  lastMessageSenderId: msg.senderId,
                  lastMessageText: formatMessagePreview(msg),
                }
              : r
          )
        );
        return;
      }

      setPairRequests((prev) =>
        prev.map((r) =>
          r.id === msg.pairRequestId
            ? {
                ...r,
                unseenMessageCount: (r.unseenMessageCount || 0) + 1,
                lastMessageAt: msg.createdAt,
                lastMessageSenderId: msg.senderId,
                lastMessageText: formatMessagePreview(msg),
              }
            : r
        )
      );
    };

    const handlePairDeleted = ({ pairId }: { pairId?: string }) => {
      if (!pairId) return;
      setPairRequests((prev) => prev.filter((r) => r.id !== pairId));
    };

    const handleAutoMatchFound = (res: AutoMatchResult) => {
      showAutoMatchPopupOnce(res);
      scheduleNearbySync();
      fetchMyDataRef.current();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('pings:changed', handlePingsChanged);
    socket.on('myPings:changed', handleMyPingsChanged);
    socket.on('pair:created', handlePairCreated);
    socket.on('pair:updated', handlePairUpdated);
    socket.on('pair:deleted', handlePairDeleted);
    socket.on('chat:message', handleChatMessage);
    socket.on('autoMatch:found', handleAutoMatchFound);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('pings:changed', handlePingsChanged);
      socket.off('myPings:changed', handleMyPingsChanged);
      socket.off('pair:created', handlePairCreated);
      socket.off('pair:updated', handlePairUpdated);
      socket.off('pair:deleted', handlePairDeleted);
      socket.off('chat:message', handleChatMessage);
      socket.off('autoMatch:found', handleAutoMatchFound);
    };
  }, [isAuthenticated, token, showAutoMatchPopupOnce]);

  // Re-sync silently when app returns to foreground + gentle 15s expiry/resilience backstop
  useEffect(() => {
    if (!isAuthenticated || !token) return;

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        connectSocket(token);
        fetchPingsRef.current();
        fetchMyDataRef.current();
      }
    });

    const timer = setInterval(() => {
      fetchPingsRef.current();
      fetchMyDataRef.current();
    }, 15000);

    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [isAuthenticated, token]);

  const handleCreatePing = async (
    dto: Omit<CreatePingDTO, 'latitude' | 'longitude' | 'searchRadiusMeters'>
  ): Promise<boolean> => {
    const chosenMode: MatchMode = dto.matchMode || matchMode;
    try {
      await api.createPing({
        ...dto,
        latitude,
        longitude,
        addressName: addressName?.trim() || undefined,
        searchRadiusMeters: radiusMeters,
        matchMode: chosenMode,
      });

      // Keep Home Screen toggle synced with the created ping's matchMode
      hasManuallyChangedModeRef.current = true;
      setMatchModeState(chosenMode);
      await refreshPings();
      return true;
    } catch (err: any) {
      Alert.alert('Cannot Create Ping', err?.message || 'Could not broadcast order ping.');
      return false;
    }
  };

  const handleCancelPing = async (pingId: string): Promise<boolean> => {
    const ok = await api.cancelPing(pingId);
    if (ok) {
      await refreshPings();
    }
    return ok;
  };

  const handleRequestPair = async (ping: Ping, message?: string): Promise<boolean> => {
    const restriction = getPlatformRestrictionReason(ping.platform, 'send');
    if (restriction) {
      showNotice('Same App Orders Only', restriction);
      return false;
    }
    try {
      const created = await api.sendPairRequest({
        pingId: ping.id,
        message,
      });
      setPairRequests((prev) => [
        { ...created, unseenMessageCount: 0, isRequestSeen: true },
        ...prev.filter((r) => r.id !== created.id),
      ]);
      return true;
    } catch (err: any) {
      Alert.alert('Cannot Send Request', err?.message || 'Could not send pair request.');
      return false;
    }
  };

  const handleDeletePairChat = useCallback(async (pairRequestId: string): Promise<string | null> => {
    const err = await api.deletePairChat(pairRequestId);
    if (!err) {
      setPairRequests((prev) => prev.filter((r) => r.id !== pairRequestId));
    }
    return err;
  }, []);

  const handleLeavePairCart = useCallback(async (pairRequestId: string): Promise<string | null> => {
    const err = await api.leavePool(pairRequestId);
    if (!err) {
      const nowIso = new Date().toISOString();
      setPairRequests((prev) =>
        prev.map((r) =>
          r.id === pairRequestId
            ? {
                ...r,
                status: 'declined',
                cancelledAt: nowIso,
                cartLocked: true,
                isRequestSeen: true,
                updatedAt: nowIso,
              }
            : r
        )
      );
      await fetchMyDataRef.current();
    }
    return err;
  }, []);

  const handleRespondPair = async (requestId: string, status: PairRequestStatus): Promise<boolean> => {
    if (status === 'accepted') {
      const targetReq = pairRequests.find((r) => r.id === requestId);
      if (targetReq) {
        const restriction = getPlatformRestrictionReason(targetReq.platform, 'accept');
        if (restriction) {
          showNotice('Same App Orders Only', restriction);
          return false;
        }
      }
    }
    try {
      const ok = await api.respondToPairRequest(requestId, status);
      if (ok) {
        setPairRequests((prev) =>
          prev.map((r) =>
            r.id === requestId
              ? { ...r, status, isRequestSeen: true, updatedAt: new Date().toISOString() }
              : r
          )
        );
        await fetchMyData();
      }
      return ok;
    } catch (err: any) {
      showNotice('Cannot Update Request', err?.message || 'Could not update pair request.');
      return false;
    }
  };

  const handleSeedDemo = async () => {
    setIsLoading(true);
    await api.seedDemoPings(latitude, longitude);
    await refreshPings();
    setIsLoading(false);
  };

  const handleAutoMatch = async (): Promise<AutoMatchResult> => {
    if (selectedPlatform) {
      const restriction = getPlatformRestrictionReason(selectedPlatform, 'send');
      if (restriction) {
        showNotice('Same App Orders Only', restriction);
        return { matched: false, message: restriction };
      }
    }
    setIsLoading(true);
    try {
      const res = await api.autoMatch({
        latitude,
        longitude,
        radiusMeters,
        platform: selectedPlatform || undefined,
      });
      if (res.pairRequest) {
        showAutoMatchPopupOnce(res);
      }
      await refreshPings();
      return res;
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PingsContext.Provider
      value={{
        pings,
        myPings,
        pairRequests,
        activeOwnPlatforms,
        getPlatformRestrictionReason,
        unseenCount,
        selectedPlatform,
        radiusMeters,
        matchMode,
        isLoading,
        isRefreshing,
        isLiveConnected,
        liveBanner,
        autoMatchResult,
        dismissLiveBanner,
        dismissAutoMatchResult,
        setSelectedPlatform,
        setRadiusMeters,
        setMatchMode,
        setActiveChatPairId,
        setIsMyPingsOpen,
        markChatSeen,
        markRequestsSeen,
        refreshPings,
        createPing: handleCreatePing,
        cancelPing: handleCancelPing,
        requestPair: handleRequestPair,
        respondPair: handleRespondPair,
        deletePairChat: handleDeletePairChat,
        leavePairCart: handleLeavePairCart,
        triggerAutoMatch: handleAutoMatch,
        seedDemo: handleSeedDemo,
      }}
    >
      {children}
    </PingsContext.Provider>
  );
};

export const usePings = () => useContext(PingsContext);
