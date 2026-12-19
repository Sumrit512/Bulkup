import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTheme } from '../../../context/ThemeContext';
import { R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { copyText, formatINR } from '../utils';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton } from './OrderUi';
import { FORM_SCROLL } from './useFieldFlow';

const POLL_MS = 6000;

/**
 * Guest: scan the QR with any UPI app to pay your share into the company wallet.
 * The money counts only when the server confirms it with the payment provider, never because the app says so.
 */
export const PayQRSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, view, actions, closeSheet, busy } = useOrderCtx();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const creating = useRef(false);
  const status = order?.status;
  const pay = order?.payment;

  // Make sure a collect exists when the sheet opens.
  useEffect(() => {
    if (!visible || status !== 'ACCEPTED' || pay?.upiUri || creating.current) return;
    creating.current = true;
    void actions.pay().then((err) => {
      creating.current = false;
      if (err) setError(err);
    });
  }, [visible, status, pay?.upiUri, actions]);

  // Quietly ask the server whether the money arrived.
  useEffect(() => {
    if (!visible || status !== 'ACCEPTED' || !pay?.reference) return;
    const t = setInterval(() => void actions.verifyPayment(), POLL_MS);
    return () => clearInterval(t);
  }, [visible, status, pay?.reference, actions]);

  // Paid: close.
  useEffect(() => {
    if (visible && status && status !== 'ACCEPTED') closeSheet();
  }, [visible, status, closeSheet]);

  useEffect(() => {
    if (visible) {
      setError(null);
      setNote(null);
    }
  }, [visible]);

  const check = async () => {
    setError(null);
    setNote(null);
    const r = await actions.verifyPayment();
    if (r.error) setError(r.error);
    else if (!r.paid) setNote('Not received yet. Payments can take a minute, we will keep checking.');
  };
  const openUpi = async () => {
    if (!pay?.upiUri) return;
    try {
      await Linking.openURL(pay.upiUri);
    } catch {
      Alert.alert('No UPI app found', 'Scan the QR from another phone, or copy the payment link.', [
        { text: 'Copy link', onPress: () => void copyText(pay.upiUri || '') },
        { text: 'OK', style: 'cancel' },
      ]);
    }
  };
  const simulate = async () => {
    const err = await actions.simulatePayment();
    if (err) setError(err);
  };

  // The buttons stay pinned above the keyboard / bottom edge; only the QR and the text scroll on small screens.
  const footer = (
    <View style={{ gap: SP.sm }}>
      <InlineError text={error} />
      {!!note && <Text style={[styles.sub, { color: colors.textSecondary }]}>{note}</Text>}
      <OrderButton label="Open UPI app" onPress={openUpi} disabled={!pay?.upiUri} />
      <OrderButton label="I've paid, check now" variant="outline" onPress={check} loading={busy} disabled={!pay?.reference} />
      {view?.devSimulate && __DEV__ && <OrderButton label="Simulate payment (dev only)" variant="outline" onPress={simulate} disabled={!pay?.reference} />}
    </View>
  );

  return (
    <ChatSheet visible={visible} title="Pay to confirm your order" onClose={closeSheet} footer={footer}>
      <ScrollView {...FORM_SCROLL} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.body}>
        <Text style={[styles.amount, { color: colors.textPrimary }]}>{formatINR(pay?.amount ?? order?.quote?.guestShare ?? 0)}</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Paid to the company wallet, not to your neighbour. It is released to the host only after you both confirm you got your items, and refunded if the host does not order in time.
        </Text>
        {/* QR codes must stay black on white to scan reliably in both themes, so these two are the only fixed colours. */}
        <View style={[styles.qrTile, { backgroundColor: '#FFFFFF', borderColor: colors.surfaceBorder }]}>
          {pay?.upiUri ? <QRCode value={pay.upiUri} size={200} color="#000000" backgroundColor="#FFFFFF" /> : <View style={styles.qrEmpty} />}
        </View>
        {!!pay?.reference && <Text style={[styles.sub, { color: colors.textMuted }]}>Reference {pay.reference}</Text>}
      </ScrollView>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  body: { alignItems: 'center', gap: SP.sm, paddingBottom: SP.md },
  amount: { fontSize: 34, fontWeight: '800' },
  sub: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  qrTile: { padding: SP.lg, borderRadius: R.lg, borderWidth: 1, marginVertical: SP.sm },
  qrEmpty: { width: 200, height: 200 },
});
