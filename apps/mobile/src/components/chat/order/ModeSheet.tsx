import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NO_GUARANTEE_NOTICE, OrderMode } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { ChatSheet } from '../ChatSheet';
import { useOrderCtx } from './OrderContext';
import { InlineError, OrderButton } from './OrderUi';

/** Step 2: With app (guaranteed) or Without app. Different answers fall back to Without app. */
export const ModeSheet: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { colors } = useTheme();
  const { order, myId, partnerName, actions, closeSheet, busy } = useOrderCtx();
  const [pick, setPick] = useState<OrderMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = order?.modeChoices?.[myId] ?? null;
  useEffect(() => {
    if (visible) {
      setPick(mine);
      setError(null);
    }
  }, [visible, mine]);

  const options: Array<{ mode: OrderMode; title: string; sub: string; icon: keyof typeof Ionicons.glyphMap }> = [
    {
      mode: 'WITH_APP',
      title: 'With app (guaranteed)',
      sub: 'The company holds your payment until you both confirm you got your items. A refund happens if the host never orders.',
      icon: 'shield-checkmark-outline',
    },
    { mode: 'WITHOUT_APP', title: 'Without app', sub: NO_GUARANTEE_NOTICE, icon: 'chatbubbles-outline' },
  ];

  const confirm = async () => {
    if (!pick) return;
    setError(null);
    const err = await actions.chooseMode(pick);
    if (err) setError(err);
    else closeSheet();
  };

  return (
    <ChatSheet
      visible={visible}
      title="How do you want to order?"
      onClose={closeSheet}
      footer={
        <View>
          <InlineError text={error} />
          <OrderButton label={mine ? 'Change my choice' : 'Confirm'} onPress={confirm} disabled={!pick || pick === mine} loading={busy} />
        </View>
      }
    >
      <View style={{ gap: SP.sm, paddingBottom: SP.sm }}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          Both of you choose. If you choose differently, the chat continues Without app.
        </Text>
        {options.map((o) => {
          const on = pick === o.mode;
          return (
            <TouchableOpacity
              key={o.mode}
              onPress={() => setPick(o.mode)}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[
                styles.option,
                { borderColor: on ? colors.primaryAccent : colors.surfaceBorder, backgroundColor: on ? colors.sageSurface : colors.surface },
              ]}
            >
              <Ionicons name={o.icon} size={24} color={colors.accentText} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: colors.textPrimary }]}>{o.title}</Text>
                <Text style={[styles.text, { color: colors.textMuted }]}>{o.sub}</Text>
              </View>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.accentText : colors.textMuted} />
            </TouchableOpacity>
          );
        })}
        {!!mine && <Text style={[styles.text, { color: colors.textSecondary }]}>Waiting for {partnerName} to choose.</Text>}
      </View>
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  text: { fontSize: 13, lineHeight: 18 },
  title: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  option: { flexDirection: 'row', alignItems: 'center', gap: SP.md, borderWidth: 1.5, borderRadius: R.lg, padding: SP.md, minHeight: MIN_TOUCH },
});
