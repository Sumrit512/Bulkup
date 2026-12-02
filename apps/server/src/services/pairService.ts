import mongoose from 'mongoose';
import { PairRequest, PairRequestStatus, Platform, ChatMessage } from '@bulkup/shared';
import { PairRequestModel } from '../models/PairRequest';
import { ChatMessageModel } from '../models/ChatMessage';
import { isMongoConnected } from '../config/db';
import crypto from 'crypto';

let inMemoryPairRequests: PairRequest[] = [];
let inMemoryChatMessages: ChatMessage[] = [];

export class PairService {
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
    targetUserId: string;
    targetUserName?: string;
    platform: Platform;
    message?: string;
  }): Promise<PairRequest> {
    const pairData: any = {
      pingId: params.pingId,
      requesterId: params.requesterId,
      requesterName: params.requesterName,
      requesterAvatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${params.requesterId}`,
      targetUserId: params.targetUserId,
      targetUserName: params.targetUserName || 'Neighbor',
      targetUserAvatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${params.targetUserId}`,
      platform: params.platform,
      status: 'pending' as PairRequestStatus,
      message: params.message || 'Hey! Want to combine our orders and split delivery?',
      createdAt: new Date(),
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

    const memoryRequest: PairRequest = {
      ...pairData,
      id: createdId,
    };
    inMemoryPairRequests.unshift(memoryRequest);

    // If target is a demo seeded neighbor, auto-accept after 2 seconds & send greeting
    if (params.targetUserId.startsWith('user_') && params.targetUserId !== 'user_local_me') {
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
   * Get all pair requests for a user (either sent or received)
   */
  static async getUserRequests(userId: string): Promise<PairRequest[]> {
    if (isMongoConnected()) {
      try {
        const docs = await PairRequestModel.find({
          $or: [{ requesterId: userId }, { targetUserId: userId }],
        })
          .sort({ createdAt: -1 })
          .lean();

        return docs.map((doc: any) => ({
          ...doc,
          id: doc._id.toString(),
        }));
      } catch (err) {
        console.error('[PairService] Error fetching pair requests from mongo:', err);
      }
    }

    return inMemoryPairRequests.filter(
      (r) => r.requesterId === userId || r.targetUserId === userId
    );
  }

  /**
   * Update request status (accepted / declined)
   */
  static async updateStatus(
    requestId: string,
    targetUserId: string,
    status: PairRequestStatus
  ): Promise<PairRequest | null> {
    const memReq = inMemoryPairRequests.find((r) => r.id === requestId);
    if (memReq) {
      memReq.status = status;
      memReq.updatedAt = new Date();
    }

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(requestId)) {
      try {
        const doc = await PairRequestModel.findOneAndUpdate(
          { _id: requestId },
          { $set: { status, updatedAt: new Date() } },
          { new: true }
        ).lean();

        if (doc) {
          return {
            ...(doc as any),
            id: (doc as any)._id.toString(),
          };
        }
      } catch (err) {
        console.error('[PairService] Error updating pair request in mongo:', err);
      }
    }

    return memReq || null;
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

    // If sent by the host to a demo user, simulate realistic peer reply after 2 seconds
    if (params.senderId === 'user_local_me') {
      setTimeout(async () => {
        try {
          const req = await PairService.getById(params.pairRequestId);
          if (req) {
            const peerId = req.requesterId === params.senderId ? req.targetUserId : req.requesterId;
            const peerName = req.requesterId === params.senderId ? (req.targetUserName || 'Partner') : req.requesterName;

            if (peerId.startsWith('user_') && peerId !== 'user_local_me') {
              const lower = params.text.toLowerCase();
              let chosenReply = `Got it! Adding that to our ${req.platform.toUpperCase()} cart now. Let me know if you need anything else! 🙌`;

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
            }
          }
        } catch (e) {
          console.warn('Error in simulated reply:', e);
        }
      }, 2000);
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
