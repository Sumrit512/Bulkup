import mongoose from 'mongoose';
import { PairRequest, PairRequestStatus, Platform, PLATFORMS, ChatMessage, CartItem, UserCart, POOL_DURATION_MINUTES, formatMessagePreview } from '@bulkup/shared';
import { PairRequestModel } from '../models/PairRequest';
import { ChatMessageModel } from '../models/ChatMessage';
import { PingModel } from '../models/Ping';
import { isMongoConnected } from '../config/db';
import { SocketService } from './socketService';
import { ChatService, chatMemory } from './chatService';
import crypto from 'crypto';

let inMemoryPairRequests: any[] = [];
let onPingPairedCallback: ((pingId: string) => void) | null = null;
let getActivePlatformsCallback: ((userId: string) => Promise<Platform[]>) | null = null;

export class PairPlatformMismatchError extends Error {
  code = 'PLATFORM_MISMATCH';
  statusCode = 409;
  constructor(message: string) {
    super(message);
  }
}

function sanitizeUserKey(userId: string): string {
  return String(userId).replace(/[.$]/g, '_');
}

type PreviewMessageInput = {
  senderId: string;
  text?: string;
  type?: string;
  payload?: any;
  deletedAt?: string | Date | null;
  createdAt: string | Date;
  suppressed?: boolean;
  visibleTo?: string[] | null;
};

function enrichPairForUser(
  rawDoc: any,
  userId: string,
  pairMessages: PreviewMessageInput[]
): PairRequest {
  const userKey = sanitizeUserKey(userId);
  const lastReadRaw = rawDoc.lastReadAtByUser?.[userKey] || rawDoc.lastReadAtByUser?.[userId];
  const lastReadMs = lastReadRaw ? new Date(lastReadRaw).getTime() : 0;

  let unseenMessageCount = 0;
  let lastMessageAt: Date | string | undefined;
  let lastMessageSenderId: string | undefined;
  let lastMessageText: string | undefined;

  for (const m of pairMessages) {
    if (m.suppressed && m.senderId !== userId) continue;
    if (m.visibleTo && !m.visibleTo.includes(userId)) continue;
    const msgTime = new Date(m.createdAt).getTime();
    if (!lastMessageAt || msgTime >= new Date(lastMessageAt).getTime()) {
      lastMessageAt = m.createdAt;
      lastMessageSenderId = m.senderId;
      lastMessageText = formatMessagePreview(m);
    }
    if (m.senderId !== userId && msgTime > lastReadMs) {
      unseenMessageCount += 1;
    }
  }

  const reqSeenRaw = rawDoc.requestSeenByUser?.[userKey] || rawDoc.requestSeenByUser?.[userId];
  const reqSeenMs = reqSeenRaw ? new Date(reqSeenRaw).getTime() : 0;
  const reqActivityMs = new Date(rawDoc.updatedAt || rawDoc.createdAt || 0).getTime();
  const isSelfSentPending = rawDoc.requesterId === userId && rawDoc.status === 'pending';
  const isRequestSeen = isSelfSentPending || reqSeenMs >= reqActivityMs;

  const cleaned: any = { ...rawDoc };
  cleaned.id = (rawDoc._id || rawDoc.id).toString();
  cleaned.pingId = rawDoc.pingId?.toString?.() || rawDoc.pingId;
  delete cleaned._id;
  delete cleaned.__v;
  delete cleaned.mutedBy;
  delete cleaned.deletedBy;
  delete cleaned.lastReadAtByUser;
  delete cleaned.requestSeenByUser;

  return {
    ...cleaned,
    unseenMessageCount,
    isRequestSeen,
    ...(lastMessageAt ? { lastMessageAt, lastMessageSenderId, lastMessageText } : {}),
  };
}

export class PairService {
  static setOnPingPaired(cb: (pingId: string) => void) {
    onPingPairedCallback = cb;
  }

  static setGetActivePlatforms(cb: (userId: string) => Promise<Platform[]>) {
    getActivePlatformsCallback = cb;
  }

  static formatMismatchMessage(
    activePlatforms: Platform[],
    targetPlatform: Platform,
    verb: 'send' | 'accept'
  ): string {
    const activeNames = activePlatforms.map((p) => PLATFORMS[p]?.name || p).join(' / ');
    const targetName = PLATFORMS[targetPlatform]?.name || targetPlatform;
    const actionPhrase =
      verb === 'accept' ? `accept ${activeNames} requests` : `send requests to ${activeNames} orders`;
    return `You already have an active ${activeNames} ping. You can only ${actionPhrase}, not ${targetName}.`;
  }

  static async assertSamePlatformOrThrow(
    userId: string,
    targetPlatform: Platform,
    verb: 'send' | 'accept'
  ): Promise<void> {
    if (!getActivePlatformsCallback) return;
    const activePlatforms = await getActivePlatformsCallback(userId);
    if (activePlatforms.length > 0 && !activePlatforms.includes(targetPlatform)) {
      throw new PairPlatformMismatchError(
        this.formatMismatchMessage(activePlatforms, targetPlatform, verb)
      );
    }
  }
  /**
   * Look up a single pair request by ID (MongoDB first, then in-memory fallback)
   */
  static async getById(requestId: string): Promise<PairRequest | null> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(requestId)) {
      try {
        const doc = await PairRequestModel.findById(requestId).lean();
        if (doc) {
          return {
            ...(doc as any),
            id: (doc as any)._id.toString(),
          };
        }
      } catch (err) {
        console.error('[PairService] Error fetching pair request by ID from mongo:', err);
      }
    }

    return inMemoryPairRequests.find((r) => r.id === requestId) || null;
  }

  /** True while somebody's request for this ping is waiting for the owner's answer. */
  static async hasPendingForPing(pingId: string): Promise<boolean> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pingId)) {
      return !!(await PairRequestModel.exists({ pingId, status: 'pending' }));
    }
    return inMemoryPairRequests.some((r) => r.pingId === pingId && r.status === 'pending');
  }

  /**
   * Send a pair request to another user's ping
   */
  static async requestPair(params: {
    pingId: string;
    requesterId: string;
    requesterName: string;
    requesterAvatar?: string;
    targetUserId: string;
    targetUserName?: string;
    targetUserAvatar?: string;
    platform: Platform;
    message?: string;
    isDemo?: boolean;
    skipAutoAcceptSimulation?: boolean;
  }): Promise<PairRequest> {
    await this.assertSamePlatformOrThrow(params.requesterId, params.platform, 'send');

    // Check if an active pending/accepted request already exists from this requester for this ping
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(params.pingId)) {
      const existing = await PairRequestModel.findOne({
        pingId: params.pingId,
        requesterId: params.requesterId,
        status: { $in: ['pending', 'accepted'] },
      }).lean();
      if (existing) {
        return {
          ...(existing as any),
          id: (existing as any)._id.toString(),
          pingId: (existing as any).pingId?.toString?.() || params.pingId,
        };
      }
    } else {
      const existing = inMemoryPairRequests.find(
        (r) =>
          r.pingId === params.pingId &&
          r.requesterId === params.requesterId &&
          (r.status === 'pending' || r.status === 'accepted')
      );
      if (existing) return existing;
    }

    const isDemo = Boolean(params.isDemo || params.targetUserId.startsWith('user_'));

    const now = new Date();
    const requesterKey = sanitizeUserKey(params.requesterId);
    const pairData: any = {
      pingId: params.pingId,
      requesterId: params.requesterId,
      requesterName: params.requesterName,
      requesterAvatar:
        params.requesterAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${params.requesterId}`,
      targetUserId: params.targetUserId,
      targetUserName: params.targetUserName || 'Neighbor',
      targetUserAvatar:
        params.targetUserAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${params.targetUserId}`,
      platform: params.platform,
      status: 'pending' as PairRequestStatus,
      isDemo,
      message: params.message || 'Hey! Want to combine our orders and split delivery?',
      lastReadAtByUser: {},
      requestSeenByUser: { [requesterKey]: now },
      createdAt: now,
    };

    let createdId: string = crypto.randomUUID();

    if (isMongoConnected()) {
      try {
        const doc = await PairRequestModel.create(pairData);
        createdId = doc._id.toString();
        pairData.id = createdId;
      } catch (err) {
        console.error('[PairService] Error creating mongo pair request:', err);
      }
    }

    const memEntry: any = {
      ...pairData,
      id: createdId,
    };
    inMemoryPairRequests.unshift(memEntry);

    const memoryRequest = enrichPairForUser(memEntry, params.requesterId, []);
    SocketService.emitPairEvent('pair:created', enrichPairForUser(memEntry, params.targetUserId, []));

    // If target is a demo seeded neighbor and caller didn't opt out, auto-accept after ~1.8s
    if (isDemo && !params.skipAutoAcceptSimulation) {
      setTimeout(async () => {
        try {
          await PairService.updateStatus(createdId, params.targetUserId, 'accepted');
          await PairService.sendMessage({
            pairRequestId: createdId,
            senderId: params.targetUserId,
            senderName: params.targetUserName || 'Neighbor',
            text: `Hey! Thanks for pairing up on ${params.platform.toUpperCase()}! What items would you like to add to the cart? 🛒`,
          });
        } catch (e) {
          console.warn('Auto-accept error:', e);
        }
      }, 1800);
    }

    return memoryRequest;
  }

  /**
   * Get all pair requests for a user (either sent or received) with unseen counts
   */
  static async getUserRequests(userId: string): Promise<PairRequest[]> {
    if (isMongoConnected()) {
      try {
        const docs = await PairRequestModel.find({
          $or: [{ requesterId: userId }, { targetUserId: userId }],
          deletedBy: { $ne: userId },
        })
          .sort({ createdAt: -1 })
          .lean();

        const pairIds = docs.map((d: any) => d._id.toString());
        const msgsByPair = new Map<string, PreviewMessageInput[]>();

        if (pairIds.length > 0) {
          const allMsgs = await ChatMessageModel.find({
            pairRequestId: { $in: pairIds },
          })
            .select('pairRequestId senderId text type deletedAt createdAt suppressed visibleTo payload.total payload.label payload.amount payload.text payload.caption')
            .lean();

          for (const m of allMsgs as any[]) {
            const pid = String(m.pairRequestId);
            const arr = msgsByPair.get(pid) || [];
            arr.push({
              senderId: m.senderId,
              text: m.text,
              type: m.type,
              payload: m.payload,
              deletedAt: m.deletedAt,
              createdAt: m.createdAt,
              suppressed: m.suppressed,
              visibleTo: m.visibleTo,
            });
            msgsByPair.set(pid, arr);
          }
        }

        return docs.map((doc: any) =>
          enrichPairForUser(doc, userId, msgsByPair.get(doc._id.toString()) || [])
        );
      } catch (err) {
        console.error('[PairService] Error fetching pair requests from mongo:', err);
      }
    }

    return inMemoryPairRequests
      .filter(
        (r) =>
          (r.requesterId === userId || r.targetUserId === userId) &&
          (!Array.isArray(r.deletedBy) || !r.deletedBy.includes(userId))
      )
      .map((r) =>
        enrichPairForUser(
          r,
          userId,
          chatMemory.filter((m) => m.pairRequestId === r.id)
        )
      );
  }

  /**
   * Mark all messages in a conversation as read/seen for this user
   */
  static async markChatRead(pairRequestId: string, userId: string): Promise<boolean> {
    const existing = await this.getById(pairRequestId);
    if (!existing) return false;
    if (existing.requesterId !== userId && existing.targetUserId !== userId) {
      return false;
    }

    const now = new Date();
    const userKey = sanitizeUserKey(userId);

    const memReq = inMemoryPairRequests.find((r) => r.id === pairRequestId);
    if (memReq) {
      memReq.lastReadAtByUser = { ...(memReq.lastReadAtByUser || {}), [userKey]: now };
      memReq.requestSeenByUser = { ...(memReq.requestSeenByUser || {}), [userKey]: now };
    }

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairRequestId)) {
      await PairRequestModel.updateOne(
        { _id: pairRequestId },
        {
          $set: {
            [`lastReadAtByUser.${userKey}`]: now,
            [`requestSeenByUser.${userKey}`]: now,
          },
        }
      ).catch((err) => console.error('[PairService] Error marking chat read:', err));
    }

    return true;
  }

  /**
   * Mark all pair requests as seen for this user (without marking unread chat messages read)
   */
  static async markAllRequestsSeen(userId: string): Promise<void> {
    const now = new Date();
    const userKey = sanitizeUserKey(userId);

    for (const r of inMemoryPairRequests) {
      if (r.requesterId === userId || r.targetUserId === userId) {
        r.requestSeenByUser = { ...(r.requestSeenByUser || {}), [userKey]: now };
      }
    }

    if (isMongoConnected()) {
      await PairRequestModel.updateMany(
        { $or: [{ requesterId: userId }, { targetUserId: userId }] },
        { $set: { [`requestSeenByUser.${userKey}`]: now } }
      ).catch((err) => console.error('[PairService] Error marking requests seen:', err));
    }
  }

  /**
   * Update request status (accepted / declined) with ownership check
   */
  static async updateStatus(
    requestId: string,
    actorUserId: string,
    status: PairRequestStatus
  ): Promise<PairRequest | null> {
    const existing = await this.getById(requestId);
    if (!existing) {
      return null;
    }

    const canAct =
      existing.targetUserId === actorUserId ||
      (Boolean(existing.isDemo) && existing.requesterId === actorUserId);

    if (!canAct) {
      return null;
    }

    if (status === 'accepted') {
      await this.assertSamePlatformOrThrow(actorUserId, existing.platform, 'accept');
    }

    const now = new Date();
    const actorKey = sanitizeUserKey(actorUserId);

    const memReq = inMemoryPairRequests.find((r) => r.id === requestId);
    if (memReq) {
      memReq.status = status;
      if (status === 'accepted') memReq.expiresAt = new Date(now.getTime() + POOL_DURATION_MINUTES * 60_000);
      if (status === 'completed' && !memReq.deliveredAt) memReq.deliveredAt = now;
      memReq.updatedAt = now;
      memReq.requestSeenByUser = { ...(memReq.requestSeenByUser || {}), [actorKey]: now };
    }

    let rawResult: any = memReq || existing;

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(requestId)) {
      try {
        const doc = await PairRequestModel.findOneAndUpdate(
          { _id: requestId },
          {
            $set: {
              status,
              updatedAt: now,
              ...(status === 'accepted' ? { expiresAt: new Date(now.getTime() + POOL_DURATION_MINUTES * 60_000) } : {}),
              ...(status === 'completed' && !(existing as any).deliveredAt ? { deliveredAt: now } : {}),
              [`requestSeenByUser.${actorKey}`]: now,
            },
          },
          { new: true }
        ).lean();

        if (doc) {
          rawResult = doc;
        }
      } catch (err) {
        console.error('[PairService] Error updating pair request in mongo:', err);
      }
    }

    // Mark real (non-demo) pings as paired when accepted so strangers stop requesting them
    if (status === 'accepted' && !existing.isDemo) {
      const targetPingId = existing.pingId?.toString();
      if (targetPingId && onPingPairedCallback) {
        onPingPairedCallback(targetPingId);
      }
      if (isMongoConnected() && mongoose.Types.ObjectId.isValid(targetPingId || '')) {
        await PingModel.updateOne(
          { _id: targetPingId, status: 'active' },
          { $set: { status: 'paired' } }
        ).catch(() => {});
      }
    }

    const result = enrichPairForUser(rawResult, actorUserId, []);
    if (result) {
      SocketService.emitPairEvent('pair:updated', result);
      if (status === 'accepted' && !existing.isDemo) {
        SocketService.emitPingsChanged({
          action: 'paired',
          pingId: existing.pingId?.toString?.(),
          userId: existing.targetUserId,
        });
      }
    }

    return result;
  }

  static async isMutedBy(pairId: string, userId: string): Promise<boolean> {
    const pair: any = await this.getById(pairId);
    return Array.isArray(pair?.mutedBy) && pair.mutedBy.includes(userId);
  }

  static async setMuted(pairId: string, userId: string, muted: boolean): Promise<boolean> {
    const pair = await this.getById(pairId);
    if (!pair || (pair.requesterId !== userId && pair.targetUserId !== userId)) return false;
    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (mem) {
      const set = new Set<string>(mem.mutedBy || []);
      muted ? set.add(userId) : set.delete(userId);
      mem.mutedBy = Array.from(set);
    }
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId)) {
      await PairRequestModel.updateOne(
        { _id: pairId },
        muted ? { $addToSet: { mutedBy: userId } } : { $pull: { mutedBy: userId } }
      ).catch((err) => console.error('[PairService] setMuted error:', err));
    }
    return true;
  }

  static async isDeletedBy(pairId: string, userId: string): Promise<boolean> {
    const pair: any = await this.getById(pairId);
    return Array.isArray(pair?.deletedBy) && pair.deletedBy.includes(userId);
  }

  /**
   * Soft-delete a chat from one user's chat list while preserving order savings stats,
   * ratings, and the partner's copy.
   */
  static async deleteChat(
    pairId: string,
    userId: string
  ): Promise<{ ok: true } | { ok: false; error: string; code: number }> {
    const pair: any = await this.getById(pairId);
    if (!pair) return { ok: false, error: 'Pair conversation not found', code: 404 };
    if (pair.requesterId !== userId && pair.targetUserId !== userId) {
      return { ok: false, error: 'Not authorized for this conversation', code: 403 };
    }

    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (mem) {
      const set = new Set<string>(mem.deletedBy || []);
      set.add(userId);
      mem.deletedBy = Array.from(set);
    }

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId)) {
      await PairRequestModel.updateOne(
        { _id: pairId },
        { $addToSet: { deletedBy: userId } }
      );
    }

    SocketService.emitPairDeleted(userId, pairId);
    return { ok: true };
  }

  // ---------- shared cart storage ----------

  static async getCartData(pairId: string): Promise<{ carts: UserCart[]; locked: boolean } | null> {
    const pair: any = await this.getById(pairId);
    if (!pair) return null;
    const carts: UserCart[] = (pair.cart || []).map((c: any) => ({
      userId: c.userId,
      items: (c.items || []).map((i: any) => ({ id: i.id, name: i.name, qty: i.qty, price: i.price })),
      updatedAt: c.updatedAt,
    }));
    return { carts, locked: Boolean(pair.cartLocked) };
  }

  /**
   * Replace one user's own items. Returns 'locked' if the cart is locked.
   * Mongo is the source of truth when connected; the in-memory copy (kept for every pair) is mirrored.
   */
  static async setUserCart(pairId: string, userId: string, items: CartItem[]): Promise<'ok' | 'locked' | 'missing'> {
    const now = new Date();
    const mirror = () => {
      const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
      if (!mem) return;
      mem.cart = mem.cart || [];
      const mine = mem.cart.find((c: any) => c.userId === userId);
      if (mine) {
        mine.items = items;
        mine.updatedAt = now;
      } else mem.cart.push({ userId, items, updatedAt: now });
    };

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId) && (await PairRequestModel.exists({ _id: pairId }))) {
      const replaced = await PairRequestModel.updateOne(
        { _id: pairId, cartLocked: { $ne: true }, 'cart.userId': userId },
        { $set: { 'cart.$.items': items, 'cart.$.updatedAt': now } }
      );
      if (!replaced.matchedCount) {
        const pushed = await PairRequestModel.updateOne(
          { _id: pairId, cartLocked: { $ne: true }, 'cart.userId': { $ne: userId } },
          { $push: { cart: { userId, items, updatedAt: now } } }
        );
        if (!pushed.matchedCount) return 'locked';
      }
      mirror();
      return 'ok';
    }

    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (!mem) return 'missing';
    if (mem.cartLocked) return 'locked';
    mirror();
    return 'ok';
  }

  /** Stamp the delivery time once (idempotent) and mark the pair completed. Returns true the first time. */
  static async markDelivered(pairId: string): Promise<boolean> {
    const now = new Date();
    let first = false;
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId)) {
      const r = await PairRequestModel.updateOne(
        { _id: pairId, deliveredAt: null },
        { $set: { deliveredAt: now, status: 'completed', updatedAt: now } }
      );
      first = r.modifiedCount > 0;
    }
    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (mem && !mem.deliveredAt) {
      mem.deliveredAt = now;
      mem.status = 'completed';
      mem.updatedAt = now;
      first = first || !isMongoConnected();
    }
    if (first) {
      const updated = await this.getById(pairId);
      if (updated) {
        SocketService.emitPairEvent('pair:updated', enrichPairForUser(updated, updated.requesterId, []));
      }
    }
    return first;
  }

  /**
   * Leave the pool: lock the cart and mark the pair cancelled (status 'declined', the value the app already
   * uses for a pair that is not going ahead) with cancelledAt/cancelledBy so a leave can be told apart.
   */
  static async cancelPair(pairId: string, userId: string): Promise<boolean> {
    const pair = await this.getById(pairId);
    if (!pair || (pair.requesterId !== userId && pair.targetUserId !== userId)) return false;
    const now = new Date();
    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (mem) Object.assign(mem, { status: 'declined', cancelledAt: now, cancelledBy: userId, cartLocked: true, updatedAt: now });
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId)) {
      await PairRequestModel.updateOne(
        { _id: pairId },
        { $set: { status: 'declined', cancelledAt: now, cancelledBy: userId, cartLocked: true } }
      ).catch((err) => console.error('[PairService] cancelPair error:', err));
    }
    const updated: any = await this.getById(pairId);
    if (updated) {
      SocketService.emitPairEvent('pair:updated', enrichPairForUser(updated, pair.requesterId, []));
    }
    return true;
  }

  static async lockCart(pairId: string): Promise<void> {
    const mem: any = inMemoryPairRequests.find((r) => r.id === pairId);
    if (mem) mem.cartLocked = true;
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pairId)) {
      await PairRequestModel.updateOne({ _id: pairId }, { $set: { cartLocked: true } }).catch((err) =>
        console.error('[PairService] lockCart error:', err)
      );
    }
  }

  /** Delivered pairs the user belongs to (for savings stats). */
  static async listDeliveredPairs(userId: string): Promise<any[]> {
    const mine = (p: any) => p.requesterId === userId || p.targetUserId === userId;
    const byId = new Map<string, any>();
    // the in-memory copy exists for every pair; Mongo (when connected) wins on conflict
    for (const p of inMemoryPairRequests) if (mine(p) && p.deliveredAt) byId.set(p.id, p);
    if (isMongoConnected()) {
      const docs = await PairRequestModel.find({
        $or: [{ requesterId: userId }, { targetUserId: userId }],
        deliveredAt: { $ne: null },
      }).lean();
      for (const d of docs as any[]) byId.set(d._id.toString(), { ...d, id: d._id.toString() });
    }
    return Array.from(byId.values());
  }


  /**
   * Lightweight membership list used by realtime code: every pair the user belongs to.
   */
  static async listPairsLite(
    userId: string
  ): Promise<Array<{ id: string; requesterId: string; targetUserId: string; isDemo?: boolean }>> {
    if (isMongoConnected()) {
      try {
        const docs = await PairRequestModel.find({
          $or: [{ requesterId: userId }, { targetUserId: userId }],
        })
          .select('requesterId targetUserId isDemo')
          .lean();
        return docs.map((d: any) => ({
          id: d._id.toString(),
          requesterId: d.requesterId,
          targetUserId: d.targetUserId,
          isDemo: d.isDemo,
        }));
      } catch (err) {
        console.error('[PairService] listPairsLite error:', err);
      }
    }
    return inMemoryPairRequests
      .filter((r) => r.requesterId === userId || r.targetUserId === userId)
      .map((r) => ({ id: r.id, requesterId: r.requesterId, targetUserId: r.targetUserId, isDemo: r.isDemo }));
  }

  /**
   * Send a plain text chat message. Kept for existing callers; all logic lives in ChatService.
   */
  static async sendMessage(params: {
    pairRequestId: string;
    senderId: string;
    senderName: string;
    text: string;
    clientId?: string;
  }): Promise<ChatMessage> {
    const res = await ChatService.send(
      params.pairRequestId,
      { id: params.senderId, name: params.senderName },
      { type: 'text', text: params.text, clientId: params.clientId }
    );
    if (!res.ok) throw new Error(res.error);
    return res.message;
  }

  static async getMessages(pairRequestId: string): Promise<ChatMessage[]> {
    return (await ChatService.list(pairRequestId)).messages;
  }
}
