import http from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  AutoMatchResult,
  ChatMessage,
  CartUpdateEvent,
  ChatReadRequest,
  MessageDeleteEvent,
  MessageSendAck,
  MessageSendRequest,
  MessageStatusEvent,
  MessageUpdateEvent,
  PairCartState,
  PairRequest,
  PresenceUpdate,
  SOCKET_EVENTS as EV,
  REQUEST_EXPIRED_EVENT, RATING_RECEIVED_EVENT,
} from '@bulkup/shared';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { PairService } from './pairService';

export interface SocketInitOptions {
  canAccessPair?: (pairRequestId: string, userId: string) => Promise<boolean>;
}

type Ack = ((res: any) => void) | undefined;
const reply = (ack: Ack, res: any) => {
  if (typeof ack === 'function') ack(res);
};

export class SocketService {
  private static io: SocketIOServer | null = null;
  /** userId -> number of live sockets */
  private static online = new Map<string, number>();
  private static lastTyping = new Map<string, number>();

  static isOnline(userId: string): boolean {
    // Seeded demo neighbours never connect; treat them as always online.
    return (this.online.get(userId) || 0) > 0 || userId.startsWith('user_');
  }

  /** True when the same user fired this event type less than 1s ago. */
  private static rateLimited(kind: string, userId: string): boolean {
    const key = `${kind}:${userId}`;
    const now = Date.now();
    const last = this.lastTyping.get(key) || 0;
    if (now - last < 1000) return true;
    this.lastTyping.set(key, now);
    return false;
  }

  private static async partnerIds(userId: string): Promise<string[]> {
    const pairs = await PairService.listPairsLite(userId);
    const ids = new Set<string>();
    for (const p of pairs) ids.add(p.requesterId === userId ? p.targetUserId : p.requesterId);
    return Array.from(ids);
  }

  private static async broadcastPresence(userId: string, online: boolean, lastSeenAt?: Date) {
    if (!this.io) return;
    const payload: PresenceUpdate = { userId, online, lastSeenAt: lastSeenAt || null };
    for (const partner of await this.partnerIds(userId)) {
      if (await this.eitherBlocked(userId, partner)) continue;
      this.io.to(`user:${partner}`).emit(EV.presenceUpdate, payload);
    }
  }

  private static async eitherBlocked(a: string, b: string): Promise<boolean> {
    return (await AuthService.hasBlocked(a, b)) || (await AuthService.hasBlocked(b, a));
  }

  /** After a block/unblock: hide each side's presence from the other, or restore it. Silent for the blocked user. */
  static async refreshPresencePair(a: string, b: string) {
    if (!this.io) return;
    const blocked = await this.eitherBlocked(a, b);
    const send = async (subject: string, viewer: string) => {
      const user = await AuthService.getUserById(subject);
      const online = !blocked && this.isOnline(subject);
      const payload: PresenceUpdate = { userId: subject, online, lastSeenAt: blocked ? null : user?.lastSeenAt || null };
      this.io!.to(`user:${viewer}`).emit(EV.presenceUpdate, payload);
    };
    await send(a, b);
    await send(b, a);
  }

  static notifyNewMessage(message: ChatMessage, pair: PairRequest, partnerId: string) {
    if (!this.io) return;
    this.io.to(`user:${partnerId}`).emit(EV.messageNew, message);
    // legacy event kept for the unread badge in PingsContext
    this.emitChatMessage(message, pair);
  }

  /** Deliver a message to one user's own sockets (used when a card is posted on someone's behalf, so they see it too). */
  static emitMessageToUser(userId: string, message: ChatMessage) {
    this.io?.to(`user:${userId}`).emit(EV.messageNew, message);
  }

  /** A recipient-only message (ChatMessage.visibleTo): the new-message event plus the legacy chat:message, to that user's sockets only. */
  static emitPrivateMessage(userId: string, message: ChatMessage) {
    this.io?.to(`user:${userId}`).emit(EV.messageNew, message);
    this.io?.to(`user:${userId}`).emit('chat:message', message);
  }

  static emitStatus(toUserId: string, event: MessageStatusEvent) {
    this.io?.to(`user:${toUserId}`).emit(EV.messageStatus, event);
  }

  static emitMessageUpdate(pair: PairRequest, event: MessageUpdateEvent) {
    if (!this.io) return;
    this.io.to(`user:${pair.requesterId}`).to(`user:${pair.targetUserId}`).emit(EV.messageUpdate, event);
  }

  static emitCart(pair: PairRequest, cart: PairCartState) {
    if (!this.io) return;
    const event: CartUpdateEvent = { pairId: pair.id, cart };
    this.io.to(`user:${pair.requesterId}`).to(`user:${pair.targetUserId}`).emit(EV.cartUpdate, event);
  }

  static emitDeleted(pair: PairRequest, event: MessageDeleteEvent) {
    if (!this.io) return;
    this.io.to(`user:${pair.requesterId}`).to(`user:${pair.targetUserId}`).emit(EV.messageDelete, event);
  }

  private static registerChatHandlers(socket: Socket, userId: string) {
    socket.on(EV.messageSend, async (req: MessageSendRequest, ack: Ack) => {
      try {
        const me = await AuthService.getUserById(userId);
        if (!me || !req || typeof req !== 'object') return reply(ack, { ok: false, error: 'Bad request' });
        const res = await ChatService.send(
          String(req.pairId || ''),
          { id: userId, name: me.name || 'Neighbor' },
          req
        );
        const out: MessageSendAck = res.ok ? { ok: true, message: res.message } : { ok: false, error: res.error };
        reply(ack, out);
      } catch (err) {
        console.error('[Socket] message:send failed:', err);
        reply(ack, { ok: false, error: 'Server error' });
      }
    });

    const relayTyping = (event: typeof EV.typingStart | typeof EV.typingStop) =>
      socket.on(event, async (req: { pairId?: string }) => {
        try {
          if (!req || typeof req.pairId !== 'string') return;
          if (this.rateLimited(event, userId)) return;
          const pair = await ChatService.assertMember(req.pairId, userId);
          if (!pair) return;
          const partnerId = ChatService.partnerOf(pair, userId);
          if (await this.eitherBlocked(userId, partnerId)) return;
          this.io?.to(`user:${partnerId}`).emit(event, { pairId: pair.id, userId });
        } catch {
          /* typing is best effort */
        }
      });
    relayTyping(EV.typingStart);
    relayTyping(EV.typingStop);

    socket.on(EV.chatRead, async (req: ChatReadRequest, ack: Ack) => {
      try {
        if (!req || typeof req.pairId !== 'string' || typeof req.upToMessageId !== 'string') {
          return reply(ack, { ok: false });
        }
        reply(ack, { ok: await ChatService.markRead(req.pairId, userId, req.upToMessageId) });
      } catch {
        reply(ack, { ok: false });
      }
    });

    socket.on(EV.messageUpdate, async (req: { pairId?: string; messageId?: string; payload?: unknown }, ack: Ack) => {
      try {
        if (!req || typeof req.pairId !== 'string' || typeof req.messageId !== 'string') return reply(ack, { ok: false });
        const res = await ChatService.updateMessage(req.pairId, userId, req.messageId, req.payload);
        reply(ack, res.ok ? { ok: true, message: res.message } : { ok: false, error: res.error });
      } catch {
        reply(ack, { ok: false });
      }
    });

    socket.on(EV.messageDelete, async (req: { pairId?: string; messageId?: string }, ack: Ack) => {
      try {
        if (!req || typeof req.pairId !== 'string' || typeof req.messageId !== 'string') {
          return reply(ack, { ok: false });
        }
        const res = await ChatService.deleteMessage(req.pairId, userId, req.messageId);
        reply(ack, res.ok ? { ok: true } : { ok: false, error: res.error });
      } catch {
        reply(ack, { ok: false });
      }
    });

    // Partner presence for the chat header (only for members of the pair).
    socket.on(EV.presenceGet, async (req: { pairId?: string }, ack: Ack) => {
      try {
        const pair = await ChatService.assertMember(String(req?.pairId || ''), userId);
        if (!pair) return reply(ack, { ok: false });
        const partnerId = ChatService.partnerOf(pair, userId);
        if (await this.eitherBlocked(userId, partnerId)) {
          return reply(ack, { ok: true, userId: partnerId, online: false, lastSeenAt: null });
        }
        const partner = await AuthService.getUserById(partnerId);
        reply(ack, {
          ok: true,
          userId: partnerId,
          online: this.isOnline(partnerId),
          lastSeenAt: partner?.lastSeenAt || null,
        });
      } catch {
        reply(ack, { ok: false });
      }
    });
  }

  static init(httpServer: http.Server, options: SocketInitOptions = {}) {
    if (this.io) return this.io;

    const io = new SocketIOServer(httpServer, {
      maxHttpBufferSize: 5 * 1024 * 1024,
      cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PATCH'],
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 20000,
      pingInterval: 10000,
    });

    io.use((socket, next) => {
      try {
        const authToken = socket.handshake.auth?.token;
        const headerAuth = socket.handshake.headers?.authorization;
        const rawToken =
          typeof authToken === 'string' && authToken.trim()
            ? authToken.trim()
            : typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
            ? headerAuth.slice('Bearer '.length).trim()
            : '';

        if (!rawToken) {
          return next(new Error('UNAUTHORIZED'));
        }

        const payload = AuthService.verifyToken(rawToken);
        socket.data.userId = payload.userId;
        return next();
      } catch {
        return next(new Error('UNAUTHORIZED'));
      }
    });

    io.on('connection', (socket: Socket) => {
      const userId = socket.data.userId as string;
      if (userId) {
        socket.join(`user:${userId}`);
        const count = (SocketService.online.get(userId) || 0) + 1;
        SocketService.online.set(userId, count);
        if (count === 1) {
          void SocketService.broadcastPresence(userId, true).catch(() => {});
        }
        void ChatService.markDeliveredForUser(userId).catch((e) =>
          console.error('[Socket] markDelivered failed:', e)
        );
        SocketService.registerChatHandlers(socket, userId);

        socket.on('disconnect', () => {
          const left = (SocketService.online.get(userId) || 1) - 1;
          if (left > 0) {
            SocketService.online.set(userId, left);
            return;
          }
          SocketService.online.delete(userId);
          const at = new Date();
          void AuthService.setLastSeen(userId, at).catch(() => {});
          void SocketService.broadcastPresence(userId, false, at).catch(() => {});
        });
      }

      socket.on('pair:join', async (pairRequestId: string) => {
        if (!pairRequestId || typeof pairRequestId !== 'string') return;
        if (options.canAccessPair) {
          try {
            const allowed = await options.canAccessPair(pairRequestId, userId);
            if (!allowed) return;
          } catch {
            return;
          }
        }
        socket.join(`pair:${pairRequestId}`);
      });

      socket.on('pair:leave', (pairRequestId: string) => {
        if (!pairRequestId || typeof pairRequestId !== 'string') return;
        socket.leave(`pair:${pairRequestId}`);
      });
    });

    this.io = io;
    console.log('⚡ [Socket.io] Real-time sync server initialized');
    return io;
  }

  /** A request of this user ran out of time without a match. */
  static emitRequestExpired(userId: string, payload: unknown) {
    this.io?.to(`user:${userId}`).emit(REQUEST_EXPIRED_EVENT, payload);
  }

  /** Someone just rated this user (drives the in-app toast). */
  static emitRatingReceived(userId: string, payload: unknown) {
    this.io?.to(`user:${userId}`).emit(RATING_RECEIVED_EVENT, payload);
  }

  static emitPingsChanged(meta?: {
    action: 'created' | 'cancelled' | 'paired' | 'seeded' | 'profile_updated' | 'match_mode_updated';
    pingId?: string;
    userId?: string;
  }) {
    if (!this.io) return;
    this.io.emit('pings:changed', {
      ...(meta || {}),
      timestamp: Date.now(),
    });
    if (meta?.userId) {
      this.io.to(`user:${meta.userId}`).emit('myPings:changed', {
        ...(meta || {}),
        timestamp: Date.now(),
      });
    }
  }

  static emitPairEvent(
    event: 'pair:created' | 'pair:updated',
    pairRequest: PairRequest
  ) {
    if (!this.io) return;
    let targets = this.io.to(`user:${pairRequest.requesterId}`);
    if (
      pairRequest.targetUserId &&
      pairRequest.targetUserId !== pairRequest.requesterId
    ) {
      targets = targets.to(`user:${pairRequest.targetUserId}`);
    }
    targets.emit(event, pairRequest);
  }

  static emitPairDeleted(userId: string, pairId: string) {
    if (!this.io || !userId || !pairId) return;
    this.io.to(`user:${userId}`).emit('pair:deleted', { pairId });
  }

  static emitChatMessage(
    message: ChatMessage,
    pairRequest?: PairRequest | null
  ) {
    if (!this.io) return;
    let emitter = this.io.to(`pair:${message.pairRequestId}`);
    if (pairRequest?.requesterId) {
      emitter = emitter.to(`user:${pairRequest.requesterId}`);
    }
    if (pairRequest?.targetUserId) {
      emitter = emitter.to(`user:${pairRequest.targetUserId}`);
    }
    emitter.emit('chat:message', message);
  }

  static emitAutoMatchFound(userId: string, result: AutoMatchResult) {
    if (!this.io || !userId) return;
    this.io.to(`user:${userId}`).emit('autoMatch:found', result);
  }

  static async close(): Promise<void> {
    if (!this.io) return;
    const instance = this.io;
    this.io = null;
    await new Promise<void>((resolve) => {
      instance.close(() => resolve());
    });
  }
}
