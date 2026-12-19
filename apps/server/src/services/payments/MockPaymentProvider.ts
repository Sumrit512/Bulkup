import crypto from 'crypto';
import { Order, buildUpiUri } from '@bulkup/shared';
import { CollectResult, MoneyMoveResult, PaymentProvider, VerifyResult } from './PaymentProvider';

interface LedgerEntry {
  amount: number;
  received: boolean;
  receivedAt?: Date;
}

/**
 * Development provider. It never moves real money: it only builds a upi:// payload for a dummy company VPA
 * and keeps an in-memory ledger that the dev-only "simulate payment" endpoint can flip to received.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  private ledger = new Map<string, LedgerEntry>();
  /** Pluggable for tests: make the next payout / refund fail once. */
  failNextPayout = false;
  failNextRefund = false;
  readonly payouts: string[] = [];
  readonly refunds: string[] = [];

  static companyVpa(): string {
    return process.env.COMPANY_UPI_ID?.trim() || 'bulkup.company@mockbank';
  }

  async createCollect(order: Order): Promise<CollectResult> {
    const amount = order.quote?.guestShare ?? 0;
    // Reuse the reference if a collect already exists for this order (idempotent).
    const existing = order.payment?.reference;
    const reference = existing || `MOCK-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    if (!this.ledger.has(reference)) this.ledger.set(reference, { amount, received: false });
    const payeeVpa = MockPaymentProvider.companyVpa();
    return {
      reference,
      payeeVpa,
      amount,
      upiUri: buildUpiUri({ vpa: payeeVpa, name: 'BulkUp Escrow', amount, note: `BulkUp order ${reference}`, reference }),
    };
  }

  async verify(reference: string): Promise<VerifyResult> {
    const e = this.ledger.get(reference);
    if (!e || !e.received) return { status: 'PENDING' };
    return { status: 'PAID', paidAt: e.receivedAt, amount: e.amount };
  }

  /** Dev only: pretend the bank told us the money arrived. */
  simulateReceived(reference: string, amount: number): void {
    const e = this.ledger.get(reference) || { amount, received: false };
    e.received = true;
    e.receivedAt = new Date();
    this.ledger.set(reference, e);
  }

  async payout(order: Order): Promise<MoneyMoveResult> {
    if (this.failNextPayout) {
      this.failNextPayout = false;
      return { status: 'FAILED', reference: null, error: 'mock payout failure' };
    }
    const reference = `MOCK-PAYOUT-${order.id}`;
    if (!this.payouts.includes(reference)) this.payouts.push(reference);
    return { status: 'OK', reference };
  }

  async refund(order: Order): Promise<MoneyMoveResult> {
    if (this.failNextRefund) {
      this.failNextRefund = false;
      return { status: 'FAILED', reference: null, error: 'mock refund failure' };
    }
    const reference = `MOCK-REFUND-${order.id}`;
    if (!this.refunds.includes(reference)) this.refunds.push(reference);
    return { status: 'OK', reference };
  }
}

let provider: MockPaymentProvider | null = null;
export function getPaymentProvider(): MockPaymentProvider {
  if (!provider) provider = new MockPaymentProvider();
  return provider;
}
