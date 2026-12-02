import React, { createContext, useContext, useState, useEffect } from 'react';
import * as Location from 'expo-location';

interface LocationContextType {
  latitude: number;
  longitude: number;
  addressName: string;
  isLoading: boolean;
  errorMsg: string | null;
  refreshLocation: () => Promise<void>;
  setManualLocation: (lat: number, lng: number, name?: string) => void;
}

// Default to a lively urban hub (Connaught Place, New Delhi / Bangalore)
const DEFAULT_COORDS = {
  latitude: 28.6315,
  longitude: 77.2167,
  addressName: 'Connaught Place, Central Hub',
};

const LocationContext = createContext<LocationContextType>({
  latitude: DEFAULT_COORDS.latitude,
  longitude: DEFAULT_COORDS.longitude,
  addressName: DEFAULT_COORDS.addressName,
  isLoading: true,
  errorMsg: null,
  refreshLocation: async () => {},
  setManualLocation: () => {},
});

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [coords, setCoords] = useState<{ latitude: number; longitude: number }>({
    latitude: DEFAULT_COORDS.latitude,
    longitude: DEFAULT_COORDS.longitude,
  });
  const [addressName, setAddressName] = useState<string>(DEFAULT_COORDS.addressName);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchLocation = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Location permission was denied. Using demo coordinates.');
        setIsLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setCoords({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });

      // Try reverse geocode to get friendly street / area name
      try {
        const reverse = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
        if (reverse.length > 0) {
          const first = reverse[0];
          const name = [first.name || first.street, first.subregion || first.city]
            .filter(Boolean)
            .join(', ');
          setAddressName(name || 'Current Location');
        }
      } catch {
        setAddressName('Current Location');
      }
    } catch (err: any) {
      console.warn('[Location] Failed to fetch device location:', err.message);
      setErrorMsg('Using default location.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLocation();
  }, []);

  const setManualLocation = (lat: number, lng: number, name?: string) => {
    setCoords({ latitude: lat, longitude: lng });
    if (name) setAddressName(name);
  };

  return (
    <LocationContext.Provider
      value={{
        latitude: coords.latitude,
        longitude: coords.longitude,
        addressName,
        isLoading,
        errorMsg,
        refreshLocation: fetchLocation,
        setManualLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocation = () => useContext(LocationContext);
