import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AuthHttpError, AuthService } from '../services/authService';
import { ModerationService } from '../services/moderationService';
import { isExpoPushToken } from '../services/pushService';
import { ProfileService } from '../services/profileService';

const router = Router();

// GET /api/users/me
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    user: req.user,
  });
});

// GET /api/users/me/stats — savings and rating from delivered pools
router.get('/me/stats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, data: await ProfileService.myStats(req.user!.id) });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/users/me/reviews?cursor=&limit= — my own reviews, newest first (before /:id so "me" is not an id)
router.get('/me/reviews', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ProfileService.reviews(req.user!.id, req.user!.id, { cursor: req.query.cursor, limit: req.query.limit });
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.page });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/users/:id/reviews?cursor=&limit= — a neighbour's reviews (only people who share a chat)
router.get('/:id/reviews', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ProfileService.reviews(req.user!.id, req.params.id as string, { cursor: req.query.cursor, limit: req.query.limit });
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.page });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/users/:id/profile — only for people who share a chat with the caller
router.get('/:id/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ProfileService.neighbour(req.user!.id, req.params.id as string);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ success: true, data: r.profile });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/me
router.patch('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, avatar, upiId, building, readReceipts } = req.body || {};
    const updated = await AuthService.updateProfile(req.user!.id, {
      name,
      avatar,
      upiId,
      building,
      readReceipts: typeof readReceipts === 'boolean' ? readReceipts : undefined,
    });

    return res.json({
      success: true,
      user: updated,
    });
  } catch (err: any) {
    if (err instanceof AuthHttpError) {
      return res.status(err.statusCode).json({ error: err.code || 'PROFILE_ERROR', message: err.message });
    }
    console.error('[UserRoutes] PATCH /me error:', err);
    return res.status(500).json({ error: 'SERVER_ERROR', message: err.message || 'Could not update profile.' });
  }
});

// POST /api/users/block {userId}
router.post('/block', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ModerationService.block(req.user!.id, String(req.body?.userId || ''), true);
    return r.ok ? res.json({ success: true }) : res.status(400).json({ error: r.error });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// DELETE /api/users/block/:userId
router.delete('/block/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await ModerationService.block(req.user!.id, String(req.params.userId || ''), false);
    return r.ok ? res.json({ success: true }) : res.status(400).json({ error: r.error });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/users/push-token {token}   DELETE /api/users/push-token {token}
router.post('/push-token', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const token = req.body?.token;
  if (!isExpoPushToken(token)) return res.status(400).json({ error: 'Invalid push token' });
  await AuthService.addPushToken(req.user!.id, token);
  return res.json({ success: true });
});
router.delete('/push-token', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const token = req.body?.token;
  if (typeof token !== 'string') return res.status(400).json({ error: 'token is required' });
  await AuthService.removePushToken(req.user!.id, token);
  return res.json({ success: true });
});

export default router;
