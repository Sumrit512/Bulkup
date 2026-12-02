import mongoose from 'mongoose';
import { Ping, Platform, CreatePingDTO, QueryNearbyPingsDTO, PairRequest } from '@bulkup/shared';
import { PingModel } from '../models/Ping';
import { isMongoConnected } from '../config/db';
import { calculateDistanceMeters, generateOffsetCoord } from '../utils/geo';
import { PairService } from './pairService';
import crypto from 'crypto';

// In-memory store fallback for zero-configuration instant development
let inMemoryPings: Ping[] = [];

export class PingService {
  /**
   * Find pings within radius (10m - 1000m)
   */
  static async findNearby(query: QueryNearbyPingsDTO): Promise<Ping[]> {
    const { latitude, longitude, radiusMeters = 100, platform } = query;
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
        };

        if (platform) {
          filter.platform = platform;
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
        if (platform && p.platform !== platform) return false;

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
   * Create a new ping
   */
  static async create(
    userId: string,
    userName: string,
    dto: CreatePingDTO,
    userAvatar?: string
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
      expiresAt,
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
            latitude: dto.latitude,
            longitude: dto.longitude,
            radiusMeters: clampedRadius,
            platform: dto.platform,
            cartShortageAmount: dto.cartShortageAmount,
          });
        } catch (err) {
          console.warn('[PingService] Auto-match error on create:', err);
        }
      }, 600);
    }

    return createdPing;
  }

  /**
   * Automatically find and pair with the nearest compatible active cart on the platform
   */
  static async autoMatch(params: {
    userId: string;
    userName: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    platform?: Platform;
    cartShortageAmount?: number;
  }): Promise<{ matched: boolean; pairRequest?: PairRequest; candidate?: Ping; message: string }> {
    const { userId, userName, latitude, longitude, radiusMeters = 500, platform } = params;

    // 1. Find nearby active pings
    const nearby = await PingService.findNearby({
      latitude,
      longitude,
      radiusMeters,
      platform,
    });

    // 2. Exclude user's own pings and inactive carts
    const candidates = nearby.filter((p) => p.userId !== userId && p.status === 'active');

    if (candidates.length === 0) {
      return {
        matched: false,
        message: `No active carts found within ${radiusMeters}m to auto-match. Try increasing your radius or seeding demo pings!`,
      };
    }

    // 3. Select best candidate (closest neighbor within range)
    const bestMatch = candidates[0];

    // 4. Automatically create pair request
    const pair = await PairService.requestPair({
      pingId: bestMatch.id,
      requesterId: userId,
      requesterName: userName,
      targetUserId: bestMatch.userId,
      targetUserName: bestMatch.userName,
      platform: bestMatch.platform,
      message: `⚡ Auto-Matched on ${bestMatch.platform.toUpperCase()}! Combining our carts to get free delivery.`,
    });

    // 5. Instantly mark as accepted
    const accepted = await PairService.updateStatus(pair.id, bestMatch.userId, 'accepted');

    // 6. Post introductory greeting in the newly opened chat channel
    await PairService.sendMessage({
      pairRequestId: pair.id,
      senderId: bestMatch.userId,
      senderName: bestMatch.userName,
      text: `Hey ${userName}! ⚡ We just auto-matched on ${bestMatch.platform.toUpperCase()}! What items would you like to add to reach the free delivery threshold? 🛒`,
    });

    return {
      matched: true,
      pairRequest: accepted || pair,
      candidate: bestMatch,
      message: `🎉 Auto-matched with ${bestMatch.userName} on ${bestMatch.platform.toUpperCase()}!`,
    };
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
        return res.modifiedCount > 0;
      } catch (err) {
        console.error('[PingService] Error updating ping in mongo:', err);
      }
    }

    const ping = inMemoryPings.find((p) => p.id === pingId && p.userId === userId);
    if (ping) {
      ping.status = 'cancelled';
      return true;
    }
    return false;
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
        }
      );
      created.push(ping);
    }

    return created;
  }
}
