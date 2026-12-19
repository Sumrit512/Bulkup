import { ChatMessage, ImagePayload, ItemsPayload, StatusPayload, UpiPayload } from '@bulkup/shared';
import { AuthService } from './authService';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]+\]$/;

export const isExpoPushToken = (t: unknown): t is string => typeof t === 'string' && TOKEN_RE.test(t);

/** Notification body: the text (max 100 chars) or a generic label for cards. */
export function pushBody(m: Pick<ChatMessage, 'type' | 'text' | 'payload'>): string {
  switch (m.type) {
    case 'items':
      return 'sent an items card';
    case 'location':
      return 'shared a drop-off point';
    case 'image': {
      const caption = (m.payload as ImagePayload | null)?.caption?.replace(/\s+/g, ' ').trim();
      if (!caption) return 'sent a photo';
      const line = `sent a photo: ${caption}`;
      return line.length > 100 ? `${line.slice(0, 99)}…` : line;
    }
    case 'upi':
      return `requested ₹${(m.payload as UpiPayload | null)?.amount ?? ''}`.trim();
    case 'split':
      return 'shared a split bill summary';
    case 'status': {
      const stage = (m.payload as StatusPayload | null)?.stage;
      return stage === 'ordered' ? 'marked the order as placed' : stage === 'delivered' ? 'marked the order as delivered' : 'sent an order update';
    }
    default: {
      const t = (m.text || '').replace(/\s+/g, ' ').trim();
      return t.length > 100 ? `${t.slice(0, 99)}…` : t;
    }
  }
}

export class PushService {
  /** Pluggable for tests. */
  static sender: (messages: any[]) => Promise<any> = async (messages) => {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
    });
    return res.json();
  };

  /** Plain notification (title + body) for events that are not chat messages, e.g. money credited. */
  static async notifyText(toUserId: string, title: string, body: string, pairId: string) {
    try {
      const tokens = (await AuthService.getPushTokens(toUserId)).filter(isExpoPushToken);
      if (!tokens.length) return;
      const json: any = await this.sender(tokens.map((to) => ({ to, title, body, sound: 'default', data: { pairId } })));
      const tickets: any[] = Array.isArray(json?.data) ? json.data : [];
      for (let i = 0; i < tickets.length; i++) {
        if (tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered') {
          await AuthService.removePushToken(toUserId, tokens[i]);
        }
      }
    } catch (err: any) {
      console.warn('[Push] send failed:', err?.message || 'unknown error');
    }
  }

  static async notifyMessage(toUserId: string, senderName: string, message: ChatMessage, pairId: string) {
    try {
      const tokens = (await AuthService.getPushTokens(toUserId)).filter(isExpoPushToken);
      if (!tokens.length) return;
      const payload = tokens.map((to) => ({
        to,
        title: senderName || 'New message',
        body: pushBody(message),
        sound: 'default',
        data: { pairId },
      }));
      const json: any = await this.sender(payload);
      const tickets: any[] = Array.isArray(json?.data) ? json.data : [];
      for (let i = 0; i < tickets.length; i++) {
        if (tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered') {
          await AuthService.removePushToken(toUserId, tokens[i]);
        }
      }
    } catch (err: any) {
      // never log tokens or payloads
      console.warn('[Push] send failed:', err?.message || 'unknown error');
    }
  }
}
