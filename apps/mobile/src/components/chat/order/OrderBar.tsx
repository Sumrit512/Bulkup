import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  activeOffer,
  canOfferGuarantee,
  canProposeSwitch,
  getOrderNextAction,
  getOrderStep,
  isOrderTerminal,
  orderStatusLabel,
  orderWaitingText,
} from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { useRunOrderNext } from '../../../hooks/useOrderNext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { NoGuaranteeBanner } from './NoGuaranteeBanner';
import { useOrderCtx } from './OrderContext';
import { OrderStepHeader } from './OrderStepHeader';
import { FadeIn, InlineError, OrderButton, WaitingRow, formatCountdown, useAct, useCountdown } from './OrderUi';

/**
 * The order area under the pool progress: the step header and one row for the one thing to do now.
 *  - no order yet: "Choose host" starts it (the host card then appears in the chat);
 *  - chat only: the amber no-guarantee notice, plus offer / answer-the-offer controls (the chat is never blocked);
 *  - guaranteed: the next step, and a way to propose going back to chat only.
 */
export const OrderBar: React.FC<{ hideEntry?: boolean; compact?: boolean }> = ({ hideEntry, compact }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const runNext = useRunOrderNext();
  const { busy, error, run, retry } = useAct();
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const { order, myId, partnerName, poolClosed, actions } = ctx;
  const offer = activeOffer(order);
  const secs = useCountdown(offer?.expiresAt, !!offer);

  if (!ctx.active) return null;

  // No order yet.
  if (!order) {
    if (hideEntry || poolClosed) return null;
    return (
      <View style={[styles.wrap, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
        <View style={styles.row}>
          <Ionicons name="cart-outline" size={18} color={colors.accentText} />
          <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
            Who will place the order?
          </Text>
          <OrderButtonSmall label="Choose host" onPress={() => void run(actions.start)} loading={busy} />
        </View>
        <InlineError text={error} onRetry={() => void retry()} />
      </View>
    );
  }

  const chatOnly = order.mode === 'WITHOUT_APP' && order.status === 'WITHOUT_APP';
  const showFlowEnd = isOrderTerminal(order.status) && !chatOnly && order.status !== 'DISPUTED';
  if (showFlowEnd) return null;
  if (poolClosed && !chatOnly) return null;

  const header = !compact && <OrderStepHeader step={getOrderStep(order)} />;
  const iSent = !!offer && offer.by === myId;
  const answering = !!offer && offer.by !== myId && !poolClosed;
  const timer = secs != null && secs > 0 ? formatCountdown(secs) : undefined;

  let body: React.ReactNode = null;
  if (chatOnly) {
    body = (
      <View style={{ gap: SP.sm }}>
        <NoGuaranteeBanner standalone={false} />
        {answering && (
          <View style={styles.row}>
            <Ionicons name="shield-checkmark" size={18} color={colors.online} />
            <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={2}>
              {partnerName} offered the CartPool guarantee
            </Text>
          </View>
        )}
        {answering && (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <OrderButton label="Decline" variant="outline" onPress={() => void run(actions.declineOffer)} disabled={busy} />
            </View>
            <View style={{ flex: 1 }}>
              <OrderButton label="Accept" onPress={() => void run(actions.acceptOffer)} loading={busy} />
            </View>
          </View>
        )}
        {iSent && !poolClosed && <WaitingRow text={`Offer sent. Waiting for ${partnerName}`} trailing={timer ? `expires in ${timer}` : undefined} />}
        {!offer && !poolClosed && canOfferGuarantee(order) && (
          <OrderButton label="Offer CartPool guarantee" icon="shield-checkmark-outline" variant="outline" onPress={() => void run(actions.offerGuarantee)} loading={busy} />
        )}
      </View>
    );
  } else if (order.status === 'HOST_PENDING') {
    const p = order.hostProposal;
    const answeringHost = !!p && p.proposedBy !== myId;
    body = (
      <View style={styles.row}>
        <Ionicons name="cart-outline" size={18} color={colors.accentText} />
        <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
          {answeringHost ? 'Confirm who places the order' : `Waiting for ${partnerName} to confirm the host`}
        </Text>
        {answeringHost && <OrderButtonSmall label="Confirm host" onPress={() => void run(actions.acceptHost)} loading={busy} />}
      </View>
    );
  } else {
    const next = getOrderNextAction(order, myId);
    const waiting = orderWaitingText(order, myId, partnerName);
    const label = order.status === 'DISPUTED' ? 'Problem reported: payout frozen' : next ? orderStatusLabel(order.status) : waiting;
    const canSwitch = !offer && !poolClosed && canProposeSwitch(order);
    body = (
      <View style={{ gap: SP.sm }}>
        {!!label && (
          <View style={styles.row}>
            <Ionicons name={order.status === 'DISPUTED' ? 'warning-outline' : 'shield-checkmark'} size={18} color={order.status === 'DISPUTED' ? colors.status.pending : colors.online} />
            <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
              {label}
            </Text>
            {!!next && <OrderButtonSmall label={next.label} onPress={() => runNext(next.key)} />}
          </View>
        )}
        {answering && offer?.kind === 'switch' && (
          <>
            <View style={styles.row}>
              <Ionicons name="chatbubbles-outline" size={18} color={colors.accentText} />
              <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={3}>
                {partnerName} proposed continuing as chat only{order.status === 'PAID' ? '. Your payment will be refunded first' : ''}
              </Text>
            </View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <OrderButton label="Keep guarantee" variant="outline" onPress={() => void run(actions.declineOffer)} disabled={busy} />
              </View>
              <View style={{ flex: 1 }}>
                <OrderButton label="Agree" onPress={() => void run(actions.acceptOffer)} loading={busy} />
              </View>
            </View>
          </>
        )}
        {iSent && offer?.kind === 'switch' && <WaitingRow text={`Waiting for ${partnerName} to agree to chat only`} trailing={timer ? `expires in ${timer}` : undefined} />}
        {canSwitch && !confirmSwitch && (
          <OrderButton label="Switch to chat only" variant="ghost" icon="chatbubbles-outline" onPress={() => setConfirmSwitch(true)} />
        )}
        {canSwitch && confirmSwitch && (
          <FadeIn style={{ gap: SP.sm }}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>
              Ask {partnerName} to continue without the guarantee? You both need to agree.{order.status === 'PAID' ? ' The payment is refunded first.' : ''}
            </Text>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <OrderButton label="Not now" variant="outline" onPress={() => setConfirmSwitch(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <OrderButton label="Send request" onPress={() => void run(async () => { const e = await actions.proposeSwitch(); if (!e) setConfirmSwitch(false); return e; })} loading={busy} />
              </View>
            </View>
          </FadeIn>
        )}
      </View>
    );
  }
  if (!body) return null;

  return (
    <View style={[styles.wrap, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
      {header}
      <FadeIn trigger={`${order.status}-${offer?.kind ?? ''}-${offer?.by ?? ''}`} style={{ paddingTop: SP.sm }}>
        {body}
      </FadeIn>
      <InlineError text={error} onRetry={() => void retry()} />
    </View>
  );
};

const OrderButtonSmall: React.FC<{ label: string; onPress: () => void; loading?: boolean }> = ({ label, onPress, loading }) => (
  <View style={{ minWidth: 96 }}>
    <OrderButton label={label} onPress={onPress} loading={loading} />
  </View>
);

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: R.card, marginHorizontal: SP.md, marginTop: SP.xs, paddingHorizontal: SP.md, paddingBottom: SP.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, minHeight: MIN_TOUCH },
  text: { flex: 1, fontSize: 13 },
});
