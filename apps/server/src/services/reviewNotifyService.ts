import { RatingReceivedEvent, ReviewCardPayload } from '@bulkup/shared';
import { AuthService } from './authService';
import { ChatService } from './chatService';
import { PushService } from './pushService';
import { SocketService } from './socketService';

const plural = (n: number) => `${n} star${n === 1 ? '' : 's'}`;

/**
 * Tells a user they were just rated: a push, a socket event (in-app toast) and a chat card that only they can see.
 * The reviewer never sees the card (ChatMessage.visibleTo). Nothing is sent if the rated user blocked the reviewer.
 */
export class ReviewNotifyService {
  static async notify(p: { ratingId: string; pairId: string; raterId: string; ratedUserId: string; stars: number; tags: string[]; comment: string }): Promise<void> {
    if (await AuthService.hasBlocked(p.ratedUserId, p.raterId)) return;
    const rater = await AuthService.getUserById(p.raterId);
    const raterName = (rater?.name || 'A neighbour').trim();
    const first = raterName.split(/\s+/)[0] || 'A neighbour';

    // 1. recipient-only chat card
    const card: ReviewCardPayload = { ratingId: p.ratingId, stars: p.stars, tags: p.tags, comment: p.comment, raterName: first };
    await ChatService.send(
      p.pairId,
      { id: p.raterId, name: raterName },
      { type: 'review', text: `${first} rated you ${plural(p.stars)}`, payload: card as any, clientId: `rating-${p.ratingId}` },
      { system: true, visibleTo: [p.ratedUserId] }
    );

    // 2. in-app toast
    const event: RatingReceivedEvent = { pairId: p.pairId, raterName: first, stars: p.stars };
    SocketService.emitRatingReceived(p.ratedUserId, event);

    // 3. push (also when the app is open the OS decides; the toast covers the foreground case)
    void PushService.notifyText(p.ratedUserId, `${first} rated you ${plural(p.stars)}`, p.comment || p.tags.join(' · ') || 'Tap to see the review', p.pairId);
  }
}
