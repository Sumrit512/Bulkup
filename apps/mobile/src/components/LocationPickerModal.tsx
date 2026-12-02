import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform as RNPlatform,
} from 'react-native';
import * as Location from 'expo-location';
import { RADIUS, SPACING } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  currentAddress: string;
  onSelectLocation: (lat: number, lng: number, addressName: string) => void;
  onUseCurrentGps: () => Promise<void>;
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
  const { colors, isDark } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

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
    } catch (err: any) {
      setSearchError('Could not geocode this location. Select a hub below or check network.');
    } finally {
      setIsSearching(false);
    }
  };

  const handlePickHub = (hub: PopularHub) => {
    onSelectLocation(hub.lat, hub.lng, `${hub.name}, ${hub.city}`);
    onClose();
  };

  const handleUseGps = async () => {
    setIsSearching(true);
    await onUseCurrentGps();
    setIsSearching(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={RNPlatform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.surfaceBorder,
            },
          ]}
        >
          <View style={[styles.handleBar, { backgroundColor: colors.surfaceBorder }]} />

          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>Change Location</Text>
              <Text
                style={[styles.currentLocText, { color: colors.primaryAccent }]}
                numberOfLines={1}
              >
                Current: {currentAddress}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceLight }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* GPS Quick Action */}
          <TouchableOpacity
            style={[
              styles.gpsButton,
              {
                backgroundColor: colors.sageSurface,
                borderColor: colors.sageBorder,
              },
            ]}
            onPress={handleUseGps}
            activeOpacity={0.8}
            disabled={isSearching}
          >
            <Text style={styles.gpsIcon}>🛰️</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.gpsTitle, { color: colors.textPrimary }]}>
                Use My Real GPS Location
              </Text>
              <Text style={[styles.gpsSubtitle, { color: colors.textSecondary }]}>
                Auto-detect current device coordinates
              </Text>
            </View>
            <Text style={[styles.gpsArrow, { color: colors.primaryAccent }]}>→</Text>
          </TouchableOpacity>

          {/* Custom Search Input */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            OR SEARCH ANY AREA
          </Text>
          <View style={styles.searchRow}>
            <TextInput
              style={[
                styles.searchInput,
                {
                  backgroundColor: colors.surfaceLight,
                  color: colors.textPrimary,
                  borderColor: colors.surfaceBorder,
                },
              ]}
              value={searchQuery}
              onChangeText={(text) => {
                setSearchQuery(text);
                if (searchError) setSearchError(null);
              }}
              placeholder="e.g. Indiranagar, Sector 62, Powai..."
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              onSubmitEditing={handleSearch}
            />
            <TouchableOpacity
              style={[
                styles.searchBtn,
                { backgroundColor: colors.primaryAccent },
              ]}
              onPress={handleSearch}
              activeOpacity={0.8}
              disabled={isSearching}
            >
              {isSearching ? (
                <ActivityIndicator size="small" color={colors.buttonText} />
              ) : (
                <Text style={[styles.searchBtnText, { color: colors.buttonText }]}>Set</Text>
              )}
            </TouchableOpacity>
          </View>

          {searchError ? <Text style={styles.errorText}>{searchError}</Text> : null}

          {/* Popular Hubs */}
          <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
            QUICK PICK POPULAR HUBS
          </Text>
          <ScrollView style={styles.hubsList} showsVerticalScrollIndicator={false}>
            {POPULAR_HUBS.map((hub) => (
              <TouchableOpacity
                key={`${hub.name}-${hub.city}`}
                style={[
                  styles.hubItem,
                  { backgroundColor: colors.surfaceLight },
                ]}
                onPress={() => handlePickHub(hub)}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.hubPinCircle,
                    {
                      backgroundColor: isDark
                        ? 'rgba(255, 255, 255, 0.05)'
                        : 'rgba(0, 0, 0, 0.05)',
                    },
                  ]}
                >
                  <Text style={styles.hubPinText}>📍</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.hubName, { color: colors.textPrimary }]}>{hub.name}</Text>
                  <Text style={[styles.hubCity, { color: colors.textMuted }]}>{hub.city}</Text>
                </View>
                <Text style={[styles.hubSelectText, { color: colors.primaryAccent }]}>Select</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xl,
    maxHeight: '85%',
    borderWidth: 1,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginVertical: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  currentLocText: {
    fontSize: 11,
    marginTop: 2,
    maxWidth: 260,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    gap: 12,
    marginVertical: 8,
  },
  gpsIcon: {
    fontSize: 20,
  },
  gpsTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  gpsSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  gpsArrow: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 13,
  },
  searchBtn: {
    borderRadius: RADIUS.md,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: {
    fontWeight: '800',
    fontSize: 13,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 11,
    marginTop: 4,
  },
  hubsList: {
    maxHeight: 260,
    marginTop: 4,
  },
  hubItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADIUS.md,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 10,
  },
  hubPinCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubPinText: {
    fontSize: 14,
  },
  hubName: {
    fontSize: 13,
    fontWeight: '600',
  },
  hubCity: {
    fontSize: 11,
    marginTop: 2,
  },
  hubSelectText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
