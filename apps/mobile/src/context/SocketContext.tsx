import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  CartUpdateEvent,
  ChatMessage,
  MessageDeleteEvent,
  MessageSendAck,
  MessageSendRequest,
  MessageStatusEvent,
  MessageUpdateEvent,
  PresenceUpdate,
  SOCKET_EVENTS as EV,
} from '@bulkup/shared';
import { useAuth } from './AuthContext';
import { connectSocket, getSocket } from '../services/socket';

export interface PresenceInfo {
  online: boolean;
  lastSeenAt?: string | Date | null;
}
export interface TypingSignal {
  pairId: string;
  userId?: string;
  typing: boolean;
}

type Listener<T> = (payload: T) => void;

interface SocketContextType {
  connected: boolean;
  /** Increments on every (re)connect so hooks can re-sync history. */
  connectCount: number;
  presence: Record<string, PresenceInfo>;
  send: (req: MessageSendRequest) => Promise<MessageSendAck>;
  emitTyping: (pairId: string, typing: boolean) => void;
  markRead: (pairId: string, upToMessageId: string) => Promise<boolean>;
  deleteMessage: (pairId: string, messageId: string) => Promise<boolean>;
  fetchPresence: (pairId: string) => Promise<void>;
  onMessage: (cb: Listener<ChatMessage>) => () => void;
  onStatus: (cb: Listener<MessageStatusEvent>) => () => void;
  onDelete: (cb: Listener<MessageDeleteEvent>) => () => void;
  onTyping: (cb: Listener<TypingSignal>) => () => void;
  onCart: (cb: Listener<CartUpdateEvent>) => () => void;
  onUpdate: (cb: Listener<MessageUpdateEvent>) => () => void;
  updateMessage: (req: MessageUpdateEvent) => Promise<{ ok: boolean; error?: string }>;
}

const noop = () => () => {};
const SocketContext = createContext<SocketContextType>({
  connected: false,
  connectCount: 0,
  presence: {},
  send: async () => ({ ok: false, error: 'offline' }),
  emitTyping: () => {},
  markRead: async () => false,
  deleteMessage: async () => false,
  fetchPresence: async () => {},
  onMessage: noop,
  onStatus: noop,
  onDelete: noop,
  onTyping: noop,
  onCart: noop,
  onUpdate: noop,
  updateMessage: async () => ({ ok: false, error: 'offline' }),
});

const ACK_TIMEOUT_MS = 8000;

/**
 * Chat-facing view of the shared socket singleton. PingsContext owns login/logout of the connection;
 * this provider attaches chat listeners, pauses in the background and reconnects on foreground.
 */
export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token } = useAuth();
  const [connected, setConnected] = useState(false);
  const [connectCount, setConnectCount] = useState(0);
  const [presence, setPresence] = useState<Record<string, PresenceInfo>>({});

  const messageL = useRef(new Set<Listener<ChatMessage>>()).current;
  const statusL = useRef(new Set<Listener<MessageStatusEvent>>()).current;
  const deleteL = useRef(new Set<Listener<MessageDeleteEvent>>()).current;
  const typingL = useRef(new Set<Listener<TypingSignal>>()).current;
  const cartL = useRef(new Set<Listener<CartUpdateEvent>>()).current;
  const updateL = useRef(new Set<Listener<MessageUpdateEvent>>()).current;

  useEffect(() => {
    if (!token) {
      setConnected(false);
      setPresence({});
      return;
    }
    const socket = connectSocket(token); // idempotent: reuses the instance PingsContext created
    setConnected(socket.connected);

    const onConnect = () => {
      setConnected(true);
      setConnectCount((c) => c + 1);
    };
    const onDisconnect = () => setConnected(false);
    const onNew = (m: ChatMessage) => messageL.forEach((cb) => cb(m));
    const onStatus = (e: MessageStatusEvent) => statusL.forEach((cb) => cb(e));
    const onDel = (e: MessageDeleteEvent) => deleteL.forEach((cb) => cb(e));
    const onStart = (e: { pairId: string; userId?: string }) =>
      typingL.forEach((cb) => cb({ ...e, typing: true }));
    const onStop = (e: { pairId: string; userId?: string }) =>
      typingL.forEach((cb) => cb({ ...e, typing: false }));
    const onUpd = (e: MessageUpdateEvent) => updateL.forEach((cb) => cb(e));
    const onCartEv = (e: CartUpdateEvent) => cartL.forEach((cb) => cb(e));
    const onPresence = (e: PresenceUpdate) =>
      setPresence((p) => ({ ...p, [e.userId]: { online: e.online, lastSeenAt: e.lastSeenAt } }));

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on(EV.messageNew, onNew);
    socket.on(EV.messageStatus, onStatus);
    socket.on(EV.messageDelete, onDel);
    socket.on(EV.typingStart, onStart);
    socket.on(EV.typingStop, onStop);
    socket.on(EV.presenceUpdate, onPresence);
    socket.on(EV.cartUpdate, onCartEv);
    socket.on(EV.messageUpdate, onUpd);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off(EV.messageNew, onNew);
      socket.off(EV.messageStatus, onStatus);
      socket.off(EV.messageDelete, onDel);
      socket.off(EV.typingStart, onStart);
      socket.off(EV.typingStop, onStop);
      socket.off(EV.presenceUpdate, onPresence);
      socket.off(EV.cartUpdate, onCartEv);
      socket.off(EV.messageUpdate, onUpd);
    };
  }, [token, messageL, statusL, deleteL, typingL, cartL, updateL]);

  // Pause in background (partner sees us go offline), reconnect on foreground.
  useEffect(() => {
    if (!token) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        getSocket()?.disconnect();
      } else if (state === 'active') {
        connectSocket(token);
      }
    });
    return () => sub.remove();
  }, [token]);

  const send = useCallback((req: MessageSendRequest) => {
    return new Promise<MessageSendAck>((resolve) => {
      const s = getSocket();
      if (!s || !s.connected) return resolve({ ok: false, error: 'offline' });
      s.timeout(ACK_TIMEOUT_MS).emit(EV.messageSend, req, (err: unknown, ack: MessageSendAck) => {
        resolve(err || !ack ? { ok: false, error: 'timeout' } : ack);
      });
    });
  }, []);

  const emitTyping = useCallback((pairId: string, typing: boolean) => {
    const s = getSocket();
    if (s?.connected) s.emit(typing ? EV.typingStart : EV.typingStop, { pairId });
  }, []);

  const markRead = useCallback((pairId: string, upToMessageId: string) => {
    return new Promise<boolean>((resolve) => {
      const s = getSocket();
      if (!s || !s.connected) return resolve(false);
      s.timeout(ACK_TIMEOUT_MS).emit(EV.chatRead, { pairId, upToMessageId }, (err: unknown, r: any) =>
        resolve(!err && Boolean(r?.ok))
      );
    });
  }, []);

  const deleteMessage = useCallback((pairId: string, messageId: string) => {
    return new Promise<boolean>((resolve) => {
      const s = getSocket();
      if (!s || !s.connected) return resolve(false);
      s.timeout(ACK_TIMEOUT_MS).emit(EV.messageDelete, { pairId, messageId }, (err: unknown, r: any) =>
        resolve(!err && Boolean(r?.ok))
      );
    });
  }, []);

  const updateMessage = useCallback((req: MessageUpdateEvent) => {
    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const s = getSocket();
      if (!s || !s.connected) return resolve({ ok: false, error: 'offline' });
      s.timeout(ACK_TIMEOUT_MS).emit(EV.messageUpdate, req, (err: unknown, r: any) =>
        resolve(err || !r ? { ok: false, error: 'timeout' } : { ok: Boolean(r.ok), error: r.error })
      );
    });
  }, []);

  const fetchPresence = useCallback((pairId: string) => {
    return new Promise<void>((resolve) => {
      const s = getSocket();
      if (!s || !s.connected) return resolve();
      s.timeout(ACK_TIMEOUT_MS).emit(EV.presenceGet, { pairId }, (err: unknown, r: any) => {
        if (!err && r?.ok && r.userId) {
          setPresence((p) => ({ ...p, [r.userId]: { online: Boolean(r.online), lastSeenAt: r.lastSeenAt } }));
        }
        resolve();
      });
    });
  }, []);

  const sub = useCallback(
    <T,>(set: Set<Listener<T>>) =>
      (cb: Listener<T>) => {
        set.add(cb);
        return () => {
          set.delete(cb);
        };
      },
    []
  );

  const value = useMemo<SocketContextType>(
    () => ({
      connected,
      connectCount,
      presence,
      send,
      emitTyping,
      markRead,
      deleteMessage,
      fetchPresence,
      onMessage: sub(messageL),
      onStatus: sub(statusL),
      onDelete: sub(deleteL),
      onTyping: sub(typingL),
      onCart: sub(cartL),
      onUpdate: sub(updateL),
      updateMessage,
    }),
    [connected, connectCount, presence, send, emitTyping, markRead, deleteMessage, fetchPresence, updateMessage, sub, messageL, statusL, deleteL, typingL, cartL, updateL]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => useContext(SocketContext);
