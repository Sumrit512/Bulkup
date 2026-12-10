import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LocationPayload } from '@bulkup/shared';
import { useTheme } from '../../../context/ThemeContext';
import { useLocation } from '../../../context/LocationContext';
import { MIN_TOUCH, R } from '../../../theme/spacing';
import { CardProps, CardShell } from './CardShell';
import { MapThumb } from './MapThumb';
import { distanceMeters, formatDistance, openMap } from '../utils';

export const LocationCard: React.FC<CardProps> = ({ message, mine }) => {
  const { colors } = useTheme();
  const loc = useLocation();
  const p = (message.payload || { label: '', lat: 0, lng: 0 }) as LocationPayload;
  const dist = formatDistance(distanceMeters({ lat: loc.latitude, lng: loc.longitude }, p));
  return (
    <CardShell message={message} mine={mine} label="DROP-OFF POINT">
      <MapThumb />
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
        {p.label}
      </Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>{dist}</Text>
      <TouchableOpacity
        onPress={() => openMap(p.lat, p.lng, p.label)}
        style={[styles.btn, { borderColor: colors.primaryAccent }]}
        accessibilityRole="button"
      >
        <Text style={[styles.btnText, { color: colors.accentText }]}>Open map</Text>
      </TouchableOpacity>
    </CardShell>
  );
};

const styles = StyleSheet.create({
  title: { fontSize: 15, fontWeight: '600' },
  sub: { fontSize: 12 },
  btn: { minHeight: MIN_TOUCH, borderWidth: 1.5, borderRadius: R.lg, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '600' },
});
