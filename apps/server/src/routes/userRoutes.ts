import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { AuthHttpError, AuthService } from '../services/authService';

const router = Router();

// GET /api/users/me
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    user: req.user,
  });
});

// PATCH /api/users/me
router.patch('/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, avatar, upiId, building } = req.body || {};
    const updated = await AuthService.updateProfile(req.user!.id, {
      name,
      avatar,
      upiId,
      building,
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

export default router;
