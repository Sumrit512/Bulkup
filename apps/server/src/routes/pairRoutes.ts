import { Router, Response } from 'express';
import {
  AuthenticatedRequest,
  requireAuth,
  requireProfileName,
} from '../middleware/auth';
import { PairPlatformMismatchError, PairService } from '../services/pairService';
import { CartService } from '../services/cartService';
import { RatingService } from '../services/ratingService';
import { AuthService } from '../services/authService';
import { ChatService } from '../services/chatService';
import { ModerationService } from '../services/moderationService';
import { PingService } from '../services/pingService';

const router = Router();

// POST /api/pairs/request — Requires verified account AND profile name before sending pair request
router.post(
  '/request',
  requireAuth,
  requireProfileName,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { pingId, message } = req.body;

      if (!pingId) {
        return res.status(400).json({
          error: 'pingId is required',
        });
      }

      const targetPing = await PingService.getById(String(pingId));
      if (!targetPing || targetPing.status !== 'active' || (targetPing.searchExpiresAt && new Date(targetPing.searchExpiresAt) <= new Date())) {
        return res.status(404).json({
          error: 'PING_UNAVAILABLE',
          message: 'This cart ping is no longer active.',
        });
      }

      if (targetPing.userId === user.id) {
        return res.status(400).json({
          error: 'SELF_PAIR_NOT_ALLOWED',
          message: 'You cannot send a pair request to your own ping.',
        });
      }

      const pairReq = await PairService.requestPair({
        pingId: targetPing.id,
        requesterId: user.id,
        requesterName: user.name,
        requesterAvatar: user.avatar,
        targetUserId: targetPing.userId,
        targetUserName: targetPing.userName,
        targetUserAvatar: targetPing.userAvatar,
        platform: targetPing.platform,
        isDemo: Boolean(targetPing.isDemo),
        message,
      });

      return res.status(201).json({ success: true, data: pairReq });
    } catch (err: any) {
      if (err instanceof PairPlatformMismatchError) {
        return res.status(err.statusCode).json({ error: err.code, message: err.message });
      }
      return res.status(500).json({ error: err.message });
    }
  }
);

// GET /api/pairs/my (plus legacy /user/:userId scoped cleanly to authenticated user)
router.get('/my', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requests = await PairService.getUserRequests(req.user!.id);
    return res.json({ success: true, data: requests });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/user/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requests = await PairService.getUserRequests(req.user!.id);
    return res.json({ success: true, data: requests });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/seen-requests — Mark pair request list as seen
router.post('/seen-requests', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await PairService.markAllRequestsSeen(req.user!.id);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/read — Mark all messages in a chat as read/seen
router.post('/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const ok = await PairService.markChatRead(id, req.user!.id);
    if (!ok) {
      return res.status(404).json({ error: 'Pair conversation not found or unauthorized' });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pairs/:id/respond (accept or decline)
router.patch('/:id/respond', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const { status } = req.body;

    if (!['accepted', 'declined', 'completed'].includes(status)) {
      return res.status(400).json({ error: 'Valid status (accepted/declined/completed) required' });
    }

    const updated = await PairService.updateStatus(id, req.user!.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Pair request not found or unauthorized' });
    }

    return res.json({ success: true, data: updated });
  } catch (err: any) {
    if (err instanceof PairPlatformMismatchError) {
      return res.status(err.statusCode).json({ error: err.code, message: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/messages  (same save + notify path as the socket handler)
router.post('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const result = await ChatService.send(
      req.params.id as string,
      { id: user.id, name: user.name || 'Neighbor' },
      req.body || {}
    );
    if (!result.ok) return res.status(result.code).json({ error: result.error });
    return res.status(result.created ? 201 : 200).json({ success: true, data: result.message });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/pairs/:id/messages?limit=30&before=<messageId>
// Without limit the full history is returned (legacy behaviour).
router.get('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const pair = await PairService.getById(id);
    if (!pair) {
      return res.status(404).json({ error: 'Pair conversation not found' });
    }
    const user = req.user!;
    if (pair.requesterId !== user.id && pair.targetUserId !== user.id) {
      return res.status(403).json({ error: 'Not authorized for this conversation' });
    }

    const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const before = typeof req.query.before === 'string' ? req.query.before : undefined;
    const { messages, hasMore } = await ChatService.list(id, {
      limit: limitRaw !== undefined && Number.isFinite(limitRaw) ? limitRaw : undefined,
      before,
      viewerId: user.id,
    });
    return res.json({ success: true, data: messages, hasMore });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// DELETE /api/pairs/:id/messages/:messageId (sender only)
router.delete('/:id/messages/:messageId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await ChatService.deleteMessage(
      req.params.id as string,
      req.user!.id,
      req.params.messageId as string
    );
    if (!result.ok) return res.status(403).json({ error: result.error });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pairs/:id/messages/:messageId {payload:{status}} — UPI payment status (REST fallback of message:update)
router.patch('/:id/messages/:messageId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ChatService.updateMessage(
      req.params.id as string,
      req.user!.id,
      req.params.messageId as string,
      req.body?.payload
    );
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.message });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/rating {stars, comment?} — rate the partner after delivery (one per person)
router.post('/:id/rating', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await RatingService.submit(req.params.id as string, req.user!.id, req.body?.stars, req.body?.comment);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// DELETE /api/pairs/:id/chat — remove a completed order chat from caller's chat list
router.delete('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await PairService.deleteChat(req.params.id as string, req.user!.id);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/leave — leave the pool (cancels it for both)
router.post('/:id/leave', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const me = await AuthService.getUserById(req.user!.id);
    const r = await ChatService.leavePool(req.params.id as string, { id: req.user!.id, name: me?.name || 'Neighbor' });
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/pairs/:id/summary — totals from the full history, plus this user's mute/block state
router.get('/:id/summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const summary = await ChatService.summary(req.params.id as string, req.user!.id);
    if (!summary) return res.status(403).json({ error: 'Not authorized for this conversation' });
    return res.json({ success: true, data: summary });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/pairs/:id/cart — the shared cart of this pair
router.get('/:id/cart', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await CartService.get(req.params.id as string, req.user!.id);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.cart });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PUT /api/pairs/:id/cart {items} — replace the caller's own items only
router.put('/:id/cart', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const me = await AuthService.getUserById(req.user!.id);
    const r = await CartService.put(req.params.id as string, { id: req.user!.id, name: me?.name || 'Neighbor' }, req.body?.items);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.cart });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/mute {muted}
router.post('/:id/mute', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (typeof req.body?.muted !== 'boolean') return res.status(400).json({ error: 'muted (boolean) is required' });
    const ok = await PairService.setMuted(req.params.id as string, req.user!.id, req.body.muted);
    if (!ok) return res.status(403).json({ error: 'Not authorized for this conversation' });
    return res.json({ success: true, muted: req.body.muted });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/report {reason, note?}
router.post('/:id/report', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await ModerationService.reportPair(
      req.user!.id,
      req.params.id as string,
      req.body?.reason,
      req.body?.note
    );
    if (!result.ok) return res.status(result.code).json({ error: result.error });
    return res.status(201).json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
