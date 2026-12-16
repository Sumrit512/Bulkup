import { useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { ImagePayload, ItemsPayload, LocationPayload, SplitPayload, StatusPayload, UpiPayload } from '@bulkup/shared';
import type { UiMessage } from '../../hooks/useChat';

export const pad = (n: number) => String(n).padStart(2, '0');

/** 24 hour clock, e.g. 20:23 */
export function formatTime(input: string | Date): string {
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dayKey = (input: string | Date) => {
  const d = new Date(input);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function formatDay(input: string | Date, now = new Date()): string {
  const d = new Date(input);
  if (dayKey(d) === dayKey(now)) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return 'Yesterday';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

export function formatLastSeen(input: string | Date | null | undefined): string {
  if (!input) return '';
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  const day = formatDay(d);
  const time = formatTime(d);
  return day === 'Today' || day === 'Yesterday'
    ? `last seen ${day.toLowerCase()} at ${time}`
    : `last seen ${day} at ${time}`;
}

export type ListRow =
  | { kind: 'date'; key: string; label: string }
  | {
      kind: 'msg';
      key: string;
      message: UiMessage;
      mine: boolean;
      firstInGroup: boolean;
      lastInGroup: boolean;
    };

/**
 * Builds rows for an inverted list: newest first. Date pill sits above the first message of each day,
 * which in inverted order means right after that message.
 */
export function buildRows(messages: UiMessage[], myId: string): ListRow[] {
  const forward: ListRow[] = [];
  let prev: UiMessage | null = null;
  messages.forEach((m, i) => {
    const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
    if (newDay) forward.push({ kind: 'date', key: `date_${dayKey(m.createdAt)}`, label: formatDay(m.createdAt) });
    const next = messages[i + 1];
    const sameAsPrev = !!prev && !newDay && prev.senderId === m.senderId;
    const sameAsNext = !!next && dayKey(next.createdAt) === dayKey(m.createdAt) && next.senderId === m.senderId;
    forward.push({
      kind: 'msg',
      key: m.clientId || m.id,
      message: m,
      mine: m.senderId === myId,
      firstInGroup: !sameAsPrev,
      lastInGroup: !sameAsNext,
    });
    prev = m;
  });
  return forward.reverse();
}

export function useKeyboardVisible(ignoreShow = false): boolean {
  const [visible, setVisible] = useState(false);
  const ignoreShowRef = useRef(ignoreShow);
  ignoreShowRef.current = ignoreShow;
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      if (!ignoreShowRef.current) setVisible(true);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

/** Short preview used in reply quotes and previews. */
export function previewText(m: Pick<UiMessage, 'type' | 'text' | 'deletedAt' | 'payload'>): string {
  if (m.deletedAt) return 'This message was deleted';
  switch (m.type) {
    case 'items':
      return 'Items added';
    case 'location':
      return 'Drop-off location';
    case 'upi':
      return 'Payment request';
    case 'split':
      return 'Split bill summary';
    case 'image': {
      const c = (m.payload as ImagePayload | null)?.caption?.trim();
      return c ? `📷 ${c}` : '📷 Photo';
    }
    case 'status':
      return m.text || 'Order update';
    default:
      return (m.text || '').replace(/\s+/g, ' ');
  }
}

/** Distance in metres between two coordinates. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m away` : `${(m / 1000).toFixed(1)} km away`);

export const formatINR = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** Readable text version of a message, used by Copy. */
export function messageToPlainText(m: UiMessage): string {
  if (m.deletedAt) return '';
  switch (m.type) {
    case 'items': {
      const p = m.payload as ItemsPayload | null;
      if (!p) return m.text;
      return [...p.items.map((i) => `${i.name} x${i.qty} - ${formatINR(i.qty * i.price)}`), `Total ${formatINR(p.total)}`].join('\n');
    }
    case 'location': {
      const p = m.payload as LocationPayload | null;
      return p ? `${p.label} (${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})` : m.text;
    }
    case 'upi': {
      const p = m.payload as UpiPayload | null;
      return p ? `Pay ${formatINR(p.amount)} to ${p.upiId}${p.payeeName ? ` (${p.payeeName})` : ''}` : m.text;
    }
    case 'split': {
      const p = m.payload as SplitPayload | null;
      if (!p) return m.text;
      return [
        ...p.shares.map((s) => `${s.name || 'Partner'}: ${formatINR(s.total)}`),
        `Handling fee ${formatINR(p.handlingFee)} shared equally`,
        `Total ${formatINR(p.total)}`,
      ].join('\n');
    }
    case 'image':
      return (m.payload as ImagePayload | null)?.caption || '';
    case 'status':
      return (m.payload as StatusPayload | null)?.text || m.text;
    default:
      return m.text;
  }
}

export async function copyText(text: string): Promise<void> {
  if (text) await Clipboard.setStringAsync(text);
}

export async function openMap(lat: number, lng: number, label: string): Promise<void> {
  const q = encodeURIComponent(label || 'Drop-off');
  const url = Platform.select({
    ios: `http://maps.apple.com/?ll=${lat},${lng}&q=${q}`,
    android: `geo:${lat},${lng}?q=${lat},${lng}(${q})`,
    default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  })!;
  try {
    await Linking.openURL(url);
  } catch {
    await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
  }
}
