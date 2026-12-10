import http from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { AutoMatchResult, ChatMessage, PairRequest } from '@bulkup/shared';
import { AuthService } from './authService';

export interface SocketInitOptions {
  canAccessPair?: (pairRequestId: string, userId: string) => Promise<boolean>;
}

export class SocketService {
  private static io: SocketIOServer | null = null;

  static init(httpServer: http.Server, options: SocketInitOptions = {}) {
    if (this.io) return this.io;

    const io = new SocketIOServer(httpServer, {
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
