import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform as RNPlatform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../context/ThemeContext';
import { useLocation } from '../../context/LocationContext';
import { MIN_TOUCH, SP } from '../../theme/spacing';
import { PrimaryButton, SheetInput, SheetLabel } from '../Sheet';
import type { SendInput } from '../../hooks/useChat';
import { CHAT_LIMITS } from '@bulkup/shared';
import { SheetModal } from './SheetModal';

type Step = 'grid' | 'location' | 'upi' | 'photo';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  visible: boolean;
  onClose: () => void;
  onSend: (input: SendInput) => void;
  /** Opens the shared cart editor (the only place items are managed). */
  onOpenCart: () => void;
  /** Which step to open on (used by the action chips). */
  initialStep?: 'grid' | 'location' | 'upi' | 'photo';
  myName: string;
  myUpiId?: string;
}

const TILES: Array<{ id: string; icon: IconName; label: string; disabled?: boolean }> = [
  { id: 'items', icon: 'cart-outline', label: 'Add items' },
  { id: 'location', icon: 'location-outline', label: 'Drop location' },
  { id: 'upi', icon: 'card-outline', label: 'Share UPI' },
  { id: 'split', icon: 'calculator-outline', label: 'Split bill' },
  { id: 'ordered', icon: 'bag-check-outline', label: 'Order placed' },
  { id: 'photo', icon: 'image-outline', label: 'Photo' },
];

export const ShareSheet: React.FC<Props> = ({ visible, onClose, onSend, onOpenCart, initialStep, myName, myUpiId }) => {
  const { colors } = useTheme();
  const loc = useLocation();
  const [step, setStep] = useState<Step>('grid');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [upiId, setUpiId] = useState(myUpiId || '');
  const [selectedPhoto, setSelectedPhoto] = useState<{ uri: string; width?: number; height?: number } | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);

  useEffect(() => {
    if (visible) {
      setStep(initialStep && initialStep !== 'grid' ? initialStep : 'grid');
      setLabel(initialStep === 'location' ? loc.addressName || '' : '');
      setAmount('');
      setUpiId(myUpiId || '');
      setSelectedPhoto(null);
      setPhotoCaption('');
      setPhotoError(null);
      setPickingPhoto(false);
    }
  }, [visible, myUpiId, initialStep]);

  const amountNum = parseFloat(amount);
  const upiValid = /^[\w.\-]{2,64}@[\w.\-]{2,64}$/.test(upiId.trim());

  const post = (input: SendInput) => {
    onSend(input);
    onClose();
  };

  const onTile = (id: string) => {
    if (id === 'items') {
      // one place to manage items: the shared cart editor
      onClose();
      onOpenCart();
    } else if (id === 'location' || id === 'upi' || id === 'photo') {
      if (id === 'location') setLabel(loc.addressName || '');
      setPhotoError(null);
      setStep(id);
    } else if (id === 'split') {
      post({ type: 'split' });
    } else if (id === 'ordered') {
      post({ type: 'status', payload: { stage: 'ordered', text: 'Order placed' } });
    }
  };

  const toDataUri = async (asset: ImagePicker.ImagePickerAsset): Promise<string | null> => {
    if (asset.base64) {
      const rawMime = asset.mimeType && /^image\/(jpeg|jpg|png|webp)$/i.test(asset.mimeType) ? asset.mimeType : 'image/jpeg';
      return `data:${rawMime};base64,${asset.base64}`;
    }
    if (asset.uri?.startsWith('data:image/')) {
      return asset.uri;
    }
    if (RNPlatform.OS === 'web' && asset.uri && typeof FileReader !== 'undefined') {
      const blob = await fetch(asset.uri).then((r) => r.blob());
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image'));
        reader.readAsDataURL(blob);
      });
    }
    return null;
  };

  const pickPhoto = async (source: 'library' | 'camera') => {
    setPhotoError(null);
    setPickingPhoto(true);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permission needed', 'Allow camera access to take a photo for chat.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permission needed', 'Allow photo library access to pick a photo for chat.');
          return;
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.3,
        base64: true,
      };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const dataUri = await toDataUri(asset);
      if (!dataUri || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUri)) {
        setPhotoError('Unsupported image format. Please choose a JPEG, PNG, or WebP photo.');
        return;
      }
      if (dataUri.length > CHAT_LIMITS.maxImageDataLength) {
        setPhotoError('This photo is too large (max ~2 MB). Try choosing a smaller image.');
        return;
      }
      setSelectedPhoto({
        uri: dataUri,
        width: asset.width,
        height: asset.height,
      });
    } catch (err: any) {
      setPhotoError(err?.message || 'Could not pick image.');
    } finally {
      setPickingPhoto(false);
    }
  };

  const inputRefs = useRef<Record<string, TextInput | null>>({});
  const focusNext = (key: string) => inputRefs.current[key]?.focus();

  const footer =
    step === 'location' ? (
      <PrimaryButton
        label="Send location"
        disabled={!label.trim()}
        onPress={() => post({ type: 'location', payload: { label: label.trim(), lat: loc.latitude, lng: loc.longitude } })}
      />
    ) : step === 'upi' ? (
      <PrimaryButton
        label="Send payment request"
        disabled={!(amountNum > 0) || !upiValid}
        onPress={() => post({ type: 'upi', payload: { amount: amountNum, upiId: upiId.trim(), payeeName: myName } })}
      />
    ) : step === 'photo' && selectedPhoto ? (
      <PrimaryButton
        label="Send photo"
        onPress={() => {
          const cap = photoCaption.trim();
          post({
            type: 'image',
            text: cap || 'Photo',
            payload: {
              uri: selectedPhoto.uri,
              ...(selectedPhoto.width ? { width: selectedPhoto.width } : {}),
              ...(selectedPhoto.height ? { height: selectedPhoto.height } : {}),
              ...(cap ? { caption: cap } : {}),
            },
          });
        }}
      />
    ) : undefined;

  const title =
    step === 'grid'
      ? 'Share'
      : step === 'location'
      ? 'Drop location'
      : step === 'upi'
      ? 'Share UPI'
      : 'Send photo';

  return (
    <SheetModal visible={visible} onClose={onClose} footer={footer}>
          <View style={styles.titleRow}>
            {step !== 'grid' ? (
              <TouchableOpacity onPress={() => setStep('grid')} style={styles.back} accessibilityLabel="Back to share options">
                <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            ) : null}
            <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
          </View>

          {step === 'grid' && (
            <View style={styles.grid}>
              {TILES.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tileWrap, t.disabled && { opacity: 0.45 }]}
                  disabled={t.disabled}
                  onPress={() => onTile(t.id)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !!t.disabled }}
                >
                  <View style={[styles.tile, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}>
                    <Ionicons name={t.icon} size={26} color={colors.accentText} />
                  </View>
                  <Text style={[styles.tileLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {step === 'location' && (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              <SheetLabel first>Where should it be dropped?</SheetLabel>
              <SheetInput
                returnKeyType="done"
                placeholder="Tower B, Flat 402"
                value={label}
                maxLength={CHAT_LIMITS.maxLabelLength}
                onChangeText={setLabel}
              />
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                Uses your current location: {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
              </Text>
            </ScrollView>
          )}

          {step === 'photo' && (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              {pickingPhoto ? (
                <View style={styles.photoLoading}>
                  <ActivityIndicator size="small" color={colors.accentText} />
                  <Text style={[styles.hint, { color: colors.textSecondary }]}>Preparing photo...</Text>
                </View>
              ) : selectedPhoto ? (
                <View>
                  <Image
                    source={{ uri: selectedPhoto.uri }}
                    style={[styles.photoPreview, { backgroundColor: colors.surfaceLight }]}
                    resizeMode="cover"
                  />
                  <View style={styles.photoActionsRow}>
                    <TouchableOpacity
                      style={[styles.photoActionPill, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}
                      onPress={() => void pickPhoto('library')}
                    >
                      <Text style={[styles.photoActionText, { color: colors.accentText }]}>Change photo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.photoActionPill, { borderColor: colors.surfaceBorder }]}
                      onPress={() => {
                        setSelectedPhoto(null);
                        setPhotoCaption('');
                      }}
                    >
                      <Text style={[styles.photoActionText, { color: colors.textSecondary }]}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                  <SheetLabel>Caption (optional)</SheetLabel>
                  <SheetInput
                    value={photoCaption}
                    onChangeText={setPhotoCaption}
                    placeholder="Add a note about this photo..."
                    maxLength={CHAT_LIMITS.maxCaptionLength}
                    returnKeyType="done"
                  />
                </View>
              ) : (
                <View style={styles.photoPickList}>
                  <TouchableOpacity
                    style={[styles.photoPickRow, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
                    onPress={() => void pickPhoto('library')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <View style={[styles.photoPickIcon, { backgroundColor: colors.sageSurface }]}>
                      <Ionicons name="images-outline" size={22} color={colors.accentText} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.photoPickTitle, { color: colors.textPrimary }]}>Choose from gallery</Text>
                      <Text style={[styles.photoPickSub, { color: colors.textMuted }]}>Upload screenshots or cart photos</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.photoPickRow, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
                    onPress={() => void pickPhoto('camera')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <View style={[styles.photoPickIcon, { backgroundColor: colors.sageSurface }]}>
                      <Ionicons name="camera-outline" size={22} color={colors.accentText} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.photoPickTitle, { color: colors.textPrimary }]}>Take a photo</Text>
                      <Text style={[styles.photoPickSub, { color: colors.textMuted }]}>Capture with your device camera</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              )}

              {photoError ? (
                <Text style={[styles.photoErr, { color: colors.status.declined }]}>{photoError}</Text>
              ) : null}
            </ScrollView>
          )}

          {step === 'upi' && (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.form} contentContainerStyle={{ paddingBottom: SP.lg }}>
              <SheetLabel first>Amount (₹)</SheetLabel>
              <SheetInput ref={(el) => { inputRefs.current.amt = el; }} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => focusNext('upi')} placeholder="0" keyboardType="decimal-pad" value={amount} maxLength={8} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} />
              <SheetLabel>Your UPI id</SheetLabel>
              <SheetInput ref={(el) => { inputRefs.current.upi = el; }} returnKeyType="done" placeholder="name@bank" autoCapitalize="none" autoCorrect={false} value={upiId} onChangeText={setUpiId} />
            </ScrollView>
          )}
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, marginLeft: -SP.sm, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: SP.sm },
  tileWrap: { width: '33.33%', alignItems: 'center', paddingVertical: SP.md, minHeight: MIN_TOUCH },
  tile: { width: 60, height: 60, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 12, marginTop: 8, fontWeight: '500' },
  form: { marginTop: SP.sm, flexGrow: 0, flexShrink: 1 },
  hint: { fontSize: 12, marginVertical: SP.sm },
  photoLoading: { alignItems: 'center', paddingVertical: SP.xl, gap: SP.xs },
  photoPickList: { gap: SP.sm, paddingTop: SP.xs },
  photoPickRow: { flexDirection: 'row', alignItems: 'center', gap: SP.md, padding: SP.md, borderRadius: 12, borderWidth: 1, minHeight: MIN_TOUCH },
  photoPickIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  photoPickTitle: { fontSize: 15, fontWeight: '600' },
  photoPickSub: { fontSize: 12, marginTop: 2 },
  photoPreview: { width: '100%', height: 190, borderRadius: 12 },
  photoActionsRow: { flexDirection: 'row', gap: SP.sm, marginTop: SP.sm },
  photoActionPill: { paddingHorizontal: SP.md, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  photoActionText: { fontSize: 12, fontWeight: '600' },
  photoErr: { fontSize: 13, marginTop: SP.sm },
});
