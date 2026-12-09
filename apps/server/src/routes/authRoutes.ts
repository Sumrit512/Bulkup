import { Router, Request, Response } from 'express';
import { AuthHttpError, AuthService } from '../services/authService';

const router = Router();

// POST /api/auth/request-otp
router.post('/request-otp', async (req: Request, res: Response) => {
  try {
    const { phone } = req.body || {};
    if (!phone || typeof phone !== 'string') {
      return res.status(400).json({ error: 'INVALID_PHONE', message: 'Phone number is required.' });
    }

    const result = await AuthService.requestOtp(phone);
    return res.json(result);
  } catch (err: any) {
    if (err instanceof AuthHttpError) {
      return res.status(err.statusCode).json({ error: err.code || 'AUTH_ERROR', message: err.message });
    }
    console.error('[AuthRoutes] /request-otp error:', err);
    return res.status(500).json({ error: 'SERVER_ERROR', message: err.message || 'Failed to send OTP.' });
  }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', async (req: Request, res: Response) => {
  try {
    const { phone, code } = req.body || {};
    if (!phone || !code) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'Phone number and 6-digit code are required.' });
    }

    const result = await AuthService.verifyOtp(String(phone), String(code));
    return res.json(result);
  } catch (err: any) {
    if (err instanceof AuthHttpError) {
      return res.status(err.statusCode).json({ error: err.code || 'AUTH_ERROR', message: err.message });
    }
    console.error('[AuthRoutes] /verify-otp error:', err);
    return res.status(500).json({ error: 'SERVER_ERROR', message: err.message || 'Verification failed.' });
  }
});

export default router;
