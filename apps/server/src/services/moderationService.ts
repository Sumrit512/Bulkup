import { ReportReason } from '@bulkup/shared';
import { isMongoConnected } from '../config/db';
import { ReportModel } from '../models/Report';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { SocketService } from './socketService';

export const REPORT_LIMIT_PER_HOUR = 5;
const memoryReports: Array<{ reporterId: string; reportedUserId: string; pairRequestId: string; reason: ReportReason; note: string; createdAt: Date }> = [];

export class ModerationService {
  /** Screens a short user text (see screenUserText below). */
  static screenText: typeof screenUserText;

  /** Block `targetId` for `userId`. Requires the two to share a pair. Silent for the blocked user. */
  static async block(userId: string, targetId: string, blocked: boolean): Promise<{ ok: boolean; error?: string }> {
    if (!targetId || typeof targetId !== 'string' || targetId === userId) return { ok: false, error: 'Invalid user' };
    const { PairService } = await import('./pairService');
    const pairs = await PairService.listPairsLite(userId);
    const shared = pairs.some((p) => p.requesterId === targetId || p.targetUserId === targetId);
    if (!shared) return { ok: false, error: 'You can only block someone you share a chat with' };
    await AuthService.setBlocked(userId, targetId, blocked);
    await SocketService.refreshPresencePair(userId, targetId);
    return { ok: true };
  }

  /** Stores a report. Returns false when the per-hour limit is hit. */
  static async report(params: {
    reporterId: string;
    reportedUserId: string;
    pairRequestId: string;
    reason: ReportReason;
    note?: string;
  }): Promise<{ ok: true } | { ok: false; code: number; error: string }> {
    const since = new Date(Date.now() - 3600_000);
    const recent = isMongoConnected()
      ? await ReportModel.countDocuments({ reporterId: params.reporterId, createdAt: { $gte: since } })
      : memoryReports.filter((r) => r.reporterId === params.reporterId && r.createdAt >= since).length;
    if (recent >= REPORT_LIMIT_PER_HOUR) return { ok: false, code: 429, error: 'Too many reports. Try again later.' };

    const doc = { ...params, note: (params.note || '').slice(0, 500), createdAt: new Date() };
    if (isMongoConnected()) await ReportModel.create(doc);
    else memoryReports.push({ ...doc });
    return { ok: true };
  }

  static async reportPair(userId: string, pairId: string, reason: unknown, note: unknown) {
    const pair = await ChatService.assertMember(pairId, userId);
    if (!pair) return { ok: false as const, code: 403, error: 'Not authorized for this conversation' };
    if (!['spam', 'abusive', 'scam', 'other'].includes(String(reason))) {
      return { ok: false as const, code: 400, error: 'Invalid reason' };
    }
    return this.report({
      reporterId: userId,
      reportedUserId: ChatService.partnerOf(pair, userId),
      pairRequestId: pairId,
      reason: reason as ReportReason,
      note: typeof note === 'string' ? note : '',
    });
  }
}

// ---------- free text (review comments) ----------

const BAD_WORDS = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'slut', 'whore', 'madarchod', 'bhenchod', 'behenchod', 'chutiya', 'gandu', 'randi', 'harami', 'kamina'];
const BAD_RE = new RegExp(`(^|[^a-z])(${BAD_WORDS.join('|')})`, 'i');
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', '$': 's' };

/**
 * Screens a short user text (a review comment) before it is stored or shown to somebody else.
 * Rejects abuse, links, e-mail addresses and phone numbers (a review must not become a way to share contact details).
 */
export function screenUserText(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!text) return { ok: true, text: '' };
  const folded = text.toLowerCase().replace(/[01345@$]/g, (c) => LEET[c]).replace(/[^a-z\s]/g, '');
  if (BAD_RE.test(folded) || BAD_RE.test(text)) return { ok: false, error: 'Please keep the comment polite' };
  if (/https?:\/\/|www\.|\.(com|in|net|org)\b/i.test(text)) return { ok: false, error: 'Links are not allowed in a comment' };
  if (/\S+@\S+\.\S+/.test(text)) return { ok: false, error: 'Please do not share e-mail addresses' };
  if (/(\+?\d[\s-]?){10,}/.test(text)) return { ok: false, error: 'Please do not share phone numbers' };
  return { ok: true, text };
}

ModerationService.screenText = screenUserText;
