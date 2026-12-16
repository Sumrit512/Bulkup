import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';

export type LocationSource = 'gps' | 'manual' | 'default';

interface LocationContextType {
  latitude: number;
  longitude: number;
  addressName: string;
  locationSource: LocationSource;
  isLoading: boolean;
  errorMsg: string | null;
  refreshLocation: () => Promise<boolean>;
  setManualLocation: (lat: number, lng: number, name?: string) => void;
}

const DEFAULT_COORDS = {
  latitude: 28.6315,
  longitude: 77.2167,
  addressName: 'Connaught Place, Central Hub',
};

const GPS_TIMEOUT_MS = 12000;

function formatReverseAddress(reverse: Location.LocationGeocodedAddress[]): string {
  if (!reverse || reverse.length === 0) return 'Current Location';
  const first = reverse[0];
  const rawParts = [
    first.name || first.street,
    first.district || first.subregion || first.city,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  const uniqueParts: string[] = [];
  for (const part of rawParts) {
    if (!uniqueParts.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      uniqueParts.push(part);
    }
  }
  return uniqueParts.join(', ') || 'Current Location';
}

function withTimeout<T>(promise: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const LocationContext = createContext<LocationContextType>({
  latitude: DEFAULT_COORDS.latitude,
  longitude: DEFAULT_COORDS.longitude,
  addressName: DEFAULT_COORDS.addressName,
  locationSource: 'default',
  isLoading: true,
  errorMsg: null,
  refreshLocation: async () => false,
  setManualLocation: () => {},
});

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [coords, setCoords] = useState<{ latitude: number; longitude: number }>({
    latitude: DEFAULT_COORDS.latitude,
    longitude: DEFAULT_COORDS.longitude,
  });
  const [addressName, setAddressName] = useState<string>(DEFAULT_COORDS.addressName);
  const [locationSource, setLocationSource] = useState<LocationSource>('default');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const locationSourceRef = useRef<LocationSource>('default');
  const isFetchingRef = useRef<boolean>(false);
  const manualOverrideRef = useRef<boolean>(false);

  locationSourceRef.current = locationSource;

  const applyGpsCoords = useCallback(async (lat: number, lng: number, forceManualClear: boolean) => {
    if (!forceManualClear && manualOverrideRef.current) return;
    setCoords({ latitude: lat, longitude: lng });
    setLocationSource('gps');
    setErrorMsg(null);

    try {
      const reverse = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
      if (!forceManualClear && manualOverrideRef.current) return;
      setAddressName(formatReverseAddress(reverse));
    } catch {
      if (!forceManualClear && manualOverrideRef.current) return;
      setAddressName('Current Location');
    }
  }, []);

  const fetchLocation = useCallback(
    async (explicit = false): Promise<boolean> => {
      if (explicit) {
        manualOverrideRef.current = false;
      }
      if (isFetchingRef.current && !explicit) {
        return locationSourceRef.current === 'gps';
      }

      isFetchingRef.current = true;
      setIsLoading(true);
      setErrorMsg(null);
      let usedCachedFix = false;

      try {
        const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
        if (!servicesEnabled) {
          setErrorMsg('Device GPS / Location is turned off. Turn it on or set your area.');
          return false;
        }

        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setErrorMsg('Location permission denied. Allow access or set your area manually.');
          return false;
        }

        // Grab recent cached fix quickly so UI updates off fallback immediately while fresh GPS locks
        const lastKnown = await Location.getLastKnownPositionAsync({
          maxAge: 180_000,
          requiredAccuracy: 1000,
        }).catch(() => null);

        if (lastKnown?.coords) {
          usedCachedFix = true;
          await applyGpsCoords(lastKnown.coords.latitude, lastKnown.coords.longitude, explicit);
        }

        try {
          const fresh = await withTimeout(
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            }),
            GPS_TIMEOUT_MS,
            'GPS timeout'
          );

          await applyGpsCoords(fresh.coords.latitude, fresh.coords.longitude, explicit);
          return true;
        } catch (gpsErr: any) {
          if (usedCachedFix) {
            return true;
          }
          console.warn('[Location] Failed to fetch device location:', gpsErr?.message);
          setErrorMsg('Could not lock GPS signal. Check Location settings or set your area.');
          return false;
        }
      } catch (err: any) {
        console.warn('[Location] Location check failed:', err?.message);
        if (!usedCachedFix) {
          setErrorMsg('Unable to read GPS location. Using fallback until set manually.');
        }
        return usedCachedFix;
      } finally {
        isFetchingRef.current = false;
        setIsLoading(false);
      }
    },
    [applyGpsCoords]
  );

  useEffect(() => {
    void fetchLocation(false);
  }, [fetchLocation]);

  // If user denied permission or GPS was off initially, auto-retry once they return from settings
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && locationSourceRef.current === 'default') {
        void fetchLocation(false);
      }
    });
    return () => sub.remove();
  }, [fetchLocation]);

  const setManualLocation = useCallback((lat: number, lng: number, name?: string) => {
    manualOverrideRef.current = true;
    setCoords({ latitude: lat, longitude: lng });
    setAddressName(name?.trim() || 'Selected Location');
    setLocationSource('manual');
    setErrorMsg(null);
  }, []);

  const refreshLocation = useCallback(() => fetchLocation(true), [fetchLocation]);

  return (
    <LocationContext.Provider
      value={{
        latitude: coords.latitude,
        longitude: coords.longitude,
        addressName,
        locationSource,
        isLoading,
        errorMsg,
        refreshLocation,
        setManualLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocation = () => useContext(LocationContext);
