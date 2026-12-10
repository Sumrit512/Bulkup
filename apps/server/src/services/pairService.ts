import mongoose from 'mongoose';
import { PairRequest, PairRequestStatus, Platform, ChatMessage } from '@bulkup/shared';
import { PairRequestModel } from '../models/PairRequest';
import { ChatMessageModel } from '../models/ChatMessage';
import { PingModel } from '../models/Ping';
import { isMongoConnected } from '../config/db';
import { SocketService } from './socketService';
import crypto from 'crypto';

let inMemoryPairRequests: any[] = [];
let inMemoryChatMessages: ChatMessage[] = [];
let onPingPairedCallback: ((pingId: string) => void) | null = null;

function sanitizeUserKey(userId: string): string {
  return String(userId).replace(/[.$]/g, '_');
}

function enrichPairForUser(
  rawDoc: any,
  userId: string,
  pairMessages: Array<{ senderId: string; createdAt: string | Date }>
): PairRequest {
  const userKey = sanitizeUserKey(userId);
  const lastReadRaw = rawDoc.lastReadAtByUser?.[userKey] || rawDoc.lastReadAtByUser?.[userId];
  const lastReadMs = lastReadRaw ? new Date(lastReadRaw).getTime() : 0;

  let unseenMessageCount = 0;
  let lastMessageAt: Date | string | undefined;
  let lastMessageSenderId: string | undefined;

  for (const m of pairMessages) {
    const msgTime = new Date(m.createdAt).getTime();
    if (!lastMessageAt || msgTime >= new Date(lastMessageAt).getTime()) {
      lastMessageAt = m.createdAt;
      lastMessageSenderId = m.senderId;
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
  delete cleaned.lastReadAtByUser;
  delete cleaned.requestSeenByUser;

  return {
    ...cleaned,
    unseenMessageCount,
    isRequestSeen,
    ...(lastMessageAt ? { lastMessageAt, lastMessageSenderId } : {}),
  };
}

export class PairService {
  static setOnPingPaired(cb: (pingId: string) => void) {
    onPingPairedCallback = cb;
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
        })
          .sort({ createdAt: -1 })
          .lean();

        const pairIds = docs.map((d: any) => d._id.toString());
        const msgsByPair = new Map<string, Array<{ senderId: string; createdAt: Date }>>();

        if (pairIds.length > 0) {
          const allMsgs = await ChatMessageModel.find({
            pairRequestId: { $in: pairIds },
          })
            .select('pairRequestId senderId createdAt')
            .lean();

          for (const m of allMsgs as any[]) {
            const pid = String(m.pairRequestId);
            const arr = msgsByPair.get(pid) || [];
            arr.push({ senderId: m.senderId, createdAt: m.createdAt });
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
      .filter((r) => r.requesterId === userId || r.targetUserId === userId)
      .map((r) =>
        enrichPairForUser(
          r,
          userId,
          inMemoryChatMessages.filter((m) => m.pairRequestId === r.id)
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

    const now = new Date();
    const actorKey = sanitizeUserKey(actorUserId);

    const memReq = inMemoryPairRequests.find((r) => r.id === requestId);
    if (memReq) {
      memReq.status = status;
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

  /**
   * Send a chat message within a pair
   */
  static async sendMessage(params: {
    pairRequestId: string;
    senderId: string;
    senderName: string;
    text: string;
  }): Promise<ChatMessage> {
    const msgData: any = {
      pairRequestId: params.pairRequestId,
      senderId: params.senderId,
      senderName: params.senderName,
      text: params.text,
      createdAt: new Date(),
    };

    let createdId: string = crypto.randomUUID();

    if (isMongoConnected()) {
      try {
        const doc = await ChatMessageModel.create(msgData);
        createdId = doc._id.toString();
      } catch (err) {
        console.error('[PairService] Mongo error sending message:', err);
      }
    }

    const memoryMsg: ChatMessage = {
      ...msgData,
      id: createdId,
    };
    inMemoryChatMessages.push(memoryMsg);

    // Simulate realistic peer reply ONLY for demo bot pairs when the real user sends a message
    const pairReq = await PairService.getById(params.pairRequestId);
    SocketService.emitChatMessage(memoryMsg, pairReq);

    if (pairReq?.isDemo) {
      const peerId = pairReq.requesterId === params.senderId ? pairReq.targetUserId : pairReq.requesterId;
      const peerName =
        pairReq.requesterId === params.senderId ? (pairReq.targetUserName || 'Partner') : pairReq.requesterName;

      // Only reply if the sender is the human requester, not the demo bot itself
      if (params.senderId === pairReq.requesterId && peerId !== params.senderId) {
        setTimeout(async () => {
          try {
            const lower = params.text.toLowerCase();
            let chosenReply = `Got it! Adding that to our ${pairReq.platform.toUpperCase()} cart now. Let me know if you need anything else! 🙌`;

            if (lower.includes('flat') || lower.includes('tower') || lower.includes('door') || lower.includes('drop')) {
              chosenReply = `Noted! I will ask the delivery rider to deliver to your door/flat as well once it arrives. 📍`;
            } else if (lower.includes('upi') || lower.includes('pay') || lower.includes('₹') || lower.includes('split')) {
              chosenReply = `Received payment details! I'll complete checkout right away. Saved on delivery fee! 🎉`;
            } else if (lower.includes('milk') || lower.includes('bread') || lower.includes('eggs') || lower.includes('chips')) {
              chosenReply = `Added to cart! That brings our total right to the free delivery threshold. Placed order! 🚀`;
            }

            await PairService.sendMessage({
              pairRequestId: params.pairRequestId,
              senderId: peerId,
              senderName: peerName,
              text: chosenReply,
            });
          } catch (e) {
            console.warn('Error in simulated reply:', e);
          }
        }, 2000);
      }
    }

    return memoryMsg;
  }

  /**
   * Get messages for a pair request
   */
  static async getMessages(pairRequestId: string): Promise<ChatMessage[]> {
    if (isMongoConnected()) {
      try {
        const docs = await ChatMessageModel.find({ pairRequestId })
          .sort({ createdAt: 1 })
          .lean();
        return docs.map((doc: any) => ({
          ...doc,
          id: doc._id.toString(),
        }));
      } catch (err) {
        console.error('[PairService] Mongo error fetching messages:', err);
      }
    }

    return inMemoryChatMessages.filter((m) => m.pairRequestId === pairRequestId);
  }
}
