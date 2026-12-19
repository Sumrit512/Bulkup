import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton } from './OrderUi';

/** Step 1: who hosts. The default suggestion is the person who created the request. */
export const HostSheet: React.FC<{ visible: boolean; defaultHostId: string }> = ({ visible, defaultHostId }) => {
  const { colors } = useTheme();
  const { order, myId, partnerId, partnerName, actions, closeSheet, busy } = useOrderCtx();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (visible) setError(null);
  }, [visible]);

  const proposal = order?.status === 'HOST_PENDING' ? order.hostProposal : null;
  const answering = !!proposal && proposal.proposedBy !== myId;
  const waiting = !!proposal && proposal.proposedBy === myId;
  const name = (id: string) => (id === myId ? 'You' : partnerName);

  const run = async (call: () => Promise<string | null>) => {
    setError(null);
    const err = await call();
    if (err) setError(err);
    else closeSheet();
  };

  return (
    <ChatSheet visible={visible} title="Who hosts this order?" onClose={closeSheet}>
      <View style={{ paddingBottom: SP.md, gap: SP.sm }}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          The host places the order on the delivery app. The other person sends their items and pays the host's quote. Both of you must agree.
        </Text>
        {answering && (
          <View style={[styles.box, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
            <Text style={[styles.boxTitle, { color: colors.textPrimary }]}>
              {name(proposal!.hostUserId) === 'You' ? 'You would host' : `${name(proposal!.hostUserId)} would host`}
            </Text>
            <Text style={[styles.text, { color: colors.textMuted }]}>
              {proposal!.proposedBy === null ? 'Suggested because they created the request.' : `${partnerName} suggested this.`}
            </Text>
            <OrderButton label="Accept" onPress={() => run(actions.acceptHost)} loading={busy} />
          </View>
        )}
        {waiting && <Text style={[styles.text, { color: colors.textSecondary }]}>Waiting for {partnerName} to accept your suggestion. You can change it below.</Text>}
        <InlineError text={error} />
        <OrderButton label="I'll host" variant={answering ? 'outline' : 'solid'} onPress={() => run(() => actions.proposeHost(myId))} disabled={busy} />
        <OrderButton label={`${partnerName} hosts`} variant="outline" onPress={() => run(() => actions.proposeHost(partnerId))} disabled={busy} />
        {!order && defaultHostId !== '' && (
          <OrderButton
            label={`Suggest the default (${defaultHostId === myId ? 'you' : partnerName} created the request)`}
            variant="outline"
            onPress={() => run(actions.start)}
            disabled={busy}
          />
        )}
      </View>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  text: { fontSize: 13, lineHeight: 18 },
  box: { borderWidth: 1, borderRadius: 16, padding: SP.md, gap: SP.sm },
  boxTitle: { fontSize: 16, fontWeight: '700' },
});
