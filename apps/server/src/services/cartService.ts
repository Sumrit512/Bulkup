import crypto from 'crypto';
import {
  CART_LIMITS,
  CartItem,
  PLATFORMS,
  PairCartState,
  PairRequest,
  calculateCart,
} from '@bulkup/shared';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { PairService } from './pairService';
import { SocketService } from './socketService';

export type CartResult =
  | { ok: true; cart: PairCartState }
  | { ok: false; error: string; code: number };

const fail = (error: string, code = 400): CartResult => ({ ok: false, error, code });
const round2 = (n: number) => Math.round(n * 100) / 100;

function sanitize(raw: unknown): { ok: true; items: CartItem[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'items must be a list' };
  if (raw.length > CART_LIMITS.maxItems) return { ok: false, error: `At most ${CART_LIMITS.maxItems} items` };
  const seen = new Set<string>();
  const items: CartItem[] = [];
  for (const it of raw as any[]) {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    const qty = it?.qty;
    const price = it?.price;
    if (!name || name.length > CART_LIMITS.maxNameLength) return { ok: false, error: 'Invalid item name' };
    if (!(typeof qty === 'number' && Number.isInteger(qty) && qty >= CART_LIMITS.minQty && qty <= CART_LIMITS.maxQty))
      return { ok: false, error: 'Quantity must be 1 to 99' };
    if (!(typeof price === 'number' && Number.isFinite(price) && price >= 0 && price <= CART_LIMITS.maxPrice))
      return { ok: false, error: 'Price must be 0 to 100000' };
    let id = typeof it?.id === 'string' && /^[\w-]{1,64}$/.test(it.id) ? it.id : '';
    if (!id || seen.has(id)) id = crypto.randomUUID();
    seen.add(id);
    items.push({ id, name, qty, price: round2(price) });
  }
  return { ok: true, items };
}

export class CartService {
  static async state(pair: PairRequest): Promise<PairCartState> {
    const data = (await PairService.getCartData(pair.id)) || { carts: [], locked: false };
    return {
      carts: data.carts,
      locked: data.locked,
      calc: calculateCart(data.carts, [pair.requesterId, pair.targetUserId], PLATFORMS[pair.platform]?.defaultFreeThreshold ?? 0),
    };
  }

  /** Push the current cart to both users. */
  static async broadcast(pairId: string): Promise<void> {
    const pair = await PairService.getById(pairId);
    if (!pair) return;
    SocketService.emitCart(pair, await this.state(pair));
  }

  private static async blocked(pair: PairRequest, userId: string): Promise<boolean> {
    const partner = ChatService.partnerOf(pair, userId);
    return (await AuthService.hasBlocked(userId, partner)) || (await AuthService.hasBlocked(partner, userId));
  }

  static async get(pairId: string, userId: string): Promise<CartResult> {
    const pair = await ChatService.assertMember(pairId, userId);
    if (!pair) return fail('Not authorized for this conversation', 403);
    // A user the partner blocked must not see the partner's cart.
    if (await AuthService.hasBlocked(ChatService.partnerOf(pair, userId), userId)) return fail('Cart unavailable', 403);
    return { ok: true, cart: await this.state(pair) };
  }

  /** Replace the caller's own items. Never touches the partner's items. */
  static async put(pairId: string, user: { id: string; name: string }, rawItems: unknown): Promise<CartResult> {
    const pair = await ChatService.assertMember(pairId, user.id);
    if (!pair) return fail('Not authorized for this conversation', 403);
    if (await this.blocked(pair, user.id)) return fail('Cart unavailable', 403);
    const v = sanitize(rawItems);
    if (!v.ok) return fail(v.error);

    const before = await PairService.getCartData(pairId);
    if (before?.locked) return fail('Order placed, cart locked', 409);
    const prevItems = before?.carts.find((c) => c.userId === user.id)?.items || [];

    const res = await PairService.setUserCart(pairId, user.id, v.items);
    if (res === 'locked') return fail('Order placed, cart locked', 409);
    if (res === 'missing') return fail('Not authorized for this conversation', 403);

    const state = await this.state(pair);
    SocketService.emitCart(pair, state);

    const same =
      prevItems.length === v.items.length &&
      prevItems.every((p, i) => p.name === v.items[i].name && p.qty === v.items[i].qty && p.price === v.items[i].price);
    if (!same) {
      const mine = state.calc.perUser.find((u) => u.userId === user.id);
      const text = v.items.length === 0
        ? 'cleared items'
        : `${mine?.itemCount ?? 0} item${mine?.itemCount === 1 ? '' : 's'}, ₹${mine?.subtotal ?? 0}`;
      await ChatService.send(pairId, user, { type: 'system', text, clientId: crypto.randomUUID() }, { system: true });
    }
    return { ok: true, cart: state };
  }
}
