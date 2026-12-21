import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { copyText } from '../utils';
import { useOrderCtx } from './OrderContext';
import { InlineError, Money, OrderButton, WaitingRow, formatCountdown, useCountdown } from './OrderUi';

const POLL_MS = 6000;

/**
 * Everything the guest needs to pay: makes sure the payment request exists, quietly asks the server whether the money arrived
 * (the money counts only when the server confirms it with the payment provider, never because the app says so), and offers
 * Copy link / Pay with UPI app / "I've paid".
 */
export function usePayFlow(active: boolean) {
  const { order, view, actions } = useOrderCtx();
  const status = order?.status;
  const pay = order?.payment ?? null;
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [noUpiApp, setNoUpiApp] = useState(false);
  const [checking, setChecking] = useState(false);
  const creating = useRef(false);
  const waiting = status === 'ACCEPTED';

  useEffect(() => {
    if (!active || !waiting || pay?.upiUri || creating.current) return;
    creating.current = true;
    void actions.pay().then((err) => {
      creating.current = false;
      if (err) setError(err);
    });
  }, [active, waiting, pay?.upiUri, actions]);

  useEffect(() => {
    if (!active || !waiting || !pay?.reference) return;
    const t = setInterval(() => void actions.verifyPayment(), POLL_MS);
    return () => clearInterval(t);
  }, [active, waiting, pay?.reference, actions]);

  const copy = useCallback(async () => {
    if (!pay?.upiUri) return;
    await copyText(pay.upiUri);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [pay?.upiUri]);

  const openUpi = useCallback(async () => {
    if (!pay?.upiUri) return;
    setNoUpiApp(false);
    try {
      if (!(await Linking.canOpenURL(pay.upiUri))) throw new Error('no app');
      await Linking.openURL(pay.upiUri);
    } catch {
      setNoUpiApp(true);
    }
  }, [pay?.upiUri]);

  const check = useCallback(async () => {
    setError(null);
    setNote(null);
    setChecking(true);
    const r = await actions.verifyPayment();
    setChecking(false);
    if (r.error) setError(r.error);
    else if (!r.paid) setNote('Not received yet. Payments can take a minute, we keep checking.');
  }, [actions]);

  const simulate = useCallback(async () => {
    const err = await actions.simulatePayment();
    if (err) setError(err);
  }, [actions]);

  return { order, pay, waiting, error, note, copied, noUpiApp, checking, copy, openUpi, check, simulate, canSimulate: !!view?.devSimulate && __DEV__ };
}
export type PayFlow = ReturnType<typeof usePayFlow>;

/** Amount, QR, countdown (when the order has a payment window) and the "protected" row. */
export const PayBody: React.FC<{ flow: PayFlow; qrSize?: number }> = ({ flow, qrSize = 176 }) => {
  const { colors } = useTheme();
  const { order, pay } = flow;
  const amount = pay?.amount ?? order?.quote?.guestShare ?? 0;
  const left = useCountdown(order?.deadlines?.payBy, flow.waiting);
  return (
    <View style={styles.body}>
      <Money value={amount} style={styles.amount} />
      {left != null && (
        <Text style={[styles.sub, { color: left < 120 ? colors.status.declined : colors.textSecondary }]} accessibilityLiveRegion="polite">
          {left > 0 ? `Pay within ${formatCountdown(left)}` : 'The payment window has ended'}
        </Text>
      )}
      {/* QR codes must stay black on white to scan reliably in every theme, so these are the only fixed colours. */}
      <View style={[styles.qrTile, { backgroundColor: '#FFFFFF', borderColor: colors.surfaceBorder }]} accessible accessibilityLabel="UPI payment QR code">
        {pay?.upiUri ? <QRCode value={pay.upiUri} size={qrSize} color="#000000" backgroundColor="#FFFFFF" /> : <View style={{ width: qrSize, height: qrSize, alignItems: 'center', justifyContent: 'center' }}><WaitingRow text="Preparing payment" /></View>}
      </View>
      {!!pay?.reference && <Text style={[styles.sub, { color: colors.textMuted }]}>Reference {pay.reference}</Text>}
      <View style={[styles.protected, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]} accessible accessibilityLabel="Protected by CartPool guarantee">
        <Ionicons name="shield-checkmark" size={18} color={colors.online} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.protTitle, { color: colors.textPrimary }]}>Protected by CartPool guarantee</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>Held by CartPool until you both get your items. Refunded if the host does not order in time.</Text>
        </View>
      </View>
    </View>
  );
};

export const PayActions: React.FC<{ flow: PayFlow }> = ({ flow }) => {
  const { colors } = useTheme();
  const { pay } = flow;
  return (
    <View style={{ gap: SP.sm }}>
      <InlineError text={flow.error} />
      {!!flow.note && <Text style={[styles.sub, { color: colors.textSecondary }]}>{flow.note}</Text>}
      {flow.noUpiApp && (
        <Text style={[styles.sub, { color: colors.textSecondary }]} accessibilityRole="alert">
          No UPI app found on this phone. Copy the link and open it elsewhere, or scan the QR from another phone.
        </Text>
      )}
      <OrderButton label="Pay with UPI app" icon="open-outline" onPress={() => void flow.openUpi()} disabled={!pay?.upiUri} />
      <OrderButton label={flow.copied ? 'Link copied' : 'Copy UPI link'} icon={flow.copied ? 'checkmark' : 'copy-outline'} variant="outline" onPress={() => void flow.copy()} disabled={!pay?.upiUri} />
      <OrderButton label="I've paid, check now" variant="ghost" onPress={() => void flow.check()} loading={flow.checking} disabled={!pay?.reference} />
      {flow.canSimulate && <OrderButton label="Simulate payment (dev only)" variant="ghost" onPress={() => void flow.simulate()} disabled={!pay?.reference} />}
    </View>
  );
};

const styles = StyleSheet.create({
  body: { alignItems: 'center', gap: SP.sm },
  amount: { fontSize: 34, fontWeight: '800' },
  sub: { fontSize: 12, lineHeight: 17 },
  qrTile: { padding: SP.md, borderRadius: R.lg, borderWidth: 1 },
  protected: { flexDirection: 'row', alignItems: 'center', gap: SP.sm, borderWidth: 1, borderRadius: R.card, padding: SP.md, alignSelf: 'stretch' },
  protTitle: { fontSize: 13, fontWeight: '700' },
});
