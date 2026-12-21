import { Ping, REQUEST_EXPIRED_EVENT, REQUEST_EXPIRY_DEFAULT_MINUTES } from '@bulkup/shared';
import { PairService } from './pairService';
import { PingService } from './pingService';
import { PushService } from './pushService';
import { SocketService } from './socketService';

/** How long a request searches for a neighbour (env REQUEST_EXPIRY_MINUTES, default 10). */
export function requestExpiryMinutes(): number {
  const v = Number(process.env.REQUEST_EXPIRY_MINUTES);
  return Number.isFinite(v) && v > 0 ? v : REQUEST_EXPIRY_DEFAULT_MINUTES;
}

/**
 * Unmatched requests do not wait forever. Every 30 seconds, active pings whose search window ended become 'expired' and the
 * owner is told (socket event + push). Pings that were matched (status 'paired') or are being answered right now (a pending
 * pair request) are never touched, and demo pings have no search window at all.
 */
export class RequestExpiryService {
  private static timer: ReturnType<typeof setInterval> | null = null;

  /** One pass. Safe to call any time and from several instances: the status change is conditional on 'active'. */
  static async sweep(now: Date = new Date()): Promise<Ping[]> {
    const expired = await PingService.expireDueSearches(now, (id) => PairService.hasPendingForPing(id));
    for (const ping of expired) {
      SocketService.emitRequestExpired(ping.userId, { pingId: ping.id, ping });
      SocketService.emitPingsChanged({ action: 'cancelled', pingId: ping.id, userId: ping.userId });
      void PushService.notifyText(ping.userId, 'No match found', 'No neighbour was found for your request. Tap to try again.', ping.id);
    }
    return expired;
  }

  static start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.sweep().catch((err) => console.warn('[RequestExpiry] sweep failed:', err?.message || err));
    }, 30_000);
    this.timer.unref?.();
  }

  static stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
