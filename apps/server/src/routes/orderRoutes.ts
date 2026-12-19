import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { ActResult, OrderService, devSimulateEnabled } from '../services/orderService';

const router = Router();

/** Turns a service result into the JSON the app expects: the order as the caller may see it, plus flags. */
async function reply(res: Response, userId: string, r: ActResult) {
  if (!r.ok) return res.status(r.code).json({ error: r.error });
  const view = await OrderService.toView(r.order, userId);
  return res.json({ success: true, changed: r.changed, data: view, ...(r.extra || {}) });
}

const user = (req: AuthenticatedRequest) => ({ id: req.user!.id, name: req.user!.name || 'Neighbor' });

// GET /api/orders/:pairId — the order for a chat, or { order: null } when none has been started
router.get('/:pairId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const r = await OrderService.getView(req.params.pairId as string, req.user!.id);
    if (!r.ok) return res.status(r.code).json({ error: r.error });
    return res.json({ data: r.view });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

type Handler = (pairId: string, u: { id: string; name: string }, body: any) => Promise<ActResult>;
const action = (path: string, handler: Handler) =>
  router.post(`/:pairId/${path}`, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const r = await handler(req.params.pairId as string, user(req), req.body || {});
      return await reply(res, req.user!.id, r);
    } catch (err: any) {
      console.error(`[Order] ${path} failed:`, err);
      return res.status(500).json({ error: 'Something went wrong' });
    }
  });

action('start', (id, u) => OrderService.start(id, u));
action('host/propose', (id, u, b) => OrderService.proposeHost(id, u, b.hostUserId));
action('host/accept', (id, u) => OrderService.acceptHost(id, u));
action('mode', (id, u, b) => OrderService.chooseMode(id, u, b.mode));
action('items', (id, u, b) => OrderService.sendItems(id, u, b.items));
action('quote', (id, u, b) => OrderService.sendQuote(id, u, b));
action('quote/accept', (id, u) => OrderService.acceptQuote(id, u));
action('quote/reject', (id, u, b) => OrderService.rejectQuote(id, u, b.reason));
action('pay', (id, u) => OrderService.pay(id, u));
action('pay/verify', (id, u) => OrderService.verifyPayment(id, u));
action('placed', (id, u) => OrderService.markPlaced(id, u));
action('received', (id, u) => OrderService.markReceived(id, u));
action('report', (id, u, b) => OrderService.report(id, u, b.reason));
action('cancel', (id, u, b) => OrderService.cancel(id, u, b.reason));

// POST /api/orders/:pairId/dev/simulate-payment — development only, never mounted in production
if (devSimulateEnabled()) {
  action('dev/simulate-payment', (id, u) => OrderService.simulatePayment(id, u));
}

export default router;
