import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../context/ThemeContext';

/** Schematic map drawn with Views only (no network, no map SDK). */
export const MapThumb: React.FC<{ height?: number }> = ({ height = 96 }) => {
  const { colors } = useTheme();
  const road = { backgroundColor: colors.surfaceBorder };
  return (
    <View style={[styles.box, { height, backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}>
      <View style={[styles.h, road, { top: '28%' }]} />
      <View style={[styles.h, road, { top: '68%', height: 5 }]} />
      <View style={[styles.v, road, { left: '24%' }]} />
      <View style={[styles.v, road, { left: '70%', width: 5 }]} />
      <View style={[styles.diag, road]} />
      <View style={[styles.ring, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]} />
      <View style={styles.pin}>
        <Ionicons name="location" size={30} color={colors.accentText} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  h: { position: 'absolute', left: 0, right: 0, height: 3 },
  v: { position: 'absolute', top: 0, bottom: 0, width: 3 },
  diag: { position: 'absolute', left: -20, right: -20, top: '48%', height: 3, transform: [{ rotate: '-18deg' }] },
  ring: { position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -26, width: 52, height: 52, borderRadius: 26, borderWidth: 1 },
  pin: { position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -26, height: 52, justifyContent: 'center' },
});
