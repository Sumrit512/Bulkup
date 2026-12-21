import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Platform as RNPlatform,
  StatusBar as RNStatusBar,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { PairRequest } from '@bulkup/shared';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LocationProvider } from './src/context/LocationContext';
import { PingsProvider, usePings } from './src/context/PingsContext';
import * as Notifications from 'expo-notifications';
import { registerForPush } from './src/services/push';
import { SocketProvider } from './src/context/SocketContext';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { MyPingsScreen } from './src/screens/MyPingsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { RatingToast } from './src/components/RatingToast';
import { OrderPromptsGate } from './src/components/chat/order/OrderPromptsGate';
import { R, SP, TYPE, cardStyle } from './src/theme/spacing';

function MainApp() {
  const { colors, isDark } = useTheme();
  const { pairRequests, liveBanner, dismissLiveBanner } = usePings();
  const [currentScreen, setCurrentScreen] = useState<'home' | 'myPings' | 'chat'>('home');
  const [activeChatPair, setActiveChatPair] = useState<PairRequest | null>(null);
  const [returnScreen, setReturnScreen] = useState<'home' | 'myPings'>('home');

  // Ask for notification permission once and register the push token after login.
  useEffect(() => {
    void registerForPush();
  }, []);

  // Tapping a notification opens that chat (also when the app was started by the tap).
  const [pendingChatId, setPendingChatId] = useState<string | null>(null);
  useEffect(() => {
    const take = (resp: Notifications.NotificationResponse | null) => {
      const id = (resp?.notification.request.content.data as { pairId?: string } | undefined)?.pairId;
      if (id) setPendingChatId(id);
    };
    Notifications.getLastNotificationResponseAsync().then(take).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!pendingChatId) return;
    const pair = pairRequests.find((r) => r.id === pendingChatId);
    if (pair) {
      setPendingChatId(null);
      setActiveChatPair(pair);
      setCurrentScreen('chat');
    }
  }, [pendingChatId, pairRequests]);

  // Auto-dismiss live notification toast after 6 seconds
  useEffect(() => {
    if (!liveBanner) return;
    const t = setTimeout(() => dismissLiveBanner(), 6000);
    return () => clearTimeout(t);
  }, [liveBanner?.id, dismissLiveBanner]);

  const handleOpenChat = (pair: PairRequest, fromScreen: 'home' | 'myPings' = 'home') => {
    setActiveChatPair(pair);
    setReturnScreen(fromScreen);
    setCurrentScreen('chat');
  };

  // Keep active chat header/status synced live whenever pairRequests updates via Socket.io
  const liveChatPair = activeChatPair
    ? pairRequests.find((r) => r.id === activeChatPair.id) || activeChatPair
    : null;

  const isViewingSameChat =
    currentScreen === 'chat' &&
    liveBanner &&
    liveChatPair?.id === liveBanner.pairRequest.id;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {currentScreen === 'home' && (
        <HomeScreen
          onNavigateToMyPings={() => setCurrentScreen('myPings')}
          onOpenChat={(pair) => handleOpenChat(pair, 'home')}
        />
      )}
      {currentScreen === 'myPings' && (
        <MyPingsScreen
          onBack={() => setCurrentScreen('home')}
          onOpenChat={(pair) => handleOpenChat(pair, 'myPings')}
        />
      )}
      {currentScreen === 'chat' && liveChatPair && (
        <ChatScreen
          pairRequest={liveChatPair}
          onBack={() => setCurrentScreen(returnScreen)}
        />
      )}

      {/* Rating popups after a completed order (shown only when the server has one waiting) */}
      <OrderPromptsGate />
      <RatingToast />

      {/* Real-time Floating Notification Toast */}
      {liveBanner && !isViewingSameChat && (
        <View style={styles.toastWrapper} pointerEvents="box-none">
          <TouchableOpacity
            style={[
              styles.toastCard,
              cardStyle(colors),
              { borderColor: colors.primaryAccent, borderWidth: 1.5 },
            ]}
            activeOpacity={0.9}
            onPress={() => {
              const target = liveBanner.targetScreen;
              const pair = liveBanner.pairRequest;
              dismissLiveBanner();
              if (target === 'chat') {
                handleOpenChat(pair, currentScreen === 'myPings' ? 'myPings' : 'home');
              } else {
                setCurrentScreen('myPings');
              }
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.toastTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                {liveBanner.title}
              </Text>
              <Text style={[styles.toastSub, { color: colors.accentText }]} numberOfLines={1}>
                {liveBanner.subtitle}
              </Text>
            </View>
            <TouchableOpacity
              onPress={dismissLiveBanner}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={[styles.toastClose, { color: colors.textMuted }]}>✕</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function RootRouter() {
  const { isInitializing, isAuthenticated } = useAuth();
  const { colors, isDark } = useTheme();

  if (isInitializing) {
    return (
      <View style={[styles.loadingWrap, { backgroundColor: colors.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={colors.primaryAccent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  return <MainApp />;
}

export default function App() {
  return (
    <AuthProvider>
      <LocationProvider>
        <PingsProvider>
          <SocketProvider>
            <ThemeProvider>
              <RootRouter />
            </ThemeProvider>
          </SocketProvider>
        </PingsProvider>
      </LocationProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastWrapper: {
    position: 'absolute',
    top: RNPlatform.OS === 'android' ? (RNStatusBar.currentHeight || 28) + 8 : 50,
    left: SP.lg,
    right: SP.lg,
    zIndex: 99,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.md,
    paddingVertical: SP.md,
    borderRadius: R.card,
    gap: SP.md,
  },
  toastTitle: {
    ...TYPE.body,
    fontWeight: '700',
  },
  toastSub: {
    ...TYPE.caption,
    fontWeight: '600',
    marginTop: 2,
  },
  toastClose: {
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: SP.xs,
  },
});
