import { Router, Request, Response } from 'express';
import { PairService } from '../services/pairService';

const router = Router();

// POST /api/pairs/request (send manual pair request)
router.post('/request', async (req: Request, res: Response) => {
  try {
    const { pingId, requesterId, requesterName, targetUserId, targetUserName, platform, message } = req.body;

    if (!pingId || !requesterId || !targetUserId || !platform) {
      return res.status(400).json({
        error: 'pingId, requesterId, targetUserId, and platform are required',
      });
    }

    const pairReq = await PairService.requestPair({
      pingId,
      requesterId,
      requesterName: requesterName || 'Anonymous',
      targetUserId,
      targetUserName,
      platform,
      message,
    });

    return res.status(201).json({ success: true, data: pairReq });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/pairs/user/:userId
router.get('/user/:userId', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string;
    const requests = await PairService.getUserRequests(userId);
    return res.json({ success: true, data: requests });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pairs/:id/respond (accept or decline)
router.patch('/:id/respond', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { targetUserId, status } = req.body;

    if (!targetUserId || !['accepted', 'declined'].includes(status)) {
      return res.status(400).json({ error: 'targetUserId and valid status (accepted/declined) required' });
    }

    const updated = await PairService.updateStatus(id, targetUserId, status);
    if (!updated) {
      return res.status(404).json({ error: 'Pair request not found or unauthorized' });
    }

    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/pairs/:id/messages (future chat integration ready)
router.post('/:id/messages', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { senderId, senderName, text } = req.body;

    if (!senderId || !text) {
      return res.status(400).json({ error: 'senderId and text required' });
    }

    const msg = await PairService.sendMessage({
      pairRequestId: id,
      senderId,
      senderName: senderName || 'User',
      text,
    });

    return res.status(201).json({ success: true, data: msg });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/pairs/:id/messages
router.get('/:id/messages', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const messages = await PairService.getMessages(id);
    return res.json({ success: true, data: messages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
