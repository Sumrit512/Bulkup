import React, { useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { PairRequest } from '@bulkup/shared';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LocationProvider } from './src/context/LocationContext';
import { PingsProvider } from './src/context/PingsContext';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { MyPingsScreen } from './src/screens/MyPingsScreen';
import { ChatScreen } from './src/screens/ChatScreen';

function MainApp() {
  const { colors, isDark } = useTheme();
  const [currentScreen, setCurrentScreen] = useState<'home' | 'myPings' | 'chat'>('home');
  const [activeChatPair, setActiveChatPair] = useState<PairRequest | null>(null);
  const [returnScreen, setReturnScreen] = useState<'home' | 'myPings'>('home');

  const handleOpenChat = (pair: PairRequest, fromScreen: 'home' | 'myPings' = 'home') => {
    setActiveChatPair(pair);
    setReturnScreen(fromScreen);
    setCurrentScreen('chat');
  };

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
      {currentScreen === 'chat' && activeChatPair && (
        <ChatScreen
          pairRequest={activeChatPair}
          onBack={() => setCurrentScreen(returnScreen)}
        />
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
          <ThemeProvider>
            <RootRouter />
          </ThemeProvider>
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
});
