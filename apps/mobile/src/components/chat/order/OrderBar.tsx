import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getOrderNextAction, isOrderTerminal, orderStatusLabel, orderWaitingText } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { useRunOrderNext } from '../../../hooks/useOrderNext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { NoGuaranteeBanner } from './NoGuaranteeBanner';
import { useOrderCtx } from './OrderContext';

/**
 * The single entry point into the guaranteed order flow, shown under the pool progress.
 * It names the next thing this user can do ("Choose host", "Choose order type", "Send items", ...) and hides itself when
 * there is nothing to do. In a Without app chat it shows the no-guarantee notice instead.
 */
export const OrderBar: React.FC<{ hideEntry?: boolean }> = ({ hideEntry }) => {
  const { colors } = useTheme();
  const ctx = useOrderCtx();
  const runNext = useRunOrderNext();
  const { order, myId, partnerName, poolClosed } = ctx;

  if (!ctx.active) return null;
  if (order?.mode === 'WITHOUT_APP') return <NoGuaranteeBanner />;
  if (poolClosed) return null;
  if (!order && hideEntry) return null;
  if (order && isOrderTerminal(order.status) && order.status !== 'DISPUTED') return null;

  const next = getOrderNextAction(order, myId);
  const waiting = orderWaitingText(order, myId, partnerName);
  if (!next && !waiting && order?.status !== 'DISPUTED') return null;

  const label = order?.status === 'DISPUTED' ? 'Problem reported: payout frozen' : next ? (order ? orderStatusLabel(order.status) : 'Order with guarantee') : waiting!;
  return (
    <View style={[styles.wrap, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
      <Ionicons name={order?.status === 'DISPUTED' ? 'warning-outline' : 'shield-checkmark-outline'} size={18} color={colors.accentText} />
      <Text style={[styles.text, { color: colors.textSecondary }]} numberOfLines={2}>
        {label}
      </Text>
      {!!next && (
        <TouchableOpacity
          onPress={() => runNext(next.key)}
          activeOpacity={0.8}
          style={[styles.btn, { backgroundColor: colors.primaryAccent }]}
          accessibilityRole="button"
          accessibilityLabel={next.label}
        >
          <Text style={[styles.btnText, { color: colors.buttonText }]}>{next.label}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: R.card, marginHorizontal: SP.md, marginTop: SP.xs, paddingLeft: SP.md, paddingRight: SP.xs, minHeight: MIN_TOUCH },
  text: { flex: 1, fontSize: 13 },
  btn: { minHeight: 36, borderRadius: R.pill, paddingHorizontal: SP.md, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 13, fontWeight: '700' },
});
