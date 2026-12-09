import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Alert } from 'react-native';
import { Ping, Platform, MatchMode, PairRequest, CreatePingDTO, PairRequestStatus } from '@bulkup/shared';
import { api } from '../services/api';
import { useLocation } from './LocationContext';
import { useAuth } from './AuthContext';

interface PingsContextType {
  pings: Ping[];
  myPings: Ping[];
  pairRequests: PairRequest[];
  selectedPlatform: Platform | null;
  radiusMeters: number;
  matchMode: MatchMode;
  isLoading: boolean;
  isRefreshing: boolean;
  setSelectedPlatform: (p: Platform | null) => void;
  setRadiusMeters: (radius: number) => void;
  setMatchMode: (mode: MatchMode) => void;
  refreshPings: () => Promise<void>;
  createPing: (dto: Omit<CreatePingDTO, 'latitude' | 'longitude' | 'searchRadiusMeters'>) => Promise<boolean>;
  cancelPing: (pingId: string) => Promise<boolean>;
  requestPair: (ping: Ping, message?: string) => Promise<boolean>;
  respondPair: (requestId: string, status: PairRequestStatus) => Promise<boolean>;
  triggerAutoMatch: () => Promise<{ matched: boolean; pairRequest?: PairRequest; candidate?: Ping; message: string }>;
  seedDemo: () => Promise<void>;
}

const PingsContext = createContext<PingsContextType>({} as PingsContextType);

export const PingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { latitude, longitude } = useLocation();
  const { user, isAuthenticated } = useAuth();

  const [pings, setPings] = useState<Ping[]>([]);
  const [myPings, setMyPings] = useState<Ping[]>([]);
  const [pairRequests, setPairRequests] = useState<PairRequest[]>([]);
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(100); // 100 meters default as requested
  const [matchMode, setMatchMode] = useState<MatchMode>('manual');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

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
      setPairRequests(reqs);
    } catch (err) {
      console.warn('Failed to load user data:', err);
    }
  }, [isAuthenticated, user?.id]);

  const refreshPings = async () => {
    setIsRefreshing(true);
    await Promise.all([fetchPings(), fetchMyData()]);
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (!isAuthenticated) {
      setPings([]);
      return;
    }
    setIsLoading(true);
    fetchPings().finally(() => setIsLoading(false));
  }, [fetchPings, isAuthenticated]);

  useEffect(() => {
    fetchMyData();
  }, [fetchMyData]);

  const handleCreatePing = async (
    dto: Omit<CreatePingDTO, 'latitude' | 'longitude' | 'searchRadiusMeters'>
  ): Promise<boolean> => {
    try {
      await api.createPing({
        ...dto,
        latitude,
        longitude,
        searchRadiusMeters: radiusMeters,
        matchMode,
      });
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
    try {
      await api.sendPairRequest({
        pingId: ping.id,
        message,
      });
      await fetchMyData();
      return true;
    } catch (err: any) {
      Alert.alert('Cannot Send Request', err?.message || 'Could not send pair request.');
      return false;
    }
  };

  const handleRespondPair = async (requestId: string, status: PairRequestStatus): Promise<boolean> => {
    const ok = await api.respondToPairRequest(requestId, status);
    if (ok) {
      await fetchMyData();
    }
    return ok;
  };

  const handleSeedDemo = async () => {
    setIsLoading(true);
    await api.seedDemoPings(latitude, longitude);
    await refreshPings();
    setIsLoading(false);
  };

  const handleAutoMatch = async (): Promise<{
    matched: boolean;
    pairRequest?: PairRequest;
    candidate?: Ping;
    message: string;
  }> => {
    setIsLoading(true);
    try {
      const res = await api.autoMatch({
        latitude,
        longitude,
        radiusMeters,
        platform: selectedPlatform || undefined,
      });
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
        selectedPlatform,
        radiusMeters,
        matchMode,
        isLoading,
        isRefreshing,
        setSelectedPlatform,
        setRadiusMeters,
        setMatchMode,
        refreshPings,
        createPing: handleCreatePing,
        cancelPing: handleCancelPing,
        requestPair: handleRequestPair,
        respondPair: handleRespondPair,
        triggerAutoMatch: handleAutoMatch,
        seedDemo: handleSeedDemo,
      }}
    >
      {children}
    </PingsContext.Provider>
  );
};

export const usePings = () => useContext(PingsContext);
