import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import {
  RequestOtpResponse,
  UpdateProfileDTO,
  UserProfile,
  VerifyOtpResponse,
} from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { OtpCodeModel } from '../models/OtpCode';
import { PingModel } from '../models/Ping';
import { UserModel } from '../models/User';
import { WhatsAppService } from './whatsappService';
import { SocketService } from './socketService';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const OTP_MAX_ATTEMPTS = 5;

let warnedMissingJwtSecret = false;
function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret) return envSecret;

  if (process.env.NODE_ENV === 'production' && !warnedMissingJwtSecret) {
    warnedMissingJwtSecret = true;
    console.warn('[Auth] JWT_SECRET is not set in production! Using fallback secret — set JWT_SECRET in Render Dashboard.');
  }
  return 'cartpool_dev_jwt_secret_change_in_prod';
}

interface MemoryOtpRecord {
  phone: string;
  codeHash: string;
  attempts: number;
  lastSentAt: Date;
  expiresAt: Date;
}

const inMemoryUsers = new Map<string, UserProfile>(); // keyed by userId
const inMemoryPushTokens = new Map<string, string[]>();
const inMemoryUsersByPhone = new Map<string, string>(); // phone -> userId
const inMemoryOtps = new Map<string, MemoryOtpRecord>();

export class AuthHttpError extends Error {
  statusCode: number;
  code?: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function hashOtp(phone: string, code: string): string {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${phone}:${code}`)
    .digest('hex');
}

function toUserProfile(doc: any): UserProfile {
  return {
    id: (doc._id || doc.id).toString(),
    phone: doc.phone,
    name: doc.name || '',
    avatar: doc.avatar || '',
    upiId: doc.upiId || '',
    building: doc.building || '',
    lastSeenAt: doc.lastSeenAt || null,
    blockedUserIds: Array.isArray(doc.blockedUserIds) ? doc.blockedUserIds.map(String) : [],
    readReceipts: doc.readReceipts !== false,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class AuthService {
  /**
   * Normalize a phone input into clean international digits (e.g. 9876543210 -> 919876543210).
   */
  static normalizePhone(rawPhone: string): string {
    const trimmed = (rawPhone || '').trim();
    let digits = trimmed.replace(/\D/g, '');

    if (digits.length === 11 && digits.startsWith('0')) {
      digits = `91${digits.slice(1)}`;
    } else if (digits.length === 10) {
      digits = `91${digits}`;
    }

    if (digits.length < 11 || digits.length > 15) {
      throw new AuthHttpError(
        400,
        'Enter a valid phone number with country code (or 10-digit Indian mobile number).'
      );
    }
    return digits;
  }

  static async requestOtp(rawPhone: string): Promise<RequestOtpResponse> {
    const phone = this.normalizePhone(rawPhone);
    const now = new Date();

    // Check resend cooldown
    if (isMongoConnected()) {
      const existing = await OtpCodeModel.findOne({ phone }).lean();
      if (existing && existing.expiresAt > now) {
        const elapsed = now.getTime() - new Date(existing.lastSentAt).getTime();
        if (elapsed < OTP_RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
          throw new AuthHttpError(429, `Please wait ${waitSec}s before requesting another OTP.`);
        }
      }
    } else {
      const existing = inMemoryOtps.get(phone);
      if (existing && existing.expiresAt > now) {
        const elapsed = now.getTime() - existing.lastSentAt.getTime();
        if (elapsed < OTP_RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
          throw new AuthHttpError(429, `Please wait ${waitSec}s before requesting another OTP.`);
        }
      }
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtp(phone, code);
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    const waResult = await WhatsAppService.sendOtp(phone, code);
    const allowDevFallback =
      process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEV_OTP_FALLBACK === 'true';

    if (!waResult.sent && !allowDevFallback) {
      throw new AuthHttpError(
        503,
        'WhatsApp OTP sender is not linked yet. Admin must scan the QR code at /api/whatsapp/qr.',
        'WHATSAPP_NOT_LINKED'
      );
    }

    if (isMongoConnected()) {
      await OtpCodeModel.findOneAndUpdate(
        { phone },
        {
          $set: {
            phone,
            codeHash,
            attempts: 0,
            lastSentAt: now,
            expiresAt,
          },
        },
        { upsert: true, new: true }
      );
    } else {
      inMemoryOtps.set(phone, {
        phone,
        codeHash,
        attempts: 0,
        lastSentAt: now,
        expiresAt,
      });
    }

    if (!waResult.sent) {
      console.log(`🔐 [Dev OTP Fallback] WhatsApp not connected (${waResult.reason}). OTP for +${phone}: ${code}`);
    }

    return {
      success: true,
      phone,
      via: waResult.sent ? 'whatsapp' : 'dev_fallback',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      ...(waResult.sent
        ? {}
        : {
            devOtp: code,
            notice: 'WhatsApp sender not linked yet — showing dev OTP so you can test locally.',
          }),
    };
  }

  static async verifyOtp(rawPhone: string, rawCode: string): Promise<VerifyOtpResponse> {
    const phone = this.normalizePhone(rawPhone);
    const code = (rawCode || '').trim().replace(/\D/g, '');
    if (code.length !== 6) {
      throw new AuthHttpError(400, 'Enter the 6-digit verification code.');
    }

    const now = new Date();
    const expectedHash = hashOtp(phone, code);

    if (isMongoConnected()) {
      const record = await OtpCodeModel.findOne({ phone });
      if (!record || record.expiresAt <= now) {
        if (record) await OtpCodeModel.deleteOne({ _id: record._id });
        throw new AuthHttpError(400, 'OTP expired or not found. Please request a new code.');
      }

      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        await OtpCodeModel.deleteOne({ _id: record._id });
        throw new AuthHttpError(429, 'Too many wrong attempts. Please request a new OTP.');
      }

      if (record.codeHash !== expectedHash) {
        record.attempts += 1;
        await record.save();
        throw new AuthHttpError(400, 'Incorrect OTP code. Please try again.');
      }

      await OtpCodeModel.deleteOne({ _id: record._id });
    } else {
      const record = inMemoryOtps.get(phone);
      if (!record || record.expiresAt <= now) {
        inMemoryOtps.delete(phone);
        throw new AuthHttpError(400, 'OTP expired or not found. Please request a new code.');
      }

      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        inMemoryOtps.delete(phone);
        throw new AuthHttpError(429, 'Too many wrong attempts. Please request a new OTP.');
      }

      if (record.codeHash !== expectedHash) {
        record.attempts += 1;
        throw new AuthHttpError(400, 'Incorrect OTP code. Please try again.');
      }

      inMemoryOtps.delete(phone);
    }

    const user = await this.findOrCreateUserByPhone(phone);
    const token = jwt.sign(
      { userId: user.id, phone: user.phone },
      getJwtSecret(),
      { expiresIn: '30d' }
    );

    return {
      success: true,
      token,
      user,
    };
  }

  static verifyToken(token: string): { userId: string; phone: string } {
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as any;
      if (!decoded?.userId) {
        throw new Error('Missing userId');
      }
      return { userId: decoded.userId, phone: decoded.phone };
    } catch {
      throw new AuthHttpError(401, 'Invalid or expired session. Please sign in again.');
    }
  }

  static async findOrCreateUserByPhone(phone: string): Promise<UserProfile> {
    if (isMongoConnected()) {
      let doc = await UserModel.findOne({ phone });
      if (!doc) {
        doc = await UserModel.create({ phone, name: '', avatar: '', upiId: '', building: '' });
      }
      return toUserProfile(doc);
    }

    const existingId = inMemoryUsersByPhone.get(phone);
    if (existingId && inMemoryUsers.has(existingId)) {
      return inMemoryUsers.get(existingId)!;
    }

    const user: UserProfile = {
      id: crypto.randomUUID(),
      phone,
      name: '',
      avatar: '',
      upiId: '',
      building: '',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    inMemoryUsers.set(user.id, user);
    inMemoryUsersByPhone.set(phone, user.id);
    return user;
  }

  // ---------- block list, read receipts, push tokens ----------

  static async getBlocked(userId: string): Promise<string[]> {
    return (await this.getUserById(userId))?.blockedUserIds || [];
  }

  /** True when `blockerId` has blocked `targetId`. */
  static async hasBlocked(blockerId: string, targetId: string): Promise<boolean> {
    return (await this.getBlocked(blockerId)).includes(targetId);
  }

  static async setBlocked(userId: string, targetId: string, blocked: boolean): Promise<void> {
    const mem = inMemoryUsers.get(userId);
    if (mem) {
      const set = new Set(mem.blockedUserIds || []);
      blocked ? set.add(targetId) : set.delete(targetId);
      mem.blockedUserIds = Array.from(set);
    }
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      await UserModel.updateOne(
        { _id: userId },
        blocked ? { $addToSet: { blockedUserIds: targetId } } : { $pull: { blockedUserIds: targetId } }
      );
    }
  }

  static async readReceiptsOn(userId: string): Promise<boolean> {
    return (await this.getUserById(userId))?.readReceipts !== false;
  }

  static async addPushToken(userId: string, token: string): Promise<void> {
    const list = new Set(inMemoryPushTokens.get(userId) || []);
    list.add(token);
    inMemoryPushTokens.set(userId, Array.from(list));
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      // a device token belongs to one account at a time
      await UserModel.updateMany({ pushTokens: token, _id: { $ne: userId } }, { $pull: { pushTokens: token } });
      await UserModel.updateOne({ _id: userId }, { $addToSet: { pushTokens: token } });
    }
  }

  static async removePushToken(userId: string, token: string): Promise<void> {
    inMemoryPushTokens.set(userId, (inMemoryPushTokens.get(userId) || []).filter((t) => t !== token));
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      await UserModel.updateOne({ _id: userId }, { $pull: { pushTokens: token } });
    }
  }

  static async getPushTokens(userId: string): Promise<string[]> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      const doc: any = await UserModel.findById(userId).select('pushTokens').lean();
      return Array.isArray(doc?.pushTokens) ? doc.pushTokens : [];
    }
    return inMemoryPushTokens.get(userId) || [];
  }

  static async setLastSeen(userId: string, at: Date): Promise<void> {
    const mem = inMemoryUsers.get(userId);
    if (mem) mem.lastSeenAt = at;
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      await UserModel.updateOne({ _id: userId }, { $set: { lastSeenAt: at } }).catch(() => {});
    }
  }

  /** Every user id (used by the one-off profile-stats backfill). */
  static async listUserIds(): Promise<string[]> {
    if (isMongoConnected()) return (await UserModel.find().select('_id').lean()).map((u: any) => String(u._id));
    return [...inMemoryUsers.keys()];
  }

  /** Raw profile counters of a user, or null when none were stored yet (see ProfileStatsService). */
  static async getStatsRaw(userId: string): Promise<Record<string, any> | null> {
    const pick = (u: any) =>
      u && u.ratingBreakdown && typeof u.completedOrders === 'number'
        ? {
            completedOrders: u.completedOrders,
            completedAsHost: u.completedAsHost || 0,
            completedAsGuest: u.completedAsGuest || 0,
            ratingAvg: u.ratingAvg || 0,
            ratingCount: u.ratingCount || 0,
            ratingBreakdown: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, ...(u.ratingBreakdown || {}) },
            ratingTags: { ...(u.ratingTags || {}) },
          }
        : null;
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) return pick(await UserModel.findById(userId).lean());
    return pick(inMemoryUsers.get(userId));
  }

  /** Atomic counter update: `inc` adds (paths like "ratingBreakdown.5"), `set` replaces. */
  static async applyStats(userId: string, change: { inc?: Record<string, number>; set?: Record<string, unknown> }): Promise<void> {
    const mem: any = inMemoryUsers.get(userId);
    if (mem) {
      for (const [path, by] of Object.entries(change.inc || {})) {
        const parts = path.split('.');
        let o = mem;
        for (const k of parts.slice(0, -1)) o = o[k] = o[k] || {};
        o[parts[parts.length - 1]] = (o[parts[parts.length - 1]] || 0) + by;
      }
      Object.assign(mem, change.set || {});
    }
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      const update: any = {};
      if (change.inc && Object.keys(change.inc).length) update.$inc = change.inc;
      if (change.set && Object.keys(change.set).length) update.$set = change.set;
      if (Object.keys(update).length) await UserModel.updateOne({ _id: userId }, update);
    }
  }

  static async getUserById(userId: string): Promise<UserProfile | null> {
    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      const doc = await UserModel.findById(userId).lean();
      return doc ? toUserProfile(doc) : null;
    }
    return inMemoryUsers.get(userId) || null;
  }

  static async updateProfile(userId: string, dto: UpdateProfileDTO): Promise<UserProfile> {
    const update: Record<string, any> = {};

    if (dto.name !== undefined) {
      const cleanName = dto.name.trim();
      if (cleanName.length < 2 || cleanName.length > 50) {
        throw new AuthHttpError(400, 'Name must be between 2 and 50 characters.');
      }
      update.name = cleanName;
    }

    if (dto.avatar !== undefined) {
      const cleanAvatar = dto.avatar.trim();
      if (cleanAvatar.length > 350_000) {
        throw new AuthHttpError(400, 'Profile picture is too large. Please choose a smaller photo.');
      }
      update.avatar = cleanAvatar;
    }

    if (dto.upiId !== undefined) {
      const cleanUpi = dto.upiId.trim();
      if (cleanUpi.length > 80) {
        throw new AuthHttpError(400, 'UPI ID / payment handle cannot exceed 80 characters.');
      }
      update.upiId = cleanUpi;
    }

    if (dto.readReceipts !== undefined) {
      update.readReceipts = Boolean(dto.readReceipts);
    }

    if (dto.building !== undefined) {
      const cleanBuilding = dto.building.trim();
      if (cleanBuilding.length > 80) {
        throw new AuthHttpError(400, 'Building / landmark cannot exceed 80 characters.');
      }
      update.building = cleanBuilding;
    }

    if (isMongoConnected() && mongoose.Types.ObjectId.isValid(userId)) {
      const updated = await UserModel.findByIdAndUpdate(
        userId,
        { $set: update },
        { new: true }
      ).lean();

      if (!updated) {
        throw new AuthHttpError(404, 'User not found.');
      }

      const profile = toUserProfile(updated);

      // Keep active pings in sync when display name or avatar changes
      if (update.name !== undefined || update.avatar !== undefined) {
        const pingUpdate: Record<string, any> = {};
        if (update.name !== undefined) pingUpdate.userName = profile.name;
        if (update.avatar !== undefined) pingUpdate.userAvatar = profile.avatar;
        await PingModel.updateMany({ userId, status: 'active' }, { $set: pingUpdate }).catch(() => {});
        SocketService.emitPingsChanged({ action: 'profile_updated', userId });
      }

      return profile;
    }

    const existing = inMemoryUsers.get(userId);
    if (!existing) {
      throw new AuthHttpError(404, 'User not found.');
    }

    const next: UserProfile = {
      ...existing,
      ...update,
      updatedAt: new Date(),
    };
    inMemoryUsers.set(userId, next);
    return next;
  }
}
