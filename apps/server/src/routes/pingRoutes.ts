import { Router, Request, Response } from 'express';
import { Platform } from '@bulkup/shared';
import {
  AuthenticatedRequest,
  optionalAuth,
  requireAuth,
  requireProfileName,
} from '../middleware/auth';
import { PingService } from '../services/pingService';

const router = Router();

// GET /api/pings/nearby
router.get('/nearby', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const lat = parseFloat(req.query.lat as string);
    const lng = parseFloat(req.query.lng as string);
    const radiusMeters = req.query.radius ? parseInt(req.query.radius as string, 10) : 100;
    const platform = req.query.platform as Platform | undefined;

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng query params are required' });
    }

    const pings = await PingService.findNearby({
      latitude: lat,
      longitude: lng,
      radiusMeters,
      platform,
      excludeUserId: req.user?.id,
    });

    return res.json({
      success: true,
      count: pings.length,
      radiusMeters,
      data: pings,
    });
  } catch (err: any) {
    console.error('Error in /api/pings/nearby:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  }
});

// POST /api/pings — Requires verified account AND profile name before creating a ping
router.post(
  '/',
  requireAuth,
  requireProfileName,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const {
        platform,
        cartShortageAmount,
        currentCartAmount,
        note,
        latitude,
        longitude,
        addressName,
        searchRadiusMeters = 100,
        matchMode = 'manual',
        durationMinutes = 45,
      } = req.body;

      if (!platform || latitude === undefined || longitude === undefined) {
        return res.status(400).json({
          error: 'platform, latitude, and longitude are required',
        });
      }

      const ping = await PingService.create(
        user.id,
        user.name,
        {
          platform,
          cartShortageAmount,
          currentCartAmount,
          note,
          latitude,
          longitude,
          addressName,
          searchRadiusMeters,
          matchMode,
          durationMinutes,
        },
        user.avatar
      );

      return res.status(201).json({ success: true, data: ping });
    } catch (err: any) {
      console.error('Error creating ping:', err);
      return res.status(500).json({ error: err.message || 'Server error' });
    }
  }
);

// GET /api/pings/my
router.get('/my', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pings = await PingService.getByUserId(req.user!.id);
    return res.json({ success: true, data: pings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pings/my/match-mode — Sync user's active ping matchMode with Home Screen toggle
router.patch('/my/match-mode', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { matchMode } = req.body || {};
    if (matchMode !== 'manual' && matchMode !== 'auto') {
      return res.status(400).json({ error: 'matchMode must be "manual" or "auto"' });
    }
    const updatedCount = await PingService.updateMatchMode(req.user!.id, matchMode);
    return res.json({ success: true, matchMode, updatedCount });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pings/:id/cancel
router.patch('/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = req.params.id as string;
    const cancelled = await PingService.cancel(id, req.user!.id);
    return res.json({ success: cancelled });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pings/auto-match — Requires verified account AND profile name
router.post(
  '/auto-match',
  requireAuth,
  requireProfileName,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { latitude, longitude, radiusMeters = 500, platform } = req.body;

      if (latitude === undefined || longitude === undefined) {
        return res.status(400).json({ error: 'latitude and longitude are required' });
      }

      const result = await PingService.autoMatch({
        userId: user.id,
        userName: user.name,
        userAvatar: user.avatar,
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        radiusMeters: parseInt(radiusMeters, 10),
        platform: platform as Platform | undefined,
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('Error in /api/pings/auto-match:', err);
      return res.status(500).json({ error: err.message || 'Server error' });
    }
  }
);

// POST /api/pings/seed (Test helper to seed realistic demo pings around user's coordinates)
router.post('/seed', optionalAuth, async (req: Request, res: Response) => {
  try {
    const lat = parseFloat(req.body.lat);
    const lng = parseFloat(req.body.lng);
    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng required' });
    }
    const seeded = await PingService.seedNearby(lat, lng);
    return res.json({ success: true, message: `Seeded ${seeded.length} test pings nearby!`, data: seeded });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
