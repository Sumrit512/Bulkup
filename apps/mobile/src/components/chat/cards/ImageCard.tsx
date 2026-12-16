import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ImagePayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { MIN_TOUCH, R, SP } from '../../../theme/spacing';
import { CardFooter, CardProps } from './CardShell';

interface ImageCardProps extends CardProps {
  onLongPress?: () => void;
}

export const ImageCard: React.FC<ImageCardProps> = ({ message, mine, onLongPress }) => {
  const { colors } = useTheme();
  const [viewerOpen, setViewerOpen] = useState(false);

  const p = (message.payload || { uri: '' }) as ImagePayload;
  const caption = (p.caption || '').trim();
  const ratio =
    p.width && p.height && p.width > 0 && p.height > 0
      ? Math.min(Math.max(p.width / p.height, 0.72), 1.8)
      : 1.25;

  return (
    <>
      <View
        style={[
          styles.card,
          {
            backgroundColor: mine ? colors.sageSurface : colors.surface,
            borderColor: mine ? colors.sageBorder : colors.surfaceBorder,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            if (p.uri) setViewerOpen(true);
          }}
          onLongPress={onLongPress}
          delayLongPress={300}
          accessibilityRole="button"
          accessibilityLabel={caption ? `Photo: ${caption}` : 'Photo, tap to view'}
        >
          {p.uri ? (
            <Image
              source={{ uri: p.uri }}
              style={[styles.image, { aspectRatio: ratio, backgroundColor: colors.surfaceLight }]}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.placeholder, { backgroundColor: colors.surfaceLight }]}>
              <Ionicons name="image-outline" size={28} color={colors.textMuted} />
            </View>
          )}
        </Pressable>

        {caption ? (
          <Text style={[styles.caption, { color: colors.textPrimary }]}>{caption}</Text>
        ) : null}

        <View style={styles.footerWrap}>
          <CardFooter message={message} mine={mine} />
        </View>
      </View>

      {p.uri ? (
        <Modal
          visible={viewerOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setViewerOpen(false)}
        >
          <View style={styles.viewerOverlay}>
            <TouchableOpacity
              onPress={() => setViewerOpen(false)}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close photo"
            >
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>

            <Image
              source={{ uri: p.uri }}
              style={styles.fullImage}
              resizeMode="contain"
            />

            {caption ? (
              <View style={styles.viewerCaptionWrap}>
                <Text style={styles.viewerCaption}>{caption}</Text>
              </View>
            ) : null}
          </View>
        </Modal>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    width: 260,
    maxWidth: '100%',
    borderRadius: R.lg,
    borderWidth: 1,
    padding: SP.xs + 2,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    borderRadius: R.card,
  },
  placeholder: {
    width: '100%',
    height: 160,
    borderRadius: R.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: SP.xs + 2,
    paddingTop: SP.sm,
  },
  footerWrap: {
    paddingHorizontal: SP.xs + 2,
    paddingTop: SP.xs,
    paddingBottom: 2,
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SP.lg,
  },
  closeBtn: {
    position: 'absolute',
    top: 48,
    right: SP.lg,
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  fullImage: {
    width: '100%',
    height: '78%',
  },
  viewerCaptionWrap: {
    position: 'absolute',
    bottom: 40,
    left: SP.lg,
    right: SP.lg,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: R.card,
    paddingHorizontal: SP.md,
    paddingVertical: SP.sm,
  },
  viewerCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
  },
});
