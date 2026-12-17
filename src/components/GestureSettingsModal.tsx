import React, { useEffect, useState } from 'react';
import {
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import {
  GESTURE_TRIGGER_META,
  GestureConfig,
  GestureTrigger,
  labelForGestureAction,
  nextGestureAction,
} from '../services/gestureService';
import {
  GesturesBridge,
  isGesturesModuleAvailable,
} from '../native/gesturesBridge';
import {
  isOverlayModuleAvailable,
  OverlayBridge,
} from '../native/overlayBridge';
import { hapticLight, hapticSelection } from '../animations/springs';

export interface GestureSettingsModalProps {
  visible: boolean;
  config: GestureConfig;
  accentColor: string;
  systemOverlayEnabled?: boolean;
  onToggleSystemOverlay?: (enabled: boolean) => void;
  onUpdateConfig: (next: GestureConfig) => void;
  onClose: () => void;
}

export const GestureSettingsModal: React.FC<GestureSettingsModalProps> = ({
  visible,
  config,
  accentColor,
  systemOverlayEnabled = false,
  onToggleSystemOverlay,
  onUpdateConfig,
  onClose,
}) => {
  const [accEnabled, setAccEnabled] = useState(false);
  const [overlayPermitted, setOverlayPermitted] = useState(false);

  const checkAccessibility = () => {
    if (isGesturesModuleAvailable) {
      GesturesBridge.isAccessibilityEnabled()
        .then(setAccEnabled)
        .catch(() => {});
    }
    if (isOverlayModuleAvailable) {
      OverlayBridge.canDrawOverlays()
        .then(setOverlayPermitted)
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (!visible) return;
    checkAccessibility();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkAccessibility();
    });
    return () => sub.remove();
  }, [visible]);

  const cycleTrigger = (trigger: GestureTrigger) => {
    hapticSelection();
    const current = config.mappings[trigger];
    onUpdateConfig({
      ...config,
      mappings: {
        ...config.mappings,
        [trigger]: nextGestureAction(current),
      },
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.sheetWrap} onStartShouldSetResponder={() => true}>
          <LiquidGlassSurface
            variant="frosted"
            borderRadius={RADII.dock}
            contentStyle={styles.content}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Gestures & Edge Shortcuts</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* System-Wide Overlays Banner (Dynamic Island, Charging Ring & Edge Panel over ALL apps) */}
              {onToggleSystemOverlay && (
                <View style={styles.statusCard}>
                  <View style={styles.statusHeader}>
                    <Ionicons
                      name={
                        overlayPermitted && systemOverlayEnabled
                          ? 'layers'
                          : 'layers-outline'
                      }
                      size={20}
                      color={
                        overlayPermitted && systemOverlayEnabled
                          ? COLORS.accentGreen
                          : accentColor
                      }
                    />
                    <View style={styles.flexOne}>
                      <Text style={styles.statusTitle}>
                        {overlayPermitted && systemOverlayEnabled
                          ? 'Show Over Other Apps Active'
                          : 'Show Over Other Apps'}
                      </Text>
                      <Text style={styles.statusSub}>
                        Keep Dynamic Island, Charging Ring & Edge Shortcuts
                        floating on top of every open app.
                      </Text>
                    </View>
                  </View>
                  {!overlayPermitted ? (
                    <Pressable
                      style={[
                        styles.enableBtn,
                        { backgroundColor: accentColor },
                      ]}
                      onPress={() => {
                        hapticLight();
                        OverlayBridge.openOverlayPermissionSettings();
                      }}
                    >
                      <Text style={styles.enableBtnText}>
                        Grant “Appear on top” Permission
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={[
                        styles.enableBtn,
                        {
                          backgroundColor: systemOverlayEnabled
                            ? 'rgba(255, 255, 255, 0.14)'
                            : accentColor,
                        },
                      ]}
                      onPress={() => {
                        hapticSelection();
                        onToggleSystemOverlay(!systemOverlayEnabled);
                      }}
                    >
                      <Text style={styles.enableBtnText}>
                        {systemOverlayEnabled
                          ? 'Turn Off System Overlays'
                          : 'Enable System Overlays'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}

              {/* Optional Accessibility Service Banner */}
              <View style={styles.statusCard}>
                <View style={styles.statusHeader}>
                  <Ionicons
                    name={
                      accEnabled
                        ? 'shield-checkmark'
                        : 'hand-left-outline'
                    }
                    size={20}
                    color={accEnabled ? COLORS.accentGreen : accentColor}
                  />
                  <View style={styles.flexOne}>
                    <Text style={styles.statusTitle}>
                      {accEnabled
                        ? 'xyz Gestures Service Active'
                        : 'Enable System Gesture Actions'}
                    </Text>
                    <Text style={styles.statusSub}>
                      Required by Android for Double-Tap Lock, Recent Apps &
                      Three-Finger Screenshot (reads zero screen data).
                    </Text>
                  </View>
                </View>
                {!accEnabled && (
                  <Pressable
                    style={[styles.enableBtn, { backgroundColor: accentColor }]}
                    onPress={() => {
                      hapticLight();
                      GesturesBridge.openAccessibilitySettings();
                    }}
                  >
                    <Text style={styles.enableBtnText}>
                      Open Android Accessibility Settings
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Edge Shortcuts Panel Controls */}
              <Text style={styles.sectionLabel}>Edge Shortcuts Panel</Text>
              <Pressable
                style={styles.rowCard}
                onPress={() => {
                  hapticSelection();
                  onUpdateConfig({
                    ...config,
                    edgePanelEnabled: !config.edgePanelEnabled,
                  });
                }}
              >
                <View style={styles.flexOne}>
                  <Text style={styles.rowTitle}>Show Edge Handle</Text>
                  <Text style={styles.rowSub}>
                    Quick-access apps, Flashlight, Camera, Lock & 1-Handed Mode
                  </Text>
                </View>
                <Ionicons
                  name={
                    config.edgePanelEnabled
                      ? 'checkmark-circle'
                      : 'ellipse-outline'
                  }
                  size={22}
                  color={config.edgePanelEnabled ? accentColor : COLORS.textMuted}
                />
              </Pressable>

              {config.edgePanelEnabled && (
                <View style={styles.segmentRow}>
                  {(['left', 'right'] as const).map((side) => {
                    const active = config.edgePanelSide === side;
                    return (
                      <Pressable
                        key={side}
                        onPress={() => {
                          hapticSelection();
                          onUpdateConfig({ ...config, edgePanelSide: side });
                        }}
                        style={[
                          styles.segmentBtn,
                          active && styles.segmentBtnActive,
                        ]}
                      >
                        <Text style={styles.segmentText}>
                          {side === 'left' ? 'Left Edge' : 'Right Edge'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {/* Gesture Assignments */}
              <Text style={styles.sectionLabel}>
                Custom Gesture Assignments (Tap to Change)
              </Text>
              {GESTURE_TRIGGER_META.map((item) => (
                <Pressable
                  key={item.trigger}
                  style={styles.rowCard}
                  onPress={() => cycleTrigger(item.trigger)}
                >
                  <View style={styles.flexOne}>
                    <Text style={styles.rowTitle}>{item.label}</Text>
                    <Text style={styles.rowSub}>{item.subtitle}</Text>
                  </View>
                  <View style={styles.actionChip}>
                    <Text style={styles.actionChipText}>
                      {labelForGestureAction(config.mappings[item.trigger])}
                    </Text>
                  </View>
                </Pressable>
              ))}

              {/* Samsung / One UI System Shortcuts */}
              <Text style={styles.sectionLabel}>Device Hardware Gestures</Text>
              <Pressable
                style={styles.rowCard}
                onPress={() => {
                  hapticLight();
                  GesturesBridge.openDoubleTapWakeSettings();
                }}
              >
                <Ionicons
                  name="sunny-outline"
                  size={18}
                  color={COLORS.textPrimary}
                />
                <View style={styles.flexOne}>
                  <Text style={styles.rowTitle}>Double-Tap to Wake</Text>
                  <Text style={styles.rowSub}>
                    Managed by Samsung One UI Motions & Gestures
                  </Text>
                </View>
                <Ionicons
                  name="open-outline"
                  size={16}
                  color={COLORS.textSecondary}
                />
              </Pressable>

              <Pressable
                style={styles.rowCard}
                onPress={() => {
                  hapticLight();
                  GesturesBridge.openOneHandedModeSettings();
                }}
              >
                <Ionicons
                  name="phone-portrait-outline"
                  size={18}
                  color={COLORS.textPrimary}
                />
                <View style={styles.flexOne}>
                  <Text style={styles.rowTitle}>One-Handed Mode</Text>
                  <Text style={styles.rowSub}>
                    Configure Android / One UI One-Handed reachability
                  </Text>
                </View>
                <Ionicons
                  name="open-outline"
                  size={16}
                  color={COLORS.textSecondary}
                />
              </Pressable>
            </ScrollView>
          </LiquidGlassSurface>
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.66)',
    justifyContent: 'flex-end',
    padding: SPACING.md,
    paddingBottom: 24,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    maxHeight: '85%',
  },
  content: {
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  scrollArea: {
    maxHeight: 460,
  },
  scrollContent: {
    gap: 8,
    paddingBottom: 8,
  },
  flexOne: { flex: 1 },
  statusCard: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.26)',
    gap: 10,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  statusTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  statusSub: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  enableBtn: {
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: 'center',
  },
  enableBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0B1120',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: COLORS.textMuted,
    marginTop: 6,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.20)',
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  rowSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  actionChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.20)',
  },
  actionChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255,255,255,0.24)',
    borderColor: 'rgba(255,255,255,0.72)',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
