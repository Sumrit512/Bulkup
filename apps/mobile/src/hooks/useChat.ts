import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  ChatMessage,
  MessagePayload,
  MessageStatus,
  MessageType,
  PairSummary,
  PairCartState,
  CartItem,
  normalizeMessage,
} from '@bulkup/shared';
import { api } from '../services/api';
import { useSocket } from '../context/SocketContext';

export type UiStatus = MessageStatus | 'sending' | 'failed';

export interface UiMessage extends Omit<ChatMessage, 'status'> {
  status: UiStatus;
  /** Set on optimistic messages; also lets retries and acks find the same row. */
  clientId?: string;
}

export interface SendInput {
  type?: MessageType;
  text?: string;
  payload?: MessagePayload | null;
  replyTo?: string | null;
}

const RANK: Record<UiStatus, number> = { failed: -1, sending: 0, sent: 1, delivered: 2, read: 3 };
const TYPING_THROTTLE_MS = 2000;
const TYPING_IDLE_MS = 2000;
const TYPING_SHOW_MS = 4000;
const PAGE = 30;

const ts = (m: { createdAt: string | Date }) => new Date(m.createdAt).getTime();
const newClientId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 6)}`;

function toUi(m: ChatMessage): UiMessage {
  const n = normalizeMessage(m);
  return { ...n, status: n.status as UiStatus };
}

/** Merge incoming server messages into the list: dedupe by id and clientId, status only moves forward. */
export function mergeMessages(prev: UiMessage[], incoming: UiMessage[]): UiMessage[] {
  const list = prev.slice();
  for (const inc of incoming) {
    let idx = list.findIndex((m) => m.id === inc.id);
    if (idx < 0 && inc.clientId) {
      idx = list.findIndex((m) => m.clientId === inc.clientId && m.senderId === inc.senderId);
    }
    if (idx < 0) {
      list.push(inc);
      continue;
    }
    const cur = list[idx];
    const status = RANK[inc.status] >= RANK[cur.status] || cur.status === 'failed' ? inc.status : cur.status;
    list[idx] = { ...cur, ...inc, status };
  }
  return list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => ts(a.m) - ts(b.m) || a.i - b.i)
    .map((x) => x.m);
}

export function useChat(opts: {
  pairId: string;
  myId: string;
  myName: string;
  partnerId: string;
  /** Chat screen is on top (used for read receipts). */
  focused?: boolean;
}) {
  const { pairId, myId, myName, partnerId, focused = true } = opts;
  const socket = useSocket();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const messagesRef = useRef<UiMessage[]>([]);
  messagesRef.current = messages;
  const sendInputs = useRef(new Map<string, SendInput>());
  const lastReadSent = useRef<string | null>(null);

  // ---- app state ----
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // ---- full-history summary (totals, stage, mute/block state) ----
  const [summary, setSummary] = useState<PairSummary | null>(null);
  const refreshSummary = useCallback(async () => {
    const next = await api.getSummary(pairId);
    if (next) setSummary(next);
  }, [pairId]);

  // refresh when an items / status / split message arrives, changes or is deleted
  const summaryKey = useMemo(
    () =>
      messages
        .filter((m) => m.type === 'items' || m.type === 'status' || m.type === 'split')
        .map((m) => `${m.id}${m.deletedAt ? 'x' : ''}`)
        .join(','),
    [messages]
  );
  useEffect(() => {
    const t = setTimeout(refreshSummary, 250);
    return () => clearTimeout(t);
  }, [summaryKey, refreshSummary, socket.connectCount]);

  useEffect(() => setSummary(null), [pairId]);

  // ---- shared cart: loaded over REST, kept live by cart:update ----
  const [cart, setCart] = useState<PairCartState | null>(null);
  const refreshCart = useCallback(async () => {
    const next = await api.getCart(pairId);
    if (next) setCart(next);
  }, [pairId]);
  useEffect(() => {
    setCart(null);
    void refreshCart();
  }, [refreshCart, socket.connectCount]);
  useEffect(() => {
    return socket.onCart((e) => {
      if (e.pairId !== pairId) return;
      setCart(e.cart);
      void refreshSummary();
    });
  }, [socket, pairId, refreshSummary]);
  /** UPI payment status: socket first, REST fallback. Resolves to an error message or null. */
  const updateUpi = useCallback(
    async (messageId: string, status: 'paid' | 'received') => {
      let r = await socket.updateMessage({ pairId, messageId, payload: { status } as any });
      if (!r.ok && (r.error === 'offline' || r.error === 'timeout')) r = await api.updateMessagePayload(pairId, messageId, { status });
      return r.ok ? null : r.error || 'Could not update';
    },
    [socket, pairId]
  );
  const saveCart = useCallback(
    async (items: CartItem[]) => {
      const r = await api.putCart(pairId, items);
      if (r.cart) {
        setCart(r.cart);
        void refreshSummary();
      }
      return r;
    },
    [pairId, refreshSummary]
  );

  // ---- history (initial + after every reconnect) ----
  const loadLatest = useCallback(async () => {
    const page = await api.getMessagesPage(pairId, { limit: PAGE });
    if (page) {
      setMessages((prev) => mergeMessages(prev, page.messages.map(toUi)));
      setHasMore((h) => (messagesRef.current.length === 0 ? page.hasMore : h || page.hasMore));
    }
    setLoading(false);
  }, [pairId]);

  useEffect(() => {
    setMessages([]);
    setHasMore(false);
    setLoading(true);
    lastReadSent.current = null;
    sendInputs.current.clear();
  }, [pairId]);

  useEffect(() => {
    loadLatest();
  }, [loadLatest, socket.connectCount]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore) return;
    const oldest = messagesRef.current.find((m) => !m.id.startsWith('local_'));
    if (!oldest) return;
    setLoadingOlder(true);
    const page = await api.getMessagesPage(pairId, { limit: PAGE, before: oldest.id });
    if (page) {
      setMessages((prev) => mergeMessages(prev, page.messages.map(toUi)));
      setHasMore(page.hasMore);
    }
    setLoadingOlder(false);
  }, [pairId, hasMore, loadingOlder]);

  // ---- live events ----
  useEffect(() => {
    const offMsg = socket.onMessage((m) => {
      if (m.pairRequestId !== pairId) return;
      setMessages((prev) => mergeMessages(prev, [toUi(m)]));
      if (m.senderId !== myId) setPartnerTyping(false);
    });
    const offStatus = socket.onStatus((e) => {
      if (e.pairId !== pairId) return;
      const ids = new Set(e.messageIds);
      setMessages((prev) =>
        prev.map((m) =>
          ids.has(m.id) && RANK[e.status] > RANK[m.status]
            ? {
                ...m,
                status: e.status,
                ...(e.status === 'read' ? { readAt: e.at } : { deliveredAt: e.at }),
              }
            : m
        )
      );
    });
    const offUpd = socket.onUpdate((e) => {
      if (e.pairId !== pairId) return;
      setMessages((prev) => prev.map((m) => (m.id === e.messageId ? { ...m, payload: e.payload } : m)));
    });
    const offDel = socket.onDelete((e) => {
      if (e.pairId !== pairId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === e.messageId ? { ...m, deletedAt: e.deletedAt, text: '', payload: null } : m))
      );
    });
    return () => {
      offMsg();
      offStatus();
      offUpd();
      offDel();
    };
  }, [socket, pairId, myId]);

  // ---- partner typing (shown for at most 4s after the last typing:start) ----
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const off = socket.onTyping((e) => {
      if (e.pairId !== pairId) return;
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (e.typing) {
        setPartnerTyping(true);
        typingTimer.current = setTimeout(() => setPartnerTyping(false), TYPING_SHOW_MS);
      } else {
        setPartnerTyping(false);
      }
    });
    return () => {
      off();
      if (typingTimer.current) clearTimeout(typingTimer.current);
      setPartnerTyping(false);
    };
  }, [socket, pairId]);

  // ---- my typing ----
  const typingActive = useRef(false);
  const lastStartAt = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (typingActive.current) {
      typingActive.current = false;
      socket.emitTyping(pairId, false);
    }
    lastStartAt.current = 0;
  }, [socket, pairId]);

  const notifyTyping = useCallback(
    (text: string) => {
      if (!text.trim()) return stopTyping();
      const now = Date.now();
      if (now - lastStartAt.current >= TYPING_THROTTLE_MS) {
        lastStartAt.current = now;
        typingActive.current = true;
        socket.emitTyping(pairId, true);
      }
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
    },
    [socket, pairId, stopTyping]
  );

  useEffect(() => stopTyping, [stopTyping]); // on leaving the screen

  // ---- sending ----
  const deliver = useCallback(
    async (clientId: string, input: SendInput) => {
      const body = {
        clientId,
        type: input.type || 'text',
        text: input.text,
        payload: input.payload ?? null,
        replyTo: input.replyTo ?? null,
      };
      let saved: ChatMessage | null = null;
      const ack = await socket.send({ pairId, ...body });
      if (ack.ok) {
        saved = ack.message;
      } else {
        // socket down, timed out or rejected: try REST with the same clientId (idempotent on the server)
        try {
          saved = await api.sendChatMessage(pairId, body);
        } catch {
          saved = null;
        }
      }
      if (saved) {
        sendInputs.current.delete(clientId);
        setMessages((prev) => mergeMessages(prev, [toUi(saved!)]));
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.clientId === clientId && m.status === 'sending' ? { ...m, status: 'failed' } : m))
        );
      }
    },
    [socket, pairId]
  );

  const send = useCallback(
    (input: SendInput) => {
      const clientId = newClientId();
      stopTyping();
      sendInputs.current.set(clientId, input);
      const optimistic: UiMessage = {
        id: `local_${clientId}`,
        clientId,
        pairRequestId: pairId,
        senderId: myId,
        senderName: myName,
        text: input.text?.trim() || '',
        type: input.type || 'text',
        payload: input.payload ?? null,
        replyTo: input.replyTo ?? null,
        status: 'sending',
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => mergeMessages(prev, [optimistic]));
      void deliver(clientId, input);
    },
    [pairId, myId, myName, deliver, stopTyping]
  );

  const retry = useCallback(
    (clientId: string) => {
      const input = sendInputs.current.get(clientId);
      if (!input) return;
      setMessages((prev) => prev.map((m) => (m.clientId === clientId ? { ...m, status: 'sending' } : m)));
      void deliver(clientId, input);
    },
    [deliver]
  );

  const discardFailed = useCallback((clientId: string) => {
    sendInputs.current.delete(clientId);
    setMessages((prev) => prev.filter((m) => !(m.clientId === clientId && m.status === 'failed')));
  }, []);

  const remove = useCallback(
    async (messageId: string) => {
      const ok = (await socket.deleteMessage(pairId, messageId)) || (await api.deleteChatMessage(pairId, messageId));
      if (ok) {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, deletedAt: new Date().toISOString(), text: '', payload: null } : m))
        );
      }
      return ok;
    },
    [socket, pairId]
  );

  // ---- read receipts: only while focused, app active and connected ----
  const lastPartnerMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.senderId !== myId && !m.id.startsWith('local_')) return m.id;
    }
    return null;
  }, [messages, myId]);

  useEffect(() => {
    if (!focused || !appActive || !socket.connected || !lastPartnerMessageId) return;
    if (lastReadSent.current === lastPartnerMessageId) return;
    lastReadSent.current = lastPartnerMessageId;
    socket.markRead(pairId, lastPartnerMessageId).then((ok) => {
      if (!ok && lastReadSent.current === lastPartnerMessageId) lastReadSent.current = null;
    });
  }, [focused, appActive, socket.connected, lastPartnerMessageId, pairId, socket]);

  // ---- partner presence ----
  useEffect(() => {
    if (socket.connected) void socket.fetchPresence(pairId);
  }, [socket.connected, pairId]); // eslint-disable-line react-hooks/exhaustive-deps

  const partnerPresence = socket.presence[partnerId];

  return {
    messages,
    loading,
    hasMore,
    loadingOlder,
    loadOlder,
    send,
    retry,
    discardFailed,
    remove,
    notifyTyping,
    stopTyping,
    partnerTyping,
    partnerOnline: Boolean(partnerPresence?.online),
    partnerLastSeenAt: partnerPresence?.lastSeenAt ?? null,
    connected: socket.connected,
    summary,
    cart,
    saveCart,
    updateUpi,
    refreshSummary,
    patchSummary: (patch: Partial<PairSummary>) => setSummary((s) => (s ? { ...s, ...patch } : s)),
  };
}
