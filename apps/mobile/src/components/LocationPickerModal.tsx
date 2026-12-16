import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import * as Location from 'expo-location';
import { MIN_TOUCH, R, SP, TYPE } from '../theme/spacing';
import { Sheet, SheetInput, SheetLabel } from './Sheet';
import { useTheme } from '../context/ThemeContext';
import { useLocation } from '../context/LocationContext';

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  currentAddress: string;
  onSelectLocation: (lat: number, lng: number, addressName: string) => void;
  onUseCurrentGps: () => Promise<boolean>;
}

interface PopularHub {
  name: string;
  city: string;
  lat: number;
  lng: number;
}

const POPULAR_HUBS: PopularHub[] = [
  { name: 'Connaught Place, Central Hub', city: 'New Delhi', lat: 28.6315, lng: 77.2167 },
  { name: 'Indiranagar 100ft Road', city: 'Bengaluru', lat: 12.9784, lng: 77.6408 },
  { name: 'Koramangala 4th Block', city: 'Bengaluru', lat: 12.9352, lng: 77.6245 },
  { name: 'DLF Cyber City', city: 'Gurugram', lat: 28.495, lng: 77.0895 },
  { name: 'Sector 62, Electronic City', city: 'Noida', lat: 28.628, lng: 77.3649 },
  { name: 'Bandra West, Linking Rd', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { name: 'Powai Hiranandani', city: 'Mumbai', lat: 19.1176, lng: 72.906 },
  { name: 'Hitec City, Cyberabad', city: 'Hyderabad', lat: 17.4474, lng: 78.3762 },
];

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  visible,
  onClose,
  currentAddress,
  onSelectLocation,
  onUseCurrentGps,
}) => {
  const { colors } = useTheme();
  const { errorMsg: gpsError, isLoading: gpsBusy } = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setSearchError(null);
    }
  }, [visible]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;

    setIsSearching(true);
    setSearchError(null);

    try {
      const results = await Location.geocodeAsync(q);
      if (results && results.length > 0) {
        const topResult = results[0];
        onSelectLocation(topResult.latitude, topResult.longitude, q);
        setSearchQuery('');
        onClose();
      } else {
        setSearchError(`No coordinates found for "${q}". Try picking a popular hub below.`);
      }
    } catch {
      setSearchError('Could not geocode this location. Select a hub below or check network.');
    } finally {
      setIsSearching(false);
    }
  };

  const handlePickHub = (hub: PopularHub) => {
    setSearchError(null);
    onSelectLocation(hub.lat, hub.lng, `${hub.name}, ${hub.city}`);
    onClose();
  };

  const handleUseGps = async () => {
    setSearchError(null);
    setIsSearching(true);
    const ok = await onUseCurrentGps();
    setIsSearching(false);
    if (ok) {
      onClose();
    }
  };

  const busy = isSearching || gpsBusy;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Change Location"
      subtitle={`Current: ${currentAddress}`}
    >
      {/* GPS Quick Action */}
      <TouchableOpacity
        style={[styles.gpsButton, { backgroundColor: colors.sageSurface, borderColor: colors.sageBorder }]}
        onPress={handleUseGps}
        activeOpacity={0.8}
        disabled={busy}
      >
        <Text style={styles.gpsIcon}>🛰️</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.gpsTitle, { color: colors.textPrimary }]}>Use my real GPS location</Text>
          <Text style={[styles.gpsSubtitle, { color: colors.textSecondary }]}>
            {busy ? 'Detecting device coordinates...' : 'Auto-detect current device coordinates'}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator size="small" color={colors.accentText} />
        ) : (
          <Text style={[styles.gpsArrow, { color: colors.accentText }]}>→</Text>
        )}
      </TouchableOpacity>

      {gpsError ? (
        <Text style={[styles.errorText, { color: colors.status.declined }]}>{gpsError}</Text>
      ) : null}

      {/* Custom Search Input */}
      <SheetLabel>Or search any area</SheetLabel>
      <View style={styles.searchRow}>
        <SheetInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={(text) => {
            setSearchQuery(text);
            if (searchError) setSearchError(null);
          }}
          placeholder="e.g. Indiranagar, Sector 62, Powai..."
          returnKeyType="search"
          onSubmitEditing={handleSearch}
        />
        <TouchableOpacity
          style={[styles.searchBtn, { backgroundColor: colors.primaryAccent }]}
          onPress={handleSearch}
          activeOpacity={0.8}
          disabled={busy}
        >
          {isSearching ? (
            <ActivityIndicator size="small" color={colors.buttonText} />
          ) : (
            <Text style={[styles.searchBtnText, { color: colors.buttonText }]}>Set</Text>
          )}
        </TouchableOpacity>
      </View>

      {searchError ? (
        <Text style={[styles.errorText, { color: colors.status.declined }]}>{searchError}</Text>
      ) : null}

      {/* Popular Hubs */}
      <SheetLabel>Quick pick popular hubs</SheetLabel>
      {POPULAR_HUBS.map((hub) => (
        <TouchableOpacity
          key={`${hub.name}-${hub.city}`}
          style={[styles.hubItem, { backgroundColor: colors.surfaceLight, borderColor: colors.surfaceBorder }]}
          onPress={() => handlePickHub(hub)}
          activeOpacity={0.7}
        >
          <Text style={styles.hubPinText}>📍</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.hubName, { color: colors.textPrimary }]}>{hub.name}</Text>
            <Text style={[styles.hubCity, { color: colors.textMuted }]}>{hub.city}</Text>
          </View>
          <Text style={[styles.hubSelectText, { color: colors.accentText }]}>Select</Text>
        </TouchableOpacity>
      ))}
    </Sheet>
  );
};

const styles = StyleSheet.create({
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    padding: SP.md,
    borderWidth: 1,
    gap: SP.md,
  },
  gpsIcon: { fontSize: 20 },
  gpsTitle: { ...TYPE.body, fontWeight: '600' },
  gpsSubtitle: { ...TYPE.caption, marginTop: 2 },
  gpsArrow: { fontSize: 16, fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    gap: SP.sm,
    alignItems: 'center',
  },
  searchInput: { flex: 1 },
  searchBtn: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH + SP.lg,
    borderRadius: R.card,
    paddingHorizontal: SP.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: { fontWeight: '700', fontSize: 14 },
  errorText: { ...TYPE.caption, marginTop: SP.xs },
  hubItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    borderRadius: R.card,
    padding: SP.md,
    marginBottom: SP.sm,
    borderWidth: 1,
    gap: SP.md,
  },
  hubPinText: { fontSize: 16 },
  hubName: { ...TYPE.body, fontWeight: '600' },
  hubCity: { ...TYPE.caption, marginTop: 2 },
  hubSelectText: { ...TYPE.caption, fontWeight: '700' },
});
