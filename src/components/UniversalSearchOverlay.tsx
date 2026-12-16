import React, { ComponentRef, RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  HOME_LAYOUT,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import { InstalledApp } from '../native/launcherBridge';
import { SystemControlBridge } from '../native/systemBridge';
import {
  ContactSearchResult,
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../native/widgetsBridge';
import { GesturesBridge } from '../native/gesturesBridge';
import { IconShapePreset, IconStyleMode } from '../services/layoutService';
import { AppIconTile } from './AppIconTile';
import { hapticLight } from '../animations/springs';

interface QuickSettingEntry {
  id: string;
  label: string;
  keywords: string;
  icon: keyof typeof Ionicons.glyphMap;
  run: () => void;
}

const QUICK_SETTINGS: QuickSettingEntry[] = [
  {
    id: 'wifi',
    label: 'Wi-Fi & Internet',
    keywords: 'wifi internet network mobile data',
    icon: 'wifi-outline',
    run: () => SystemControlBridge.openInternetPanel(),
  },
  {
    id: 'bt',
    label: 'Bluetooth Settings',
    keywords: 'bluetooth headphones earbuds audio',
    icon: 'bluetooth-outline',
    run: () => SystemControlBridge.openBluetoothSettings(),
  },
  {
    id: 'display',
    label: 'Display & Brightness',
    keywords: 'display brightness dark mode screen timeout',
    icon: 'sunny-outline',
    run: () => SystemControlBridge.openDisplaySettings(),
  },
  {
    id: 'battery',
    label: 'Battery & Power Saving',
    keywords: 'battery power saver charging',
    icon: 'battery-charging-outline',
    run: () => SystemControlBridge.openPowerSaveSettings(),
  },
  {
    id: 'hotspot',
    label: 'Mobile Hotspot',
    keywords: 'hotspot tethering share wifi',
    icon: 'radio-outline',
    run: () => SystemControlBridge.openHotspotSettings(),
  },
  {
    id: 'location',
    label: 'Location & GPS',
    keywords: 'location gps maps',
    icon: 'location-outline',
    run: () => SystemControlBridge.openLocationSettings(),
  },
  {
    id: 'nfc',
    label: 'NFC & Contactless',
    keywords: 'nfc tap pay',
    icon: 'card-outline',
    run: () => SystemControlBridge.openNfcSettings(),
  },
  {
    id: 'voice',
    label: 'Voice Recorder',
    keywords: 'voice recorder mic audio memo',
    icon: 'mic-outline',
    run: () => WidgetsBridge.openVoiceRecorder(),
  },
  {
    id: 'screenrec',
    label: 'Screen Recorder',
    keywords: 'screen record video capture',
    icon: 'videocam-outline',
    run: () => WidgetsBridge.openScreenRecorder(),
  },
  {
    id: 'calc',
    label: 'Calculator',
    keywords: 'calculator math',
    icon: 'calculator-outline',
    run: () => SystemControlBridge.openCalculator(),
  },
  {
    id: 'onehand',
    label: 'One-Handed Mode',
    keywords: 'one handed reachability gesture',
    icon: 'phone-portrait-outline',
    run: () => GesturesBridge.openOneHandedModeSettings(),
  },
  {
    id: 'sys',
    label: 'Android Settings',
    keywords: 'settings system preferences',
    icon: 'settings-outline',
    run: () => SystemControlBridge.openSystemSettings(),
  },
];

function evaluateQuickMath(input: string): string | null {
  const cleaned = input.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]{3,32}$/.test(cleaned)) return null;
  if (!/[+\-*/]/.test(cleaned)) return null;
  try {
    // Safe arithmetic-only parser (regex above guarantees digits & operators only)
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${cleaned});`)();
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Number.isInteger(val) ? String(val) : val.toFixed(4).replace(/\.?0+$/, '');
    }
  } catch {
    return null;
  }
  return null;
}

export interface UniversalSearchOverlayProps {
  visible: boolean;
  apps: InstalledApp[];
  recentApps: InstalledApp[];
  iconStyle: IconStyleMode;
  iconShape?: IconShapePreset;
  customIcons?: Record<string, string>;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  onLaunchApp: (app: InstalledApp) => void;
  onLongPressApp: (app: InstalledApp) => void;
  onClose: () => void;
}

export const UniversalSearchOverlay: React.FC<UniversalSearchOverlayProps> = ({
  visible,
  apps,
  recentApps,
  iconStyle,
  iconShape = 'squircle',
  customIcons,
  blurTarget,
  onLaunchApp,
  onLongPressApp,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [contactsPerm, setContactsPerm] = useState(false);
  const [contacts, setContacts] = useState<ContactSearchResult[]>([]);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setContacts([]);
      return;
    }
    if (isWidgetsModuleAvailable) {
      WidgetsBridge.hasContactsPermission().then(setContactsPerm).catch(() => {});
    }
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const fallback = setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !contactsPerm || query.trim().length < 2) {
      setContacts([]);
      return;
    }
    const t = setTimeout(() => {
      WidgetsBridge.searchContacts(query.trim())
        .then(setContacts)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [visible, contactsPerm, query]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [apps, query]);

  const matchedSettings = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return QUICK_SETTINGS.filter(
      (s) => s.label.toLowerCase().includes(q) || s.keywords.includes(q)
    ).slice(0, 4);
  }, [query]);

  const mathResult = useMemo(() => evaluateQuickMath(query), [query]);

  if (!visible) return null;

  const handleClose = () => {
    Keyboard.dismiss();
    setQuery('');
    onClose();
  };

  return (
    <View style={styles.root}>
      <BlurView
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        intensity={72}
        blurReductionFactor={2}
        tint="dark"
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.scrim}>
        <View
          style={[
            styles.container,
            { paddingTop: insets.top + SPACING.lg },
          ]}
        >
          {/* Search Input Row */}
          <View style={styles.header}>
            <LiquidGlassSurface
              variant="clear"
              borderRadius={RADII.pill}
              blurEnabled={false}
              style={styles.inputSurface}
              contentStyle={styles.inputRow}
            >
              <Ionicons name="search" size={18} color={COLORS.textSecondary} />
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={setQuery}
                placeholder="Search apps, contacts, settings, math…"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
                autoFocus
                showSoftInputOnFocus
                returnKeyType="search"
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery('')}>
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              )}
            </LiquidGlassSurface>

            <Pressable onPress={handleClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>

          <FlatList
            data={filteredApps}
            keyExtractor={(item) => item.id}
            numColumns={HOME_LAYOUT.columns}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.resultsContent}
            columnWrapperStyle={styles.gridRow}
            ListHeaderComponent={
              <View style={styles.headerSections}>
                {/* Quick Math Card */}
                {mathResult != null && (
                  <LiquidGlassSurface
                    variant="frosted"
                    borderRadius={RADII.card}
                    blurEnabled={false}
                    contentStyle={styles.mathCard}
                  >
                    <Ionicons
                      name="calculator-outline"
                      size={20}
                      color={COLORS.accentBlue}
                    />
                    <Text style={styles.mathExpr}>{query.trim()} =</Text>
                    <Text style={styles.mathAnswer}>{mathResult}</Text>
                  </LiquidGlassSurface>
                )}

                {/* Recent Apps (when query is empty) */}
                {query.trim().length === 0 && recentApps.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionLabel}>Recent Apps</Text>
                    <View style={styles.recentRow}>
                      {recentApps.slice(0, 4).map((app) => (
                        <View key={app.id} style={styles.gridCell}>
                          <AppIconTile
                            app={app}
                            iconStyle={iconStyle}
                            iconShape={iconShape}
                            customIconUri={customIcons?.[app.packageName]}
                            onPress={onLaunchApp}
                            onLongPress={onLongPressApp}
                          />
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* Matched Contacts */}
                {query.trim().length >= 2 && (
                  <View style={styles.sectionBlock}>
                    {!contactsPerm && isWidgetsModuleAvailable ? (
                      <Pressable
                        style={styles.permBanner}
                        onPress={async () => {
                          hapticLight();
                          const ok = await WidgetsBridge.requestContactsPermission();
                          setContactsPerm(ok);
                        }}
                      >
                        <Ionicons
                          name="people-outline"
                          size={16}
                          color={COLORS.textSecondary}
                        />
                        <Text style={styles.permText}>
                          Allow Contacts access to search people here
                        </Text>
                      </Pressable>
                    ) : contacts.length > 0 ? (
                      <>
                        <Text style={styles.sectionLabel}>Contacts</Text>
                        <View style={styles.listCard}>
                          {contacts.map((c) => (
                            <View key={c.id} style={styles.contactRow}>
                              <View style={styles.flexOne}>
                                <Text style={styles.contactName} numberOfLines={1}>
                                  {c.name}
                                </Text>
                                <Text style={styles.contactPhone} numberOfLines={1}>
                                  {c.phone}
                                </Text>
                              </View>
                              <Pressable
                                style={styles.contactActionBtn}
                                onPress={() => {
                                  hapticLight();
                                  handleClose();
                                  Linking.openURL(`tel:${c.phone}`).catch(() => {});
                                }}
                              >
                                <Ionicons
                                  name="call-outline"
                                  size={16}
                                  color={COLORS.accentGreen}
                                />
                              </Pressable>
                              <Pressable
                                style={styles.contactActionBtn}
                                onPress={() => {
                                  hapticLight();
                                  handleClose();
                                  Linking.openURL(`sms:${c.phone}`).catch(() => {});
                                }}
                              >
                                <Ionicons
                                  name="chatbubble-outline"
                                  size={16}
                                  color={COLORS.accentBlue}
                                />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      </>
                    ) : null}
                  </View>
                )}

                {/* Matched Quick Settings */}
                {matchedSettings.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <Text style={styles.sectionLabel}>Quick Settings</Text>
                    <View style={styles.listCard}>
                      {matchedSettings.map((s) => (
                        <Pressable
                          key={s.id}
                          style={styles.settingRow}
                          onPress={() => {
                            hapticLight();
                            handleClose();
                            s.run();
                          }}
                        >
                          <Ionicons
                            name={s.icon}
                            size={18}
                            color={COLORS.textPrimary}
                          />
                          <Text style={styles.settingLabel}>{s.label}</Text>
                          <Ionicons
                            name="chevron-forward"
                            size={15}
                            color={COLORS.textMuted}
                          />
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}

                {filteredApps.length > 0 && (
                  <Text style={[styles.sectionLabel, { paddingHorizontal: HOME_LAYOUT.horizontalPadding }]}>
                    Apps
                  </Text>
                )}
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.gridCell}>
                <AppIconTile
                  app={item}
                  iconStyle={iconStyle}
                  iconShape={iconShape}
                  customIconUri={customIcons?.[item.packageName]}
                  onPress={onLaunchApp}
                  onLongPress={onLongPressApp}
                />
              </View>
            )}
            ListEmptyComponent={
              matchedSettings.length === 0 &&
              contacts.length === 0 &&
              mathResult == null ? (
                <Text style={styles.noResultsText}>No matching results</Text>
              ) : undefined
            }
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
    elevation: 20,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.34)',
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    gap: 12,
  },
  inputSurface: {
    flex: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 15,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  cancelText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  resultsContent: {
    paddingBottom: 44,
  },
  headerSections: {
    gap: 12,
    marginBottom: 10,
  },
  sectionBlock: {
    paddingHorizontal: SPACING.lg,
    gap: 6,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: COLORS.textMuted,
  },
  recentRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  mathCard: {
    marginHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  mathExpr: {
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  mathAnswer: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  permBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  permText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  listCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.11)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.14)',
  },
  flexOne: { flex: 1 },
  contactName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  contactPhone: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  contactActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.14)',
  },
  settingLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  gridRow: {
    justifyContent: 'flex-start',
    paddingHorizontal: HOME_LAYOUT.horizontalPadding,
    marginBottom: HOME_LAYOUT.gridRowGap,
  },
  gridCell: {
    width: '25%',
    alignItems: 'center',
  },
  noResultsText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 40,
    fontSize: 15,
  },
});
