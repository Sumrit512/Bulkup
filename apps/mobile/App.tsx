import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { PairRequest } from '@bulkup/shared';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { LocationProvider } from './src/context/LocationContext';
import { PingsProvider } from './src/context/PingsContext';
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

export default function App() {
  return (
    <LocationProvider>
      <PingsProvider>
        <ThemeProvider>
          <MainApp />
        </ThemeProvider>
      </PingsProvider>
    </LocationProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
