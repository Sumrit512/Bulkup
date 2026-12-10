import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PLATFORMS, Platform as PlatformId, ReportReason } from '@bulkup/shared';
import { useTheme } from '../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput, SheetLabel } from '../Sheet';
import { ChatSheet } from './ChatSheet';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const REASONS: Array<{ id: ReportReason; label: string }> = [
  { id: 'spam', label: 'Spam' },
  { id: 'abusive', label: 'Abusive or harassing' },
  { id: 'scam', label: 'Scam or fraud' },
  { id: 'other', label: 'Something else' },
];

interface Props {
  visible: boolean;
  onClose: () => void;
  partnerName: string;
  platform: PlatformId;
  pairStatus: string;
  muted: boolean;
  blocked: boolean;
  onToggleMute: (muted: boolean) => void;
  onToggleBlock: () => void;
  onReport: (reason: ReportReason, note: string) => Promise<boolean>;
  /** Shown after the order is placed. */
  onMarkDelivered?: () => void;
  /** Absent once the pool is cancelled or delivered. Resolves to an error message, or null. */
  onLeave?: () => Promise<string | null>;
}

export const ChatMoreSheet: React.FC<Props> = ({ visible, onClose, partnerName, platform, pairStatus, muted, blocked, onToggleMute, onToggleBlock, onReport, onMarkDelivered, onLeave }) => {
  const { colors } = useTheme();
  const [step, setStep] = useState<'menu' | 'info' | 'report' | 'leave'>('menu');
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const meta = PLATFORMS[platform];

  useEffect(() => {
    if (visible) {
      setStep('menu');
      setLeaveError(null);
      setReason(null);
      setNote('');
    }
  }, [visible]);

  const Row: React.FC<{ icon: IconName; label: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }> = ({ icon, label, onPress, danger, right }) => (
    <TouchableOpacity style={styles.row} onPress={onPress} disabled={!onPress} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={danger ? colors.status.declined : colors.accentText} />
      <Text style={[styles.rowText, { color: danger ? colors.status.declined : colors.textPrimary }]}>{label}</Text>
      {right}
    </TouchableOpacity>
  );

  const title = step === 'menu' ? partnerName : step === 'info' ? 'Pool info' : step === 'leave' ? 'Leave pool?' : `Report ${partnerName}`;

  const reportButton = (
    <PrimaryButton
            label="Send report"
            disabled={!reason}
            loading={sending}
            onPress={async () => {
              if (!reason) return;
              setSending(true);
              const ok = await onReport(reason, note.trim());
              setSending(false);
              if (ok) onClose();
            }}
          />
  );

  const leaveButtons = (
    <View>
      {leaveError ? <Text style={[styles.infoSub, { color: colors.status.declined, marginBottom: SP.sm }]}>{leaveError}</Text> : null}
      <TouchableOpacity
        disabled={leaving}
        onPress={async () => {
          if (!onLeave) return;
          setLeaving(true);
          const err = await onLeave();
          setLeaving(false);
          if (err) setLeaveError(err);
          else onClose();
        }}
        style={[styles.leaveBtn, { backgroundColor: colors.status.declined }]}
        accessibilityRole="button"
      >
        <Text style={[styles.leaveText, { color: colors.buttonText }]}>{leaving ? 'Leaving...' : 'Leave pool'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setStep('menu')} style={styles.keepBtn} accessibilityRole="button">
        <Text style={[styles.leaveText, { color: colors.textSecondary }]}>Stay in the pool</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <ChatSheet visible={visible} title={title} footer={step === 'report' ? reportButton : step === 'leave' ? leaveButtons : undefined} onClose={onClose} onBack={step === 'menu' ? undefined : () => setStep('menu')}>
      {step === 'menu' && (
        <View>
          <Row icon="information-circle-outline" label="Pool info" onPress={() => setStep('info')} />
          {onMarkDelivered && <Row icon="checkmark-done-outline" label="Mark delivered" onPress={() => { onClose(); onMarkDelivered(); }} />}
          <Row
            icon={muted ? 'notifications-off-outline' : 'notifications-outline'}
            label="Mute notifications"
            onPress={() => onToggleMute(!muted)}
            right={
              <Switch
                value={muted}
                onValueChange={onToggleMute}
                trackColor={{ false: colors.surfaceBorder, true: colors.primaryAccent }}
                thumbColor={colors.surface}
              />
            }
          />
          <Row
            icon={blocked ? 'checkmark-circle-outline' : 'ban-outline'}
            label={blocked ? `Unblock ${partnerName}` : `Block ${partnerName}`}
            danger={!blocked}
            onPress={() => {
              onClose();
              onToggleBlock();
            }}
          />
          <Row icon="flag-outline" label={`Report ${partnerName}`} danger onPress={() => setStep('report')} />
          {onLeave && <Row icon="exit-outline" label="Leave pool" danger onPress={() => setStep('leave')} />}
        </View>
      )}

      {step === 'info' && (
        <View style={{ gap: SP.sm, paddingBottom: SP.md }}>
          <Text style={[styles.info, { color: colors.textPrimary }]}>{meta.name} pool with {partnerName}</Text>
          <Text style={[styles.infoSub, { color: colors.textSecondary }]}>Status: {pairStatus}</Text>
          <Text style={[styles.infoSub, { color: colors.textSecondary }]}>Free delivery from ₹{meta.defaultFreeThreshold}</Text>
        </View>
      )}

      {step === 'leave' && (
        <Text style={[styles.infoSub, { color: colors.textSecondary, paddingBottom: SP.md }]}>
          This cancels the pool for you and {partnerName}. The cart is locked and nobody can send more messages. {partnerName} is told that you left.
        </Text>
      )}

      {step === 'report' && (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: SP.md }}>
          {REASONS.map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[styles.reason, { borderColor: reason === r.id ? colors.primaryAccent : colors.surfaceBorder, backgroundColor: reason === r.id ? colors.sageSurface : 'transparent' }]}
              onPress={() => setReason(r.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: reason === r.id }}
            >
              <Ionicons name={reason === r.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={reason === r.id ? colors.accentText : colors.textMuted} />
              <Text style={[styles.rowText, { color: colors.textPrimary }]}>{r.label}</Text>
            </TouchableOpacity>
          ))}
          <SheetLabel>Add a note (optional)</SheetLabel>
          <SheetInput value={note} onChangeText={setNote} placeholder="What happened?" multiline maxLength={500} style={{ minHeight: 72, textAlignVertical: 'top' }} />
        </ScrollView>
      )}
    </ChatSheet>
  );
};

const styles = StyleSheet.create({
  leaveBtn: { minHeight: MIN_TOUCH, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  keepBtn: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  leaveText: { fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SP.md, minHeight: MIN_TOUCH + 4 },
  rowText: { flex: 1, fontSize: 15, fontWeight: '500' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: SP.md, minHeight: MIN_TOUCH, borderWidth: 1, borderRadius: R.lg, paddingHorizontal: SP.md, marginBottom: SP.sm },
  info: { fontSize: 16, fontWeight: '600' },
  infoSub: { fontSize: 14 },
});
