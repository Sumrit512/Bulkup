import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RequestOtpResponse, UpdateProfileDTO, UserProfile } from '@bulkup/shared';
import { api, setApiAuthToken, setApiUnauthorizedHandler } from '../services/api';

const STORAGE_TOKEN_KEY = '@cartpool_auth_token';
const STORAGE_USER_KEY = '@cartpool_auth_user';

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  isInitializing: boolean;
  isAuthenticated: boolean;
  hasName: boolean;
  requestOtp: (phone: string) => Promise<RequestOtpResponse>;
  verifyOtp: (phone: string, code: string) => Promise<UserProfile>;
  updateProfile: (dto: UpdateProfileDTO) => Promise<UserProfile>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  const signOut = useCallback(async () => {
    setApiAuthToken(null);
    setToken(null);
    setUser(null);
    await AsyncStorage.multiRemove([STORAGE_TOKEN_KEY, STORAGE_USER_KEY]);
  }, []);

  useEffect(() => {
    setApiUnauthorizedHandler(() => {
      signOut().catch(() => {});
    });
    return () => setApiUnauthorizedHandler(null);
  }, [signOut]);

  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      try {
        const [savedToken, savedUserRaw] = await Promise.all([
          AsyncStorage.getItem(STORAGE_TOKEN_KEY),
          AsyncStorage.getItem(STORAGE_USER_KEY),
        ]);

        if (savedToken) {
          setApiAuthToken(savedToken);
          if (mounted) setToken(savedToken);

          if (savedUserRaw && mounted) {
            try {
              setUser(JSON.parse(savedUserRaw));
            } catch {
              // ignore malformed cache
            }
          }

          // Revalidate token and sync latest profile from backend
          try {
            const freshUser = await api.getMe();
            if (mounted) {
              setUser(freshUser);
              await AsyncStorage.setItem(STORAGE_USER_KEY, JSON.stringify(freshUser));
            }
          } catch (err: any) {
            if (err?.status === 401 && mounted) {
              await signOut();
            }
          }
        }
      } finally {
        if (mounted) {
          setIsInitializing(false);
        }
      }
    };

    bootstrap();
    return () => {
      mounted = false;
    };
  }, [signOut]);

  const requestOtp = async (phone: string) => {
    return api.requestOtp(phone);
  };

  const verifyOtp = async (phone: string, code: string) => {
    const res = await api.verifyOtp(phone, code);
    setApiAuthToken(res.token);
    setToken(res.token);
    setUser(res.user);
    await AsyncStorage.multiSet([
      [STORAGE_TOKEN_KEY, res.token],
      [STORAGE_USER_KEY, JSON.stringify(res.user)],
    ]);
    return res.user;
  };

  const updateProfile = async (dto: UpdateProfileDTO) => {
    const updated = await api.updateProfile(dto);
    setUser(updated);
    await AsyncStorage.setItem(STORAGE_USER_KEY, JSON.stringify(updated));
    return updated;
  };

  const refreshProfile = async () => {
    if (!token) return;
    const fresh = await api.getMe();
    setUser(fresh);
    await AsyncStorage.setItem(STORAGE_USER_KEY, JSON.stringify(fresh));
  };

  const hasName = Boolean(user?.name && user.name.trim().length >= 2);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isInitializing,
        isAuthenticated: Boolean(token && user),
        hasName,
        requestOtp,
        verifyOtp,
        updateProfile,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
