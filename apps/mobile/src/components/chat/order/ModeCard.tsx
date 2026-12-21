import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NO_GUARANTEE_NOTICE, ORDER_DEFAULTS, OrderModeCardPayload, activeOffer, canOfferGuarantee } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import type { CardProps } from '../cards/CardShell';
import { useOrderCtx } from './OrderContext';
import { CardSkeleton, CompactLine, Expandable, InlineError, OptionTile, OrderButton, OrderCard, StatePill, WaitingRow, formatCountdown, useAct, useCountdown } from './OrderUi';

const IconDisc: React.FC<{ icon: keyof typeof Ionicons.glyphMap; color: string }> = ({ icon, color }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.disc, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}>
      <Ionicons name={icon} size={22} color={color} />
    </View>
  );
};

const PersonState: React.FC<{ who: string; state: string; tone: 'good' | 'accent' | 'muted' | 'amber' }> = ({ who, state, tone }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.person}>
      <Text style={[styles.personName, { color: colors.textSecondary }]} numberOfLines={1}>
        {who}
      </Text>
      <StatePill label={state} tone={tone} />
    </View>
  );
};

/**
 * order_mode: the guarantee is an offer. Idle (nobody offered) -> pending (waiting for an answer, with a countdown) ->
 * accepted (collapses to one line) / declined / expired (can be sent again). The same card type carries a proposal to go
 * back to chat only after the guarantee started (kind 'switch'). The chat is never blocked while any of this is open.
 */
export const OrderModeCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const { busy, error, run, retry } = useAct();
  const p = message.payload as unknown as OrderModeCardPayload;
  const order = ctx.order;
  const [sel, setSel] = useState<'guarantee' | 'chat'>('chat');
  const isSwitch = p.kind === 'switch';
  const live = !!order && order.chatRefs.mode === message.id && !ctx.poolClosed;
  const offer = activeOffer(order);
  const pendingNow = p.state === 'pending' && live && !!offer && offer.by === p.offeredBy;
  const secs = useCountdown(p.expiresAt, pendingNow);
  const partner = ctx.partnerName;
  const iOffered = p.offeredBy === ctx.myId;

  // Cards written before offers existed: show their result as one line.
  if (!p.state) {
    return <CompactLine icon={p.result === 'WITH_APP' ? 'shield-checkmark' : 'chatbubbles-outline'} iconColor={p.result === 'WITH_APP' ? colors.online : colors.textMuted} text={p.result === 'WITH_APP' ? 'CartPool guarantee is on' : 'Chat only'} />;
  }
  if (p.state === 'superseded') return <CompactLine icon="time-outline" iconColor={colors.textMuted} text={isSwitch ? 'Earlier request replaced' : 'Earlier offer replaced'} />;
  if (p.state === 'accepted') {
    return isSwitch ? (
      <CompactLine icon="chatbubbles-outline" text={`Continuing as chat only${p.refunded ? '. Payment refunded' : ''}`} />
    ) : (
      <CompactLine icon="shield-checkmark" iconColor={colors.online} text="CartPool guarantee is on. Payment is held safely" />
    );
  }

  const canSend = live && !order!.offer && canOfferGuarantee(order) && !isSwitch;
  const pending = p.state === 'pending';
  const answering = pendingNow && !iOffered;
  const expiredLocally = pending && secs === 0;
  const sentOk = pending && !expiredLocally;
  const guaranteeSelected = pending ? !isSwitch : sel === 'guarantee';
  const heldNote = isSwitch && order?.status === 'PAID';

  let chip: React.ReactNode = null;
  if (pending) chip = <StatePill label={iOffered ? 'Offer sent' : 'Needs your answer'} tone="accent" />;
  else if (p.state === 'declined') chip = <StatePill label="Declined" />;
  else if (p.state === 'expired') chip = <StatePill label="Expired" />;

  let message2: string;
  if (isSwitch) {
    message2 = pending
      ? iOffered
        ? `Waiting for ${partner} to agree to chat only.`
        : `${partner} proposed continuing as chat only.${heldNote ? ' Your payment will be refunded first.' : ''}`
      : p.state === 'declined'
      ? iOffered
        ? `${partner} wants to keep the guarantee.`
        : 'You kept the guarantee.'
      : 'The request expired. The guarantee stays on.';
  } else if (pending) {
    message2 = iOffered ? `Waiting for ${partner} to respond.` : `${partner} offered the CartPool guarantee.`;
  } else if (p.state === 'declined') {
    message2 = iOffered ? `${partner} prefers chat only. You can still send a guarantee offer.` : 'You chose chat only. Either of you can still send an offer later.';
  } else if (p.state === 'expired') {
    message2 = 'The offer expired with no answer, so this stays chat only. You can send it again.';
  } else {
    message2 = 'Chat as usual. If you want the payment protected, send a guarantee offer.';
  }

  const title = isSwitch ? 'Continue as chat only?' : 'How do you want to order?';

  return (
    <OrderCard
      message={message}
      mine={mine}
      title={title}
      icon={isSwitch ? 'chatbubbles-outline' : 'shield-checkmark-outline'}
      iconColor={isSwitch ? undefined : colors.online}
      chip={chip}
      accent={isSwitch || pending ? 'none' : 'amber'}
      stateKey={`${p.state}-${p.offeredBy}`}
    >
      {!ctx.loaded ? (
        <CardSkeleton lines={3} />
      ) : (
        <>
          {!isSwitch && (
            <View style={{ gap: SP.sm }} accessibilityRole="radiogroup">
              <OptionTile
                tone="good"
                title="With CartPool guarantee"
                sub="Payment is held safely until both of you receive items"
                selected={guaranteeSelected}
                disabled={busy}
                onPress={canSend ? () => setSel('guarantee') : undefined}
                leading={<IconDisc icon="shield-checkmark" color={colors.online} />}
              />
              <OptionTile
                title="Chat only"
                sub="Pay each other directly. No protection from us"
                selected={!guaranteeSelected}
                disabled={busy}
                onPress={canSend ? () => setSel('chat') : undefined}
                leading={<IconDisc icon="chatbubbles-outline" color={colors.textSecondary} />}
              />
            </View>
          )}
          <Text style={[styles.copy, { color: colors.textSecondary }]}>{message2}</Text>

          {pending && !isSwitch && (
            <View style={styles.people}>
              <PersonState who="You" state={iOffered ? 'Offered' : 'Deciding'} tone={iOffered ? 'good' : 'amber'} />
              <PersonState who={partner} state={iOffered ? 'Deciding' : 'Offered'} tone={iOffered ? 'amber' : 'good'} />
            </View>
          )}
          {sentOk && iOffered && pendingNow && (
            <WaitingRow text={`Waiting for ${partner}`} trailing={secs != null ? `expires in ${formatCountdown(secs)}` : undefined} />
          )}
          {answering && secs != null && secs > 0 && <Text style={[styles.copy, { color: colors.textMuted }]}>Expires in {formatCountdown(secs)}. You can keep chatting meanwhile.</Text>}
          {pending && !live && <Text style={[styles.copy, { color: colors.textMuted }]}>This request was updated.</Text>}

          {answering && !expiredLocally && (
            <View style={{ flexDirection: 'row', gap: SP.sm }}>
              <View style={{ flex: 1 }}>
                <OrderButton label={isSwitch ? 'Keep guarantee' : 'Decline'} variant="outline" onPress={() => void run(ctx.actions.declineOffer)} disabled={busy} />
              </View>
              <View style={{ flex: 1 }}>
                <OrderButton label={isSwitch ? 'Agree' : 'Accept'} onPress={() => void run(ctx.actions.acceptOffer)} loading={busy} />
              </View>
            </View>
          )}

          {canSend && (p.state === 'declined' || p.state === 'expired') && (
            <OrderButton label="Send offer again" icon="shield-checkmark-outline" onPress={() => void run(ctx.actions.offerGuarantee)} loading={busy} />
          )}
          {canSend && p.state === 'idle' && sel === 'guarantee' && (
            <OrderButton label={`Send offer to ${partner}`} icon="shield-checkmark-outline" onPress={() => void run(ctx.actions.offerGuarantee)} loading={busy} />
          )}

          {!isSwitch && (
            <View style={[styles.notice, { backgroundColor: colors.background, borderColor: colors.status.pending }]} accessibilityRole="alert">
              <Ionicons name="warning-outline" size={16} color={colors.status.pending} />
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>{NO_GUARANTEE_NOTICE}</Text>
            </View>
          )}
          <InlineError text={error} onRetry={() => void retry()} />
          {!isSwitch && (
            <Expandable label="Why guarantee?">
              <Text style={[styles.copy, { color: colors.textSecondary }]}>• CartPool holds the payment. The host is paid only after you both confirm you got your items.</Text>
              <Text style={[styles.copy, { color: colors.textSecondary }]}>
                • If the host does not place the order within {ORDER_DEFAULTS.orderPlaceDeadlineMin} minutes, the payment is refunded.
              </Text>
              <Text style={[styles.copy, { color: colors.textSecondary }]}>• If something goes wrong, report it and the payout is frozen.</Text>
              <Text style={[styles.copy, { color: colors.textMuted }]}>Both of you must agree to start it. You can still chat either way.</Text>
            </Expandable>
          )}
        </>
      )}
    </OrderCard>
  );
};

const styles = StyleSheet.create({
  copy: { fontSize: 12, lineHeight: 17 },
  disc: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  people: { gap: SP.xs },
  person: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm, minHeight: 28 },
  personName: { fontSize: 13, flexShrink: 1 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: R.card, padding: SP.sm },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 16 },
});
