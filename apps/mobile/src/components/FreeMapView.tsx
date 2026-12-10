import React, { useMemo } from 'react';
import { View, StyleSheet, Platform as RNPlatform, Text } from 'react-native';
import { Ping, PLATFORMS } from '@bulkup/shared';
import { RADIUS } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

let NativeWebView: any = null;
if (RNPlatform.OS !== 'web') {
  try {
    const mod = require('react-native-webview');
    NativeWebView = mod.WebView || mod.default || mod;
  } catch (err) {
    console.warn('[FreeMapView] Failed to load react-native-webview:', err);
  }
}

interface FreeMapViewProps {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  pings: Ping[];
  onSelectPing?: (ping: Ping) => void;
}

export const FreeMapView: React.FC<FreeMapViewProps> = ({
  latitude,
  longitude,
  radiusMeters,
  pings,
  onSelectPing,
}) => {
  const { colors, isDark } = useTheme();

  // Determine best zoom level for the search radius
  const zoomLevel = useMemo(() => {
    if (radiusMeters <= 50) return 18;
    if (radiusMeters <= 150) return 17;
    if (radiusMeters <= 400) return 16;
    if (radiusMeters <= 800) return 15;
    return 14;
  }, [radiusMeters]);

  const pingsJson = useMemo(() => {
    return JSON.stringify(
      pings.map((p) => {
        const meta = PLATFORMS[p.platform] || PLATFORMS.blinkit;
        return {
          id: p.id,
          name: p.userName,
          platform: p.platform,
          platformName: meta.name,
          lat: p.location.coordinates[1],
          lng: p.location.coordinates[0],
          cartAmount: p.currentCartAmount || 0,
          shortage: p.cartShortageAmount || 0,
          dist: p.distanceMeters || 0,
        };
      })
    );
  }, [pings]);

  // Leaflet HTML using CartoDB Dark Matter / Positron tiles (100% free OSM tiles, no API keys)
  const leafletHtml = useMemo(() => {
    const tileUrl = isDark
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    const bgMap = colors.background;
    const popupBg = colors.surface;
    const popupText = colors.textPrimary;
    const popupBorder = colors.surfaceBorder;
    const popupSubtext = colors.textSecondary;
    const accent = colors.primaryAccent;
    const accentText = colors.accentText;
    const btnText = colors.buttonText;
    const circleFill = colors.primaryAccent;

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
          <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
          <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
          <style>
            * { box-sizing: border-box; }
            html, body, #map {
              width: 100%;
              height: 100%;
              margin: 0;
              padding: 0;
              background: ${bgMap};
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            }
            .leaflet-container {
              background: ${bgMap} !important;
            }
            /* User center neon pulsing dot */
            .user-marker {
              position: relative;
              width: 22px;
              height: 22px;
            }
            .user-pulse {
              position: absolute;
              width: 22px;
              height: 22px;
              border-radius: 50%;
              background: ${colors.accentGlow};
              animation: pulse 2s infinite ease-out;
            }
            .user-dot {
              position: absolute;
              top: 4px;
              left: 4px;
              width: 14px;
              height: 14px;
              border-radius: 50%;
              background: ${accent};
              border: 2.5px solid #FFFFFF;
              box-shadow: 0 0 10px ${accent};
            }
            @keyframes pulse {
              0% { transform: scale(0.6); opacity: 1; }
              100% { transform: scale(1.8); opacity: 0; }
            }
            /* Cart-pooler map pin */
            .cart-pin {
              width: 32px;
              height: 32px;
              border-radius: 16px;
              border: 2px solid #FFFFFF;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 13px;
              font-weight: 800;
              box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
              cursor: pointer;
              transition: transform 0.2s;
            }
            .cart-pin:hover {
              transform: scale(1.15);
            }
            /* Popup stone theme */
            .leaflet-popup-content-wrapper {
              background: ${popupBg} !important;
              color: ${popupText} !important;
              border-radius: 14px !important;
              border: 1px solid ${popupBorder} !important;
              box-shadow: 0 10px 25px rgba(0,0,0,0.3) !important;
              padding: 4px;
            }
            .leaflet-popup-tip {
              background: ${popupBg} !important;
            }
            .popup-card {
              padding: 6px 4px;
            }
            .popup-header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              margin-bottom: 4px;
            }
            .popup-name {
              font-size: 14px;
              font-weight: 800;
              color: ${popupText};
            }
            .popup-badge {
              font-size: 10px;
              font-weight: 800;
              padding: 2px 8px;
              border-radius: 12px;
            }
            .popup-info {
              font-size: 12px;
              color: ${popupSubtext};
              margin: 4px 0 8px 0;
            }
            .popup-btn {
              display: block;
              width: 100%;
              text-align: center;
              background: ${accent};
              color: ${btnText};
              font-weight: 800;
              font-size: 11px;
              padding: 7px 10px;
              border-radius: 8px;
              border: none;
              cursor: pointer;
            }
            /* Leaflet control styling */
            .leaflet-control-zoom a {
              background: ${popupBg} !important;
              color: ${accentText} !important;
              border: 1px solid ${popupBorder} !important;
            }
          </style>
        </head>
        <body>
          <div id="map"></div>
          <script>
            try {
              const userLat = ${latitude};
              const userLng = ${longitude};
              const radius = ${radiusMeters};
              const pingsList = ${pingsJson};

              // Initialize Leaflet map
              const map = L.map('map', {
                zoomControl: true,
                attributionControl: false
              }).setView([userLat, userLng], ${zoomLevel});

              // High-performance free tiles (CartoDB OSM)
              L.tileLayer('${tileUrl}', {
                maxZoom: 19,
                subdomains: 'abcd'
              }).addTo(map);

              // 1. User Location pulsing dot
              const userIcon = L.divIcon({
                className: 'custom-user-icon',
                html: '<div class="user-marker"><div class="user-pulse"></div><div class="user-dot"></div></div>',
                iconSize: [22, 22],
                iconAnchor: [11, 11]
              });
              L.marker([userLat, userLng], { icon: userIcon }).addTo(map);

              // 2. Glowing search radius circle
              L.circle([userLat, userLng], {
                radius: radius,
                color: '${accent}',
                fillColor: '${circleFill}',
                fillOpacity: 0.14,
                weight: 2,
                dashArray: '5, 5'
              }).addTo(map);

              // 3. Render active nearby pings (monocolor theme styling)
              pingsList.forEach(function(item) {
                var pinHtml = '<div class="cart-pin" style="background:${accent}; color:${btnText}; border: 2px solid #FFFFFF;">' +
                  item.platform[0].toUpperCase() +
                  '</div>';

                var icon = L.divIcon({
                  className: 'custom-cart-icon',
                  html: pinHtml,
                  iconSize: [32, 32],
                  iconAnchor: [16, 16]
                });

                var popupContent = '<div class="popup-card">' +
                  '<div class="popup-header">' +
                    '<span class="popup-name">' + item.name + '</span>' +
                    '<span class="popup-badge" style="background:${colors.sageSurface}; color:${accentText}; border:1px solid ${colors.sageBorder};">' + item.platformName + '</span>' +
                  '</div>' +
                  '<div class="popup-info">' +
                    (item.cartAmount > 0 ? 'Cart value: ₹' + item.cartAmount : (item.shortage > 0 ? 'Short of ₹' + item.shortage + ' for free delivery' : 'Ready to combine order')) +
                  '</div>' +
                  '<button class="popup-btn" onclick="selectPing(\\'' + item.id + '\\')">Combine Cart ➤</button>' +
                '</div>';

                var marker = L.marker([item.lat, item.lng], { icon: icon }).addTo(map);
                marker.bindPopup(popupContent);

                marker.on('click', function() {
                  selectPing(item.id);
                });
              });

              // Bridge message back to React Native
              function selectPing(id) {
                if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SELECT_PING', pingId: id }));
                }
              }
            } catch (err) {
              console.error('Leaflet init error:', err);
            }
          </script>
        </body>
      </html>
    `;
  }, [latitude, longitude, radiusMeters, zoomLevel, pingsJson, isDark, colors]);

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'SELECT_PING' && onSelectPing) {
        const found = pings.find((p) => p.id === data.pingId);
        if (found) {
          onSelectPing(found);
        }
      }
    } catch {
      // Ignore non-json messages
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          borderColor: colors.sageBorder,
          backgroundColor: colors.background,
        },
      ]}
    >
      {RNPlatform.OS === 'web' ? (
        // Web: Direct iframe rendering the interactive Leaflet map
        // @ts-ignore
        <iframe
          srcDoc={leafletHtml}
          style={{ width: '100%', height: 320, border: 'none', borderRadius: RADIUS.lg }}
          title="Free OpenStreetMap"
        />
      ) : NativeWebView ? (
        // Mobile (Android & iOS): Full interactive Leaflet map inside native WebView
        <NativeWebView
          originWhitelist={['*']}
          source={{ html: leafletHtml }}
          style={[styles.webView, { backgroundColor: colors.background }]}
          onMessage={handleMessage}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
          nestedScrollEnabled={false}
          scalesPageToFit={true}
          androidLayerType="hardware"
        />
      ) : (
        <View style={[styles.fallbackCard, { backgroundColor: colors.surface }]}>
          <Text style={[styles.fallbackTitle, { color: colors.accentText }]}>🗺️ OpenStreetMap Active</Text>
          <Text style={[styles.fallbackSubtitle, { color: colors.textSecondary }]}>
            Radius: {radiusMeters}m • {pings.length} carts in zone
          </Text>
        </View>
      )}

      {/* Map Footer Bar with live count */}
      <View
        style={[
          styles.footerBadge,
          {
            backgroundColor: colors.surface,
            borderColor: colors.surfaceBorder,
          },
        ]}
      >
        <View style={[styles.footerDot, { backgroundColor: colors.primaryAccent }]} />
        <Text style={[styles.footerText, { color: colors.textPrimary }]}>
          {pings.length} order pins plotted • {radiusMeters}m radius
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 10,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  webView: {
    width: '100%',
    height: 320,
  },
  fallbackCard: {
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fallbackTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  fallbackSubtitle: {
    fontSize: 12,
    marginTop: 4,
  },
  footerBadge: {
    position: 'absolute',
    bottom: 8,
    left: 12,
    right: 12,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
  },
  footerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
