import { Router, Request, Response } from 'express';
import { PingService } from '../services/pingService';
import { Platform } from '@bulkup/shared';

const router = Router();

// GET /api/pings/nearby
router.get('/nearby', async (req: Request, res: Response) => {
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

// POST /api/pings
router.post('/', async (req: Request, res: Response) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || req.body.userId || 'guest_user';
    const userName = (req.headers['x-user-name'] as string) || req.body.userName || 'Anonymous User';
    const userAvatar = req.body.userAvatar;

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
      userId,
      userName,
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
      userAvatar
    );

    return res.status(201).json({ success: true, data: ping });
  } catch (err: any) {
    console.error('Error creating ping:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  }
});

// GET /api/pings/my
router.get('/my', async (req: Request, res: Response) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || (req.query.userId as string);
    if (!userId) {
      return res.status(400).json({ error: 'x-user-id header or userId query is required' });
    }
    const pings = await PingService.getByUserId(userId);
    return res.json({ success: true, data: pings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pings/:id/cancel
router.patch('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || req.body.userId;
    const id = req.params.id as string;
    const cancelled = await PingService.cancel(id, userId);
    return res.json({ success: cancelled });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pings/auto-match (Trigger automated pairing with nearest active neighbor)
router.post('/auto-match', async (req: Request, res: Response) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || req.body.userId || 'guest_user';
    const userName = (req.headers['x-user-name'] as string) || req.body.userName || 'Anonymous User';
    const { latitude, longitude, radiusMeters = 500, platform } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'latitude and longitude are required' });
    }

    const result = await PingService.autoMatch({
      userId,
      userName,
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
});

// POST /api/pings/seed (Test helper to seed realistic pings around user's coordinates)
router.post('/seed', async (req: Request, res: Response) => {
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
