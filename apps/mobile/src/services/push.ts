import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';

const ASKED_KEY = '@cartpool_push_asked';
let currentToken: string | null = null;
let activeChatPairId: string | null = null;

/** The chat screen reports which pair is open so its notifications are suppressed in the foreground. */
export function setActiveChatForNotifications(pairId: string | null) {
  activeChatPairId = pairId;
}

// Foreground behaviour: hide notifications for the chat that is currently open.
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const pairId = (n.request.content.data as { pairId?: string } | undefined)?.pairId;
    const show = !(pairId && pairId === activeChatPairId);
    return { shouldShowAlert: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

export async function getPermissionState(): Promise<'granted' | 'denied' | 'undetermined'> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'granted' : p.canAskAgain === false || p.status === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function requestPermission(): Promise<boolean> {
  try {
    const p = await Notifications.requestPermissionsAsync();
    return p.granted;
  } catch {
    return false;
  }
}

/** Asks permission once, gets the Expo push token and sends it to the server. Never throws. */
export async function registerForPush(): Promise<void> {
  try {
    if (Platform.OS === 'web') return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let state = await getPermissionState();
    if (state === 'undetermined') {
      const asked = await AsyncStorage.getItem(ASKED_KEY);
      if (asked) return;
      await AsyncStorage.setItem(ASKED_KEY, '1');
      if (!(await requestPermission())) return;
      state = 'granted';
    }
    if (state !== 'granted') return;
    const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    const res = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    currentToken = res.data;
    await api.registerPushToken(res.data);
  } catch (err: any) {
    // Expo Go / simulators can fail here: keep the app working without push.
    console.warn('[Push] Could not register for push notifications:', err?.message || 'unknown error');
  }
}

/** Call before signing out so this device stops receiving the account's notifications. */
export async function unregisterPush(): Promise<void> {
  if (!currentToken) return;
  const token = currentToken;
  currentToken = null;
  await api.removePushToken(token);
}
