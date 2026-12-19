# Order payments: how a real provider plugs in

The guaranteed order flow never talks to a payment company directly. It only uses the
`PaymentProvider` interface in `src/services/payments/PaymentProvider.ts`. Today the only
implementation is `MockPaymentProvider`, which moves no money: it builds a `upi://` link to a dummy
company VPA (`COMPANY_UPI_ID`) and keeps an in-memory ledger. The dev-only endpoint
`POST /api/orders/:pairId/dev/simulate-payment` (not mounted when `NODE_ENV=production`) flips a
reference to "received".

## What each method must do

| Method | Called when | Must |
| --- | --- | --- |
| `createCollect(order)` | guest taps Pay (status `ACCEPTED`) | create a collect request for `order.quote.guestShare`; return `{ reference, upiUri, payeeVpa, amount }`. Same order, same reference (idempotent). |
| `verify(reference)` | guest taps "I've paid" (and any webhook handler) | return `PAID`, `PENDING` or `FAILED` from the provider, never from the app. |
| `payout(order)` | both confirmed, or auto release | pay `order.payment.amount` to the host. Idempotent per order. A failure leaves the order unchanged and the sweeper retries. |
| `refund(order)` | auto refund, or cancel after payment | return the guest's money. Idempotent per order. |

## Razorpay Route (marketplace split)

1. `createCollect`: create a Razorpay **Order** (`amount` in paise, `receipt = order.id`) or a
   **UPI QR** (`/payments/qr_codes`, `fixed_amount`, `payment_amount`). Return the QR's `image_url`/UPI
   payload as `upiUri` and the Razorpay order/qr id as `reference`.
2. `verify`: fetch the order/QR payments and return `PAID` when a captured payment equals the amount.
   Also add a webhook route (`payment.captured`) that calls `OrderService.verifyPayment`-style logic;
   always verify the webhook signature.
3. `payout`: create a **Transfer** (`/payments/:id/transfers`) to the host's linked account with
   `on_hold: 1` while funds are held and release by patching `on_hold: 0` (or create the transfer at
   release time). Each host must be onboarded as a Linked Account (KYC) first.
4. `refund`: `POST /payments/:id/refund` (use `reverse_all` if a transfer already exists).

## Cashfree (Easy Split / Payouts)

1. `createCollect`: create an order (`/pg/orders`) with an order tag/`order_id = order.id`; for QR use the
   UPI QR / `payment_session_id` flow. Reference = Cashfree `order_id`.
2. `verify`: `GET /pg/orders/:id/payments` and check `payment_status == SUCCESS`; handle the
   `PAYMENT_SUCCESS_WEBHOOK` with signature verification.
3. `payout`: Easy Split vendor settlement (`/pg/easy-split/orders/:id/split`) or a Payouts v2 transfer to the
   host's beneficiary (VPA or bank) created at release time.
4. `refund`: `POST /pg/orders/:id/refunds` with a unique `refund_id` (idempotent).

## Going live checklist

- Add `RazorpayPaymentProvider` / `CashfreePaymentProvider` next to the mock and pick it in
  `getPaymentProvider()` from an env var such as `PAYMENT_PROVIDER`.
- Keep secrets in env only. Never log payloads, VPAs or tokens.
- Hosts need KYC / beneficiary onboarding before they can be paid. Add that before enabling real payouts.
- Replace the in-process timer with a durable job if you run more than one server (the sweep itself is
  safe to run on several instances: every decision is re-checked inside a per-order lock).
- Disputes (`DISPUTED`) freeze the payout; add an admin action to resolve them (release or refund).
- Legal: holding customer funds usually needs a licensed payment aggregator. Use the provider's
  escrow/split product rather than holding money in your own account.
