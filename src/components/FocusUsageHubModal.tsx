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
  ClipboardItem,
  FOCUS_MODES,
  FocusModeId,
  formatDurationShort,
} from '../services/focusAndClipboardService';
import {
  DailyAppUsageReport,
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../native/widgetsBridge';
import { hapticLight, hapticSelection } from '../animations/springs';

type HubTab = 'focus' | 'usage' | 'clipboard';

export interface FocusUsageHubModalProps {
  visible: boolean;
  focusMode: FocusModeId;
  clipboardItems: ClipboardItem[];
  accentColor: string;
  onSelectFocusMode: (mode: FocusModeId) => void;
  onCopyClipboardItem: (text: string) => void;
  onTogglePinClipboard: (id: string) => void;
  onClearClipboard: () => void;
  onClose: () => void;
}

export const FocusUsageHubModal: React.FC<FocusUsageHubModalProps> = ({
  visible,
  focusMode,
  clipboardItems,
  accentColor,
  onSelectFocusMode,
  onCopyClipboardItem,
  onTogglePinClipboard,
  onClearClipboard,
  onClose,
}) => {
  const [tab, setTab] = useState<HubTab>('focus');
  const [usage, setUsage] = useState<DailyAppUsageReport | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadUsage = () => {
    if (!isWidgetsModuleAvailable) return;
    WidgetsBridge.getDailyAppUsage().then(setUsage).catch(() => {});
  };

  useEffect(() => {
    if (!visible || tab !== 'usage') return;
    loadUsage();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') loadUsage();
    });
    return () => sub.remove();
  }, [visible, tab]);

  const maxAppMs = Math.max(1, usage?.apps?.[0]?.totalTimeMs ?? 1);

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
              <Text style={styles.title}>Focus, Usage & Clipboard</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.tabBar}>
              {(
                [
                  { id: 'focus', label: 'Focus', icon: 'moon-outline' },
                  { id: 'usage', label: 'Screen Time', icon: 'bar-chart-outline' },
                  { id: 'clipboard', label: 'Clipboard', icon: 'clipboard-outline' },
                ] as Array<{
                  id: HubTab;
                  label: string;
                  icon: keyof typeof Ionicons.glyphMap;
                }>
              ).map((t) => {
                const active = tab === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      hapticSelection();
                      setTab(t.id);
                    }}
                    style={[
                      styles.tabPill,
                      active && {
                        backgroundColor: 'rgba(255,255,255,0.24)',
                        borderColor: accentColor,
                      },
                    ]}
                  >
                    <Ionicons
                      name={t.icon}
                      size={14}
                      color={active ? COLORS.textPrimary : COLORS.textSecondary}
                    />
                    <Text
                      style={[
                        styles.tabText,
                        active && styles.tabTextActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ScrollView
              style={styles.scrollArea}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {tab === 'focus' && (
                <>
                  {FOCUS_MODES.map((mode) => {
                    const active = focusMode === mode.id;
                    return (
                      <Pressable
                        key={mode.id}
                        style={[
                          styles.cardRow,
                          active && {
                            backgroundColor: 'rgba(255,255,255,0.22)',
                            borderColor: mode.color,
                          },
                        ]}
                        onPress={() => {
                          hapticSelection();
                          onSelectFocusMode(mode.id);
                        }}
                      >
                        <View
                          style={[
                            styles.iconBadge,
                            { backgroundColor: `${mode.color}28` },
                          ]}
                        >
                          <Ionicons
                            name={mode.icon as keyof typeof Ionicons.glyphMap}
                            size={20}
                            color={mode.color}
                          />
                        </View>
                        <View style={styles.flexOne}>
                          <Text style={styles.rowTitle}>{mode.label}</Text>
                          <Text style={styles.rowSub}>{mode.subtitle}</Text>
                        </View>
                        <Ionicons
                          name={active ? 'checkmark-circle' : 'ellipse-outline'}
                          size={22}
                          color={active ? mode.color : COLORS.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </>
              )}

              {tab === 'usage' && (
                <>
                  {!usage?.granted ? (
                    <View style={styles.emptyCard}>
                      <Ionicons
                        name="hourglass-outline"
                        size={28}
                        color={accentColor}
                      />
                      <Text style={styles.emptyTitle}>
                        Enable Usage Access
                      </Text>
                      <Text style={styles.emptySub}>
                        Grant xyz Android Usage Access to view your real daily
                        screen time and per-app breakdown.
                      </Text>
                      <Pressable
                        style={[styles.primaryBtn, { backgroundColor: accentColor }]}
                        onPress={() => {
                          hapticLight();
                          WidgetsBridge.openUsageStatsSettings();
                        }}
                      >
                        <Text style={styles.primaryBtnText}>
                          Open Usage Access Settings
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <>
                      <View style={styles.totalCard}>
                        <Text style={styles.totalLabel}>TODAY&apos;S SCREEN TIME</Text>
                        <Text style={styles.totalValue}>
                          {formatDurationShort(usage.totalScreenTimeMs)}
                        </Text>
                      </View>
                      {usage.apps.map((app) => {
                        const ratio = Math.max(
                          0.06,
                          Math.min(1, app.totalTimeMs / maxAppMs)
                        );
                        return (
                          <View key={app.packageName} style={styles.usageRow}>
                            <View style={styles.usageHeader}>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {app.appName}
                              </Text>
                              <Text style={styles.usageTime}>
                                {formatDurationShort(app.totalTimeMs)}
                              </Text>
                            </View>
                            <View style={styles.barTrack}>
                              <View
                                style={[
                                  styles.barFill,
                                  {
                                    width: `${Math.round(ratio * 100)}%`,
                                    backgroundColor: accentColor,
                                  },
                                ]}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </>
                  )}
                </>
              )}

              {tab === 'clipboard' && (
                <>
                  {clipboardItems.length > 0 && (
                    <Pressable
                      style={styles.clearLink}
                      onPress={() => {
                        hapticLight();
                        onClearClipboard();
                      }}
                    >
                      <Text style={styles.clearLinkText}>Clear Unpinned</Text>
                    </Pressable>
                  )}

                  {clipboardItems.length === 0 ? (
                    <View style={styles.emptyCard}>
                      <Ionicons
                        name="clipboard-outline"
                        size={28}
                        color={COLORS.textMuted}
                      />
                      <Text style={styles.emptyTitle}>Clipboard Empty</Text>
                      <Text style={styles.emptySub}>
                        Text you copy before returning to xyz is automatically
                        saved here for 1-tap reuse.
                      </Text>
                    </View>
                  ) : (
                    clipboardItems.map((item) => (
                      <Pressable
                        key={item.id}
                        style={styles.clipCard}
                        onPress={() => {
                          hapticSelection();
                          onCopyClipboardItem(item.text);
                          setCopiedId(item.id);
                          setTimeout(() => setCopiedId(null), 1200);
                        }}
                      >
                        <Text style={styles.clipText} numberOfLines={3}>
                          {item.text}
                        </Text>
                        <View style={styles.clipFooter}>
                          <Text style={styles.clipMeta}>
                            {copiedId === item.id ? 'Copied!' : 'Tap to copy'}
                          </Text>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              hapticLight();
                              onTogglePinClipboard(item.id);
                            }}
                            hitSlop={8}
                          >
                            <Ionicons
                              name={item.pinned ? 'pin' : 'pin-outline'}
                              size={16}
                              color={
                                item.pinned ? accentColor : COLORS.textSecondary
                              }
                            />
                          </Pressable>
                        </View>
                      </Pressable>
                    ))
                  )}
                </>
              )}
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
  tabBar: {
    flexDirection: 'row',
    gap: 6,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.textPrimary,
  },
  scrollArea: {
    maxHeight: 430,
  },
  scrollContent: {
    gap: 8,
    paddingBottom: 8,
  },
  flexOne: { flex: 1 },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  rowSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 14,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  emptySub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0B1120',
  },
  totalCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    marginBottom: 4,
  },
  totalLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: COLORS.textSecondary,
  },
  totalValue: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  usageRow: {
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.09)',
    gap: 6,
  },
  usageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  usageTime: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
  },
  clearLink: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
  },
  clearLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.accentRed,
  },
  clipCard: {
    padding: 12,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
    gap: 8,
  },
  clipText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textPrimary,
  },
  clipFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clipMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
});
