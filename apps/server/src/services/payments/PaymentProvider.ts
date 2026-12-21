import { Order } from '@bulkup/shared';

export interface CollectResult {
  reference: string;
  /** upi:// payload the app renders as a QR code. */
  upiUri: string;
  payeeVpa: string;
  amount: number;
}

export interface VerifyResult {
  status: 'PENDING' | 'PAID' | 'FAILED';
  paidAt?: Date;
  amount?: number;
}

export interface MoneyMoveResult {
  status: 'OK' | 'FAILED';
  reference: string | null;
  error?: string;
}

/**
 * Everything the order flow needs from a payment partner. The order service only talks to this interface,
 * so swapping the mock for Razorpay Route or Cashfree means writing one class (see docs/ORDER_PAYMENTS.md).
 */
export interface PaymentProvider {
  readonly name: string;
  /** Start collecting the guest's share into the company wallet. Must be idempotent per order. */
  createCollect(order: Order): Promise<CollectResult>;
  /** Has the money for this reference arrived? */
  verify(reference: string): Promise<VerifyResult>;
  /** Pay the host the guest's share. Must be idempotent per order. */
  payout(order: Order): Promise<MoneyMoveResult>;
  /** Give the guest's money back. Must be idempotent per order. */
  refund(order: Order): Promise<MoneyMoveResult>;
}
