import mongoose from 'mongoose';
import {
  AutoMatchResult,
  CreatePingDTO,
  MatchMode,
  PairRequest,
  Ping,
  Platform,
  QueryNearbyPingsDTO,
} from '@bulkup/shared';
import { PingModel } from '../models/Ping';
import { isMongoConnected } from '../config/db';
import { calculateDistanceMeters, generateOffsetCoord } from '../utils/geo';
import { PairService } from './pairService';
import { SocketService } from './socketService';
import { requestExpiryMinutes } from './requestExpiryService';
import crypto from 'crypto';

// In-memory store fallback for zero-configuration instant development
let inMemoryPings: Ping[] = [];

PairService.setGetActivePlatforms((userId) => PingService.getActiveUserPlatforms(userId));

PairService.setOnPingPaired((pingId) => {
  const memPing = inMemoryPings.find((p) => p.id === pingId);
  if (memPing && memPing.status === 'active') {
    memPing.status = 'paired';
  }
});

export class PingService {
  /**
   * Find pings within radius (10m - 1000m)
   */
  static async findNearby(
    query: QueryNearbyPingsDTO & { excludeUserId?: string }
  ): Promise<Ping[]> {
    const { latitude, longitude, radiusMeters = 100, platform, excludeUserId } = query;
    const clampedRadius = Math.min(Math.max(radiusMeters, 10), 1000);
    const now = new Date();

    if (isMongoConnected()) {
      try {
        const filter: any = {
          location: {
            $nearSphere: {
              $geometry: {
                type: 'Point',
                coordinates: [longitude, latitude],
              },
              $maxDistance: clampedRadius,
            },
          },
          status: 'active',
          expiresAt: { $gt: now },
          // pings whose search window ended are out of matching even before the sweep marks them expired
          $or: [{ searchExpiresAt: null }, { searchExpiresAt: { $exists: false } }, { searchExpiresAt: { $gt: now } }],
        };

        if (platform) {
          filter.platform = platform;
        }
        if (excludeUserId) {
          filter.userId = { $ne: excludeUserId };
        }

        const docs = await PingModel.find(filter).lean();
        return docs
          .map((doc: any) => {
            const docLng = doc.location.coordinates[0];
            const docLat = doc.location.coordinates[1];
            const dist = calculateDistanceMeters(latitude, longitude, docLat, docLng);

            return {
              id: doc._id.toString(),
              userId: doc.userId,
              userName: doc.userName,
              userAvatar: doc.userAvatar,
              platform: doc.platform,
              cartShortageAmount: doc.cartShortageAmount,
              currentCartAmount: doc.currentCartAmount,
              note: doc.note,
              location: doc.location,
              addressName: doc.addressName,
              searchRadiusMeters: doc.searchRadiusMeters,
              matchMode: doc.matchMode,
              status: doc.status,
              isDemo: Boolean(doc.isDemo),
              expiresAt: doc.expiresAt,
              createdAt: doc.createdAt,
              distanceMeters: dist,
            };
          })
          .sort((a, b) => (a.distanceMeters || 0) - (b.distanceMeters || 0));
      } catch (err) {
        console.error('[PingService] Mongo query error, falling back to in-memory:', err);
      }
    }

    // In-memory calculation
    return inMemoryPings
      .filter((p) => {
        if (p.status !== 'active') return false;
        if (new Date(p.expiresAt) <= now) return false;
        if (p.searchExpiresAt && new Date(p.searchExpiresAt) <= now) return false;
        if (platform && p.platform !== platform) return false;
        if (excludeUserId && p.userId === excludeUserId) return false;

        const dist = calculateDistanceMeters(
          latitude,
          longitude,
          p.location.coordinates[1],
          p.location.coordinates[0]
        );
        return dist <= clampedRadius;
      })
      .map((p) => {
        const dist = calculateDistanceMeters(
          latitude,
          longitude,
          p.location.coordinates[1],
          p.location.coordinates[0]
        );
        return {
          ...p,
          distanceMeters: dist,
        };
      })
      .sort((a, b) => (a.distanceMeters || 0) - (b.distanceMeters || 0));
  }

  /**
   * Look up a single ping by ID
   */
  static async getById(pingId: string): Promise<Ping | null> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pingId)) {
      try {
        const doc = await PingModel.findById(pingId).lean();
        if (doc) {
          return {
            ...(doc as any),
            id: (doc as any)._id.toString(),
            isDemo: Boolean((doc as any).isDemo),
          };
        }
      } catch (err) {
        console.error('[PingService] Error fetching ping by ID:', err);
      }
    }

    return inMemoryPings.find((p) => p.id === pingId) || null;
  }

  /**
   * Create a new ping
   */
  static async create(
    userId: string,
    userName: string,
    dto: CreatePingDTO,
    userAvatar?: string,
    isDemo = false,
    suppressEmit = false
  ): Promise<Ping> {
    const durationMins = dto.durationMinutes || 45;
    const expiresAt = new Date(Date.now() + durationMins * 60 * 1000);
    const clampedRadius = Math.min(Math.max(dto.searchRadiusMeters || 100, 10), 1000);

    const pingData: any = {
      userId,
      userName,
      userAvatar: userAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${userId}`,
      platform: dto.platform,
      cartShortageAmount: dto.cartShortageAmount || 0,
      currentCartAmount: dto.currentCartAmount || 0,
      note: dto.note || '',
      location: {
        type: 'Point',
        coordinates: [dto.longitude, dto.latitude],
      },
      addressName: dto.addressName || 'Nearby location',
      searchRadiusMeters: clampedRadius,
      matchMode: dto.matchMode || 'manual',
      status: 'active',
      isDemo,
      expiresAt,
      // demo / seeded pings are never auto-expired
      ...(isDemo ? {} : { searchExpiresAt: new Date(Date.now() + requestExpiryMinutes() * 60 * 1000) }),
      createdAt: new Date(),
    };

    let createdPing: Ping;
    if (isMongoConnected()) {
      try {
        const doc = await PingModel.create(pingData);
        createdPing = {
          ...pingData,
          id: doc._id.toString(),
        };
      } catch (err) {
        console.error('[PingService] Error creating mongo ping, falling back to memory:', err);
        const memoryPing: Ping = {
          ...pingData,
          id: crypto.randomUUID(),
        };
        inMemoryPings.unshift(memoryPing);
        createdPing = memoryPing;
      }
    } else {
      const memoryPing: Ping = {
        ...pingData,
        id: crypto.randomUUID(),
      };
      inMemoryPings.unshift(memoryPing);
      createdPing = memoryPing;
    }

    // If created with matchMode === 'auto', immediately trigger automated pairing!
    if (dto.matchMode === 'auto') {
      setTimeout(async () => {
        try {
          await PingService.autoMatch({
            userId,
            userName,
            userAvatar,
            latitude: dto.latitude,
            longitude: dto.longitude,
            radiusMeters: clampedRadius,
            platform: dto.platform,
            cartShortageAmount: dto.cartShortageAmount,
            currentCartAmount: dto.currentCartAmount,
          });
        } catch (err) {
          console.warn('[PingService] Auto-match error on create:', err);
        }
      }, 600);
    }

    if (!suppressEmit) {
      SocketService.emitPingsChanged({ action: 'created', pingId: createdPing.id, userId });
    }

    return createdPing;
  }

  /**
   * Automatically find and pair with the nearest compatible active cart on the platform
   */
  static async autoMatch(params: {
    userId: string;
    userName: string;
    userAvatar?: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    platform?: Platform;
    cartShortageAmount?: number;
    currentCartAmount?: number;
  }): Promise<AutoMatchResult> {
    const {
      userId,
      userName,
      userAvatar,
      latitude,
      longitude,
      radiusMeters = 500,
      platform,
    } = params;

    const nowMs = Date.now();
    const ownPings = await PingService.getByUserId(userId);
    const activeOwnList = ownPings.filter(
      (p) => p.status === 'active' && new Date(p.expiresAt).getTime() > nowMs
    );
    const activePlatforms = Array.from(new Set(activeOwnList.map((p) => p.platform)));

    if (platform && activePlatforms.length > 0 && !activePlatforms.includes(platform)) {
      return {
        matched: false,
        message: PairService.formatMismatchMessage(activePlatforms, platform, 'send'),
      };
    }

    const effectivePlatform = platform || (activePlatforms.length === 1 ? activePlatforms[0] : undefined);

    // Look up requester's own active cart amount if not explicitly supplied
    let requesterCartAmount = params.currentCartAmount;
    if (requesterCartAmount === undefined) {
      const activeOwn = activeOwnList.find(
        (p) => !effectivePlatform || p.platform === effectivePlatform
      );
      requesterCartAmount = activeOwn?.currentCartAmount || 0;
    }

    // 1. Find nearby active pings (excluding user's own)
    const nearby = await PingService.findNearby({
      latitude,
      longitude,
      radiusMeters,
      platform: effectivePlatform,
      excludeUserId: userId,
    });

    // 2. Prioritize auto-matchable or demo carts, keeping closest first within tier
    const candidates = nearby
      .filter(
        (p) =>
          p.userId !== userId &&
          p.status === 'active' &&
          (activePlatforms.length === 0 || activePlatforms.includes(p.platform))
      )
      .sort((a, b) => {
        const aReady = a.matchMode === 'auto' || a.isDemo ? 0 : 1;
        const bReady = b.matchMode === 'auto' || b.isDemo ? 0 : 1;
        if (aReady !== bReady) return aReady - bReady;
        return (a.distanceMeters || 0) - (b.distanceMeters || 0);
      });

    if (candidates.length === 0) {
      return {
        matched: false,
        message: `No active carts found within ${radiusMeters}m to auto-match. Try increasing your radius or seeding demo pings!`,
      };
    }

    // 3. Select best candidate (closest compatible neighbor within range)
    const bestMatch = candidates[0];
    const shouldInstantAccept = Boolean(bestMatch.isDemo || bestMatch.matchMode === 'auto');
    const distMeters = Math.round(bestMatch.distanceMeters || 0);
    const candidateCartAmount = bestMatch.currentCartAmount || 0;

    // 4. Create pair request
    const pair = await PairService.requestPair({
      pingId: bestMatch.id,
      requesterId: userId,
      requesterName: userName,
      requesterAvatar: userAvatar,
      targetUserId: bestMatch.userId,
      targetUserName: bestMatch.userName,
      targetUserAvatar: bestMatch.userAvatar,
      platform: bestMatch.platform,
      isDemo: Boolean(bestMatch.isDemo),
      skipAutoAcceptSimulation: true,
      message: `⚡ Auto-Matched on ${bestMatch.platform.toUpperCase()}! Combining our carts to get free delivery.`,
    });

    if (!shouldInstantAccept) {
      const pendingResult: AutoMatchResult = {
        matched: false,
        pairRequest: pair,
        candidate: bestMatch,
        partnerName: bestMatch.userName,
        distanceMeters: distMeters,
        cartAmount: candidateCartAmount,
        platform: bestMatch.platform,
        message: `Sent a pair request to ${bestMatch.userName} on ${bestMatch.platform.toUpperCase()}! Waiting for them to accept.`,
      };
      SocketService.emitAutoMatchFound(userId, pendingResult);
      return pendingResult;
    }

    // 5. Instantly mark as accepted (target neighbor has Auto-Match enabled or is a demo bot)
    const accepted = await PairService.updateStatus(pair.id, bestMatch.userId, 'accepted');
    const finalPair = accepted || pair;

    // 6. Post introductory greeting in the newly opened chat channel
    await PairService.sendMessage({
      pairRequestId: pair.id,
      senderId: bestMatch.userId,
      senderName: bestMatch.userName,
      text: `Hey ${userName}! ⚡ We just auto-matched on ${bestMatch.platform.toUpperCase()}! What items would you like to add to reach the free delivery threshold? 🛒`,
    });

    const requesterResult: AutoMatchResult = {
      matched: true,
      pairRequest: finalPair,
      candidate: bestMatch,
      partnerName: bestMatch.userName,
      distanceMeters: distMeters,
      cartAmount: candidateCartAmount,
      platform: bestMatch.platform,
      message: `🎉 Auto-matched with ${bestMatch.userName} on ${bestMatch.platform.toUpperCase()}!`,
    };

    SocketService.emitAutoMatchFound(userId, requesterResult);

    if (!bestMatch.isDemo && bestMatch.userId !== userId) {
      SocketService.emitAutoMatchFound(bestMatch.userId, {
        matched: true,
        pairRequest: finalPair,
        partnerName: userName,
        distanceMeters: distMeters,
        cartAmount: requesterCartAmount || 0,
        platform: bestMatch.platform,
        message: `🎉 Auto-matched with ${userName} on ${bestMatch.platform.toUpperCase()}!`,
      });
    }

    return requesterResult;
  }

  /**
   * Keep the user's active ping matchMode in sync with Home Screen toggle
   */
  static async updateMatchMode(userId: string, matchMode: MatchMode): Promise<number> {
    let modified = 0;
    const now = new Date();

    if (isMongoConnected()) {
      try {
        const res = await PingModel.updateMany(
          { userId, status: 'active', expiresAt: { $gt: now } },
          { $set: { matchMode } }
        );
        modified = res.modifiedCount || 0;
      } catch (err) {
        console.error('[PingService] Error updating matchMode in mongo:', err);
      }
    }

    for (const p of inMemoryPings) {
      if (p.userId === userId && p.status === 'active' && new Date(p.expiresAt) > now) {
        if (p.matchMode !== matchMode) {
          p.matchMode = matchMode;
          modified += 1;
        }
      }
    }

    SocketService.emitPingsChanged({ action: 'match_mode_updated', userId });

    // If switched to 'auto' while the user already has an active ping, scan for eligible matches right away
    if (matchMode === 'auto') {
      const userPings = await PingService.getByUserId(userId);
      const activePing = userPings.find(
        (p) => p.status === 'active' && new Date(p.expiresAt) > now && p.location?.coordinates?.length === 2
      );
      if (activePing && activePing.userName?.trim().length >= 2) {
        setTimeout(async () => {
          try {
            await PingService.autoMatch({
              userId,
              userName: activePing.userName,
              userAvatar: activePing.userAvatar,
              latitude: activePing.location.coordinates[1],
              longitude: activePing.location.coordinates[0],
              radiusMeters: activePing.searchRadiusMeters,
              platform: activePing.platform,
              currentCartAmount: activePing.currentCartAmount,
            });
          } catch (err) {
            console.warn('[PingService] Auto-match on toggle error:', err);
          }
        }, 250);
      }
    }

    return modified;
  }

  /**
   * Cancel / Delete a ping
   */
  static async cancel(pingId: string, userId: string): Promise<boolean> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(pingId)) {
      try {
        const res = await PingModel.updateOne(
          { _id: pingId, userId },
          { $set: { status: 'cancelled' } }
        );
        if (res.modifiedCount > 0) {
          SocketService.emitPingsChanged({ action: 'cancelled', pingId, userId });
          return true;
        }
        return false;
      } catch (err) {
        console.error('[PingService] Error updating ping in mongo:', err);
      }
    }

    const ping = inMemoryPings.find((p) => p.id === pingId && p.userId === userId);
    if (ping) {
      ping.status = 'cancelled';
      SocketService.emitPingsChanged({ action: 'cancelled', pingId, userId });
      return true;
    }
    return false;
  }

  /**
   * Mark active pings whose search window ended as 'expired' and return them. Only status 'active' can expire, so a ping that
   * was paired (or cancelled) in the meantime is left alone: the Mongo update is conditional on status. `skip` lets the caller
   * keep pings that still have a request waiting for the owner's answer.
   */
  static async expireDueSearches(now: Date, skip: (pingId: string) => Promise<boolean>): Promise<Ping[]> {
    const out: Ping[] = [];
    if (isMongoConnected()) {
      const docs: any[] = await PingModel.find({ status: 'active', searchExpiresAt: { $lte: now } }).lean();
      for (const d of docs) {
        const id = d._id.toString();
        if (await skip(id)) continue;
        const res = await PingModel.updateOne({ _id: d._id, status: 'active' }, { $set: { status: 'expired' } });
        if (res.modifiedCount > 0) out.push({ ...d, id, status: 'expired' });
      }
      return out;
    }
    for (const p of inMemoryPings) {
      if (p.status !== 'active' || !p.searchExpiresAt || new Date(p.searchExpiresAt) > now) continue;
      if (await skip(p.id)) continue;
      p.status = 'expired';
      out.push({ ...p });
    }
    return out;
  }

  static async getActiveUserPlatforms(userId: string): Promise<Platform[]> {
    const nowMs = Date.now();
    const own = await PingService.getByUserId(userId);
    return Array.from(
      new Set(
        own
          .filter((p) => p.status === 'active' && new Date(p.expiresAt).getTime() > nowMs)
          .map((p) => p.platform)
      )
    );
  }

  /**
   * Get user's active pings
   */
  static async getByUserId(userId: string): Promise<Ping[]> {
    if (isMongoConnected()) {
      try {
        const docs = await PingModel.find({ userId }).sort({ createdAt: -1 }).lean();
        return docs.map((doc: any) => ({
          ...doc,
          id: doc._id.toString(),
        }));
      } catch (err) {
        console.error('[PingService] Error querying user pings in mongo:', err);
      }
    }

    return inMemoryPings.filter((p) => p.userId === userId);
  }

  /**
   * Seed realistic dummy pings around a given location for instant testing
   */
  static async seedNearby(lat: number, lng: number): Promise<Ping[]> {
    const seedData = [
      {
        userName: 'Aarav Sharma',
        platform: 'blinkit' as Platform,
        cartShortageAmount: 85,
        currentCartAmount: 114,
        note: 'Short of ₹85 for free delivery! Need milk & bread.',
        distMeters: 45,
        bearing: 30,
      },
      {
        userName: 'Priya Patel',
        platform: 'zepto' as Platform,
        cartShortageAmount: 120,
        currentCartAmount: 79,
        note: 'Ordering snacks for evening tea. In Tower C.',
        distMeters: 80,
        bearing: 110,
      },
      {
        userName: 'Rohan Verma',
        platform: 'zomato' as Platform,
        cartShortageAmount: 150,
        currentCartAmount: 199,
        note: 'Ordering Biryani from Behrouz, let us split packaging & delivery fee!',
        distMeters: 130,
        bearing: 210,
      },
      {
        userName: 'Sneha Kapoor',
        platform: 'blinkit' as Platform,
        cartShortageAmount: 60,
        currentCartAmount: 139,
        note: 'Ordering fresh veggies & fruits. Anyone else?',
        distMeters: 220,
        bearing: 340,
      },
      {
        userName: 'Vikram Joshi',
        platform: 'zepto' as Platform,
        cartShortageAmount: 95,
        currentCartAmount: 104,
        note: 'Zepto order ready. Need ₹95 more for waiver.',
        distMeters: 450,
        bearing: 75,
      },
      {
        userName: 'Ananya Roy',
        platform: 'zomato' as Platform,
        cartShortageAmount: 110,
        currentCartAmount: 240,
        note: 'Craving pizza from Dominoes. Pair up to split charges!',
        distMeters: 750,
        bearing: 170,
      },
    ];

    const created: Ping[] = [];
    for (const item of seedData) {
      const coord = generateOffsetCoord(lat, lng, item.distMeters, item.bearing);
      const ping = await this.create(
        `user_${item.userName.toLowerCase().replace(/\s+/g, '_')}`,
        item.userName,
        {
          platform: item.platform,
          cartShortageAmount: item.cartShortageAmount,
          currentCartAmount: item.currentCartAmount,
          note: item.note,
          latitude: coord.lat,
          longitude: coord.lng,
          addressName: `${item.distMeters}m away from you`,
          searchRadiusMeters: 500,
          matchMode: 'manual',
          durationMinutes: 60,
        },
        undefined,
        true,
        true
      );
      created.push(ping);
    }

    SocketService.emitPingsChanged({ action: 'seeded' });
    return created;
  }
}
