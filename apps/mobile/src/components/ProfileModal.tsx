import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { UserProfile } from '@bulkup/shared';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { MIN_TOUCH, R, SP, TYPE } from '../theme/spacing';
import { PrimaryButton, Sheet, SheetInput, SheetLabel } from './Sheet';
import { MyProfileStats } from './profile/MyProfileStats';
import { SavingsCard } from './SavingsCard';

interface ProfileModalProps {
  visible: boolean;
  onClose: () => void;
  requireNameMessage?: string | null;
  onSaved?: (user: UserProfile) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  visible,
  onClose,
  requireNameMessage,
  onSaved,
}) => {
  const { colors } = useTheme();
  const { user, updateProfile } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [building, setBuilding] = useState(user?.building || '');
  const [upiId, setUpiId] = useState(user?.upiId || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (visible && user) {
      setName(user.name || '');
      setAvatar(user.avatar || '');
      setBuilding(user.building || '');
      setUpiId(user.upiId || '');
      setErrorMsg(null);
    }
  }, [visible, user]);

  const handlePickPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to pick a profile picture.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.28,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          setAvatar(`data:image/jpeg;base64,${asset.base64}`);
        } else if (asset.uri) {
          setAvatar(asset.uri);
        }
      }
    } catch (err: any) {
      Alert.alert('Photo Error', err?.message || 'Could not pick image');
    }
  };

  const handleUseGeneratedAvatar = () => {
    const seed = encodeURIComponent(name.trim() || user?.id || 'cartpool');
    setAvatar(`https://api.dicebear.com/7.x/bottts/png?seed=${seed}`);
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters) before creating requests.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const updated = await updateProfile({
        name: trimmedName,
        avatar: avatar.trim(),
        building: building.trim(),
        upiId: upiId.trim(),
      });
      onClose();
      onSaved?.(updated);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const initials = (name.trim() || 'CP')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={requireNameMessage ? 'Add Your Name' : 'Your Profile'}
      subtitle={user?.phone ? `Verified WhatsApp: +${user.phone}` : 'Customize neighbor details'}
      footer={
        <PrimaryButton
          label={isSaving ? 'Saving...' : requireNameMessage ? 'Save Name & Continue' : 'Save Profile'}
          onPress={handleSave}
          loading={isSaving}
        />
      }
    >
      {requireNameMessage ? (
        <View
          style={[
            styles.requiredBanner,
            { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
          ]}
        >
          <Text style={[styles.requiredText, { color: colors.accentText }]}>
            {requireNameMessage}
          </Text>
        </View>
      ) : null}

      {!requireNameMessage && <SavingsCard active={visible} />}
      {!requireNameMessage && <MyProfileStats active={visible} />}

      {/* Optional Profile Picture */}
      <SheetLabel first={!requireNameMessage}>Profile picture (optional)</SheetLabel>
      <View style={styles.avatarRow}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.avatarImg} />
        ) : (
          <View
            style={[
              styles.avatarFallback,
              { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder },
            ]}
          >
            <Text style={[styles.avatarInitials, { color: colors.accentText }]}>{initials}</Text>
          </View>
        )}

        <View style={styles.avatarActions}>
          <View style={styles.avatarBtnRow}>
            <TouchableOpacity
              onPress={handlePickPhoto}
              style={[
                styles.smallBtn,
                { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
              ]}
              activeOpacity={0.75}
            >
              <Text style={[styles.smallBtnText, { color: colors.textPrimary }]}>📷 Upload Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleUseGeneratedAvatar}
              style={[
                styles.smallBtn,
                { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder },
              ]}
              activeOpacity={0.75}
            >
              <Text style={[styles.smallBtnText, { color: colors.accentText }]}>🎲 Avatar</Text>
            </TouchableOpacity>
          </View>
          {avatar ? (
            <TouchableOpacity onPress={() => setAvatar('')} activeOpacity={0.7}>
              <Text style={[styles.removeLink, { color: colors.textMuted }]}>Remove photo</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Required Name */}
      <SheetLabel>Your name (required to create requests)</SheetLabel>
      <SheetInput
        value={name}
        onChangeText={(t) => {
          setName(t);
          setErrorMsg(null);
        }}
        placeholder="e.g. Sumrit Arora"
        maxLength={50}
        autoCapitalize="words"
      />

      {/* Optional Building / Landmark */}
      <SheetLabel>Building / hostel / tower (optional)</SheetLabel>
      <SheetInput
        value={building}
        onChangeText={setBuilding}
        placeholder="e.g. Tower B or Hostel 4"
        maxLength={80}
      />

      {/* Optional Payment Details */}
      <SheetLabel>Payment details / UPI ID (optional)</SheetLabel>
      <SheetInput
        value={upiId}
        onChangeText={setUpiId}
        placeholder="e.g. sumrit@okaxis"
        autoCapitalize="none"
        maxLength={80}
      />
      <Text style={[styles.helperText, { color: colors.textMuted }]}>
        You can add or update your photo and UPI details anytime later in Settings.
      </Text>

      {errorMsg ? (
        <Text style={[styles.errorText, { color: colors.status.declined }]}>{errorMsg}</Text>
      ) : null}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  requiredBanner: {
    padding: SP.md,
    borderRadius: R.card,
    borderWidth: 1,
    marginBottom: SP.xs,
  },
  requiredText: {
    ...TYPE.caption,
    fontWeight: '700',
    lineHeight: 18,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
  },
  avatarImg: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  avatarFallback: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 20,
    fontWeight: '800',
  },
  avatarActions: {
    flex: 1,
    gap: SP.xs,
  },
  avatarBtnRow: {
    flexDirection: 'row',
    gap: SP.sm,
    flexWrap: 'wrap',
  },
  smallBtn: {
    minHeight: MIN_TOUCH - 8,
    paddingHorizontal: SP.md,
    paddingVertical: 7,
    borderRadius: R.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  removeLink: {
    fontSize: 11,
    fontWeight: '600',
  },
  helperText: {
    ...TYPE.caption,
    marginTop: SP.xs,
    lineHeight: 16,
  },
  errorText: {
    ...TYPE.caption,
    fontWeight: '700',
    marginTop: SP.sm,
  },
});
