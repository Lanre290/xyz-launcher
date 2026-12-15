import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { SystemControlState } from '../native/systemBridge';
import { hapticLight } from '../animations/springs';

export interface ControlCentreConnectivityPageProps {
  state: SystemControlState;
  onAirplane: () => void;
  onInternet: () => void;
  onBluetooth: () => void;
  onHotspot: () => void;
  onLocation: () => void;
  onNfc: () => void;
  onCast: () => void;
  onSettings: () => void;
}

interface ConnItem {
  id: string;
  label: string;
  status: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  activeBg: string;
  onPress: () => void;
}

export const ControlCentreConnectivityPage: React.FC<ControlCentreConnectivityPageProps> =
  React.memo(
    ({
      state,
      onAirplane,
      onInternet,
      onBluetooth,
      onHotspot,
      onLocation,
      onNfc,
      onCast,
      onSettings,
    }) => {
      const { width: windowWidth } = useWindowDimensions();
      const isTablet = windowWidth >= 600;
      const items: ConnItem[] = [
        {
          id: 'airplane',
          label: 'Airplane Mode',
          status: state.airplaneMode ? 'On' : 'Off',
          icon: 'airplane',
          active: state.airplaneMode,
          activeBg: '#FF9F0A',
          onPress: onAirplane,
        },
        {
          id: 'cellular',
          label: 'Mobile Data',
          status: state.cellularConnected ? 'Connected' : 'Off',
          icon: 'cellular',
          active: state.cellularConnected,
          activeBg: '#30D158',
          onPress: onInternet,
        },
        {
          id: 'wifi',
          label: 'Wi-Fi',
          status: state.wifiConnected
            ? 'Connected'
            : state.wifiEnabled
              ? 'On'
              : 'Off',
          icon: 'wifi',
          active: state.wifiEnabled || state.wifiConnected,
          activeBg: '#0A84FF',
          onPress: onInternet,
        },
        {
          id: 'bluetooth',
          label: 'Bluetooth',
          status: state.bluetoothEnabled ? 'On' : 'Off',
          icon: 'bluetooth',
          active: state.bluetoothEnabled,
          activeBg: '#0A84FF',
          onPress: onBluetooth,
        },
        {
          id: 'hotspot',
          label: 'Hotspot',
          status: 'Settings',
          icon: 'wifi-outline',
          active: false,
          activeBg: '#30D158',
          onPress: onHotspot,
        },
        {
          id: 'location',
          label: 'Location',
          status: state.locationEnabled ? 'On' : 'Off',
          icon: 'location',
          active: state.locationEnabled,
          activeBg: '#0A84FF',
          onPress: onLocation,
        },
        {
          id: 'nfc',
          label: 'NFC',
          status: state.nfcEnabled ? 'On' : 'Off',
          icon: 'card-outline',
          active: state.nfcEnabled,
          activeBg: '#0A84FF',
          onPress: onNfc,
        },
        {
          id: 'cast',
          label: 'Smart View',
          status: 'Cast screen',
          icon: 'tv-outline',
          active: false,
          activeBg: '#5E5CE6',
          onPress: onCast,
        },
      ];

      const rows: ConnItem[][] = [];
      for (let i = 0; i < items.length; i += 2) {
        rows.push(items.slice(i, i + 2));
      }

      return (
        <View
          style={[
            styles.pageCenter,
            isTablet && styles.pageTopTablet,
          ]}
        >
          <Text style={styles.sectionTitle}>Connectivity</Text>
          <View style={styles.grid}>
            {rows.map((pair, idx) => (
              <View key={`conn-page-row-${idx}`} style={styles.row}>
                {pair.map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.tileWrap}
                    onPress={() => {
                      hapticLight();
                      item.onPress();
                    }}
                  >
                    <LiquidGlassSurface
                      variant="control"
                      borderRadius={26}
                      blurEnabled={false}
                      style={styles.tileSurface}
                      contentStyle={styles.tileContent}
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          item.active && { backgroundColor: item.activeBg },
                        ]}
                      >
                        <Ionicons name={item.icon} size={22} color="#FFFFFF" />
                      </View>
                      <View style={styles.labelCol}>
                        <Text style={styles.tileLabel} numberOfLines={1}>
                          {item.label}
                        </Text>
                        <Text style={styles.tileStatus} numberOfLines={1}>
                          {item.status}
                        </Text>
                      </View>
                    </LiquidGlassSurface>
                  </Pressable>
                ))}
              </View>
            ))}

            <Pressable
              onPress={() => {
                hapticLight();
                onSettings();
              }}
              style={styles.settingsFooter}
            >
              <LiquidGlassSurface
                variant="pill"
                borderRadius={RADII.pill}
                blurEnabled={false}
                contentStyle={styles.settingsPill}
              >
                <Ionicons
                  name="settings-outline"
                  size={16}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.settingsText}>All Network Settings</Text>
              </LiquidGlassSurface>
            </Pressable>
          </View>
        </View>
      );
    }
  );

const styles = StyleSheet.create({
  pageCenter: {
    flex: 1,
    justifyContent: 'center',
    gap: 16,
  },
  pageTopTablet: {
    justifyContent: 'flex-start',
    paddingTop: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  grid: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  tileWrap: {
    flex: 1,
  },
  tileSurface: {
    height: 76,
  },
  tileContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelCol: {
    flex: 1,
  },
  tileLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  tileStatus: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  settingsFooter: {
    alignItems: 'center',
    marginTop: 6,
  },
  settingsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  settingsText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
