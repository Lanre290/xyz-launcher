import React, { useEffect, useState } from 'react';
import {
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
} from '../../design-system';
import {
  AndroidWidgetProviderInfo,
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../../native/widgetsBridge';
import {
  WIDGET_CATALOG,
  WidgetSlotConfig,
  WidgetType,
} from '../../services/widgetService';
import { hapticLight, hapticSelection } from '../../animations/springs';

type GalleryTab = 'glass' | 'android' | 'active';

export interface WidgetGalleryModalProps {
  visible: boolean;
  deck: WidgetSlotConfig[];
  accentColor: string;
  pageNumber?: number;
  onAddWidget: (type: WidgetType) => void;
  onAddSmartStack: () => void;
  onStackOntoSlot: (slotId: string, type: WidgetType) => void;
  onAddAndroidWidget: (provider: AndroidWidgetProviderInfo) => Promise<void>;
  onRemoveSlot: (slotId: string) => void;
  onClose: () => void;
}

export const WidgetGalleryModal: React.FC<WidgetGalleryModalProps> = ({
  visible,
  deck,
  accentColor,
  pageNumber,
  onAddWidget,
  onAddSmartStack,
  onStackOntoSlot,
  onAddAndroidWidget,
  onRemoveSlot,
  onClose,
}) => {
  const [tab, setTab] = useState<GalleryTab>('glass');
  const [androidWidgets, setAndroidWidgets] = useState<
    AndroidWidgetProviderInfo[]
  >([]);
  const [loadingAndroid, setLoadingAndroid] = useState(false);

  useEffect(() => {
    if (!visible || tab !== 'android' || !isWidgetsModuleAvailable) return;
    if (androidWidgets.length > 0) return;
    setLoadingAndroid(true);
    WidgetsBridge.getInstalledAndroidWidgets()
      .then(setAndroidWidgets)
      .catch(() => {})
      .finally(() => setLoadingAndroid(false));
  }, [visible, tab, androidWidgets.length]);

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
              <Text style={styles.title}>
                {pageNumber
                  ? `Widgets · Page ${pageNumber}`
                  : 'Widgets & Smart Stack'}
              </Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.tabBar}>
              {(
                [
                  { id: 'glass', label: 'Liquid Glass' },
                  { id: 'android', label: 'Android Apps' },
                  { id: 'active', label: `Active (${deck.length})` },
                ] as Array<{ id: GalleryTab; label: string }>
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
              {tab === 'glass' && (
                <>
                  {/* 1-Tap Smart Stack Preset */}
                  <Pressable
                    style={[
                      styles.stackBanner,
                      { borderColor: accentColor },
                    ]}
                    onPress={() => {
                      hapticLight();
                      onAddSmartStack();
                      onClose();
                    }}
                  >
                    <Ionicons name="layers-outline" size={22} color={accentColor} />
                    <View style={styles.flexOne}>
                      <Text style={styles.itemTitle}>Add Smart Stack</Text>
                      <Text style={styles.itemSub}>
                        Swipeable Weather + Battery + Next Alarm in one slot
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={22} color={accentColor} />
                  </Pressable>

                  {WIDGET_CATALOG.map((w) => (
                    <View key={w.type} style={styles.catalogRow}>
                      <View style={styles.iconBox}>
                        <Ionicons
                          name={w.icon as keyof typeof Ionicons.glyphMap}
                          size={20}
                          color={COLORS.textPrimary}
                        />
                      </View>
                      <View style={styles.flexOne}>
                        <Text style={styles.itemTitle}>{w.title}</Text>
                        <Text style={styles.itemSub}>{w.subtitle}</Text>
                      </View>
                      <View style={styles.rowActions}>
                        {deck.length > 0 && (
                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              onStackOntoSlot(deck[deck.length - 1].id, w.type);
                            }}
                            style={styles.stackBtn}
                          >
                            <Text style={styles.stackBtnText}>Stack</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => {
                            hapticLight();
                            onAddWidget(w.type);
                          }}
                          style={styles.addBtn}
                        >
                          <Ionicons name="add" size={18} color="#0B1120" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </>
              )}

              {tab === 'android' && (
                <>
                  {!isWidgetsModuleAvailable ? (
                    <Text style={styles.emptyText}>
                      Third-party Android widgets require the standalone xyz APK
                      installed on your Android device.
                    </Text>
                  ) : loadingAndroid ? (
                    <Text style={styles.emptyText}>
                      Loading installed Android widgets…
                    </Text>
                  ) : androidWidgets.length === 0 ? (
                    <Text style={styles.emptyText}>
                      No third-party widgets found on this device.
                    </Text>
                  ) : (
                    androidWidgets.map((provider) => (
                      <Pressable
                        key={provider.component}
                        style={styles.catalogRow}
                        onPress={async () => {
                          hapticLight();
                          await onAddAndroidWidget(provider);
                          onClose();
                        }}
                      >
                        <View style={styles.iconBox}>
                          <Ionicons
                            name="cube-outline"
                            size={19}
                            color={COLORS.textPrimary}
                          />
                        </View>
                        <View style={styles.flexOne}>
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {provider.label}
                          </Text>
                          <Text style={styles.itemSub} numberOfLines={1}>
                            {provider.appName}
                          </Text>
                        </View>
                        <Ionicons
                          name="add-circle-outline"
                          size={22}
                          color={COLORS.textPrimary}
                        />
                      </Pressable>
                    ))
                  )}
                </>
              )}

              {tab === 'active' && (
                <>
                  {deck.length === 0 ? (
                    <Text style={styles.emptyText}>
                      No custom widgets added yet. Pick any widget from Liquid
                      Glass or Android Apps to place it on Page 1.
                    </Text>
                  ) : (
                    deck.map((slot, idx) => (
                      <View key={slot.id} style={styles.catalogRow}>
                        <View style={styles.flexOne}>
                          <Text style={styles.itemTitle}>
                            {slot.items.length > 1
                              ? `Smart Stack #${idx + 1} (${slot.items.length} widgets)`
                              : slot.items[0]?.androidWidgetLabel ||
                                WIDGET_CATALOG.find(
                                  (w) => w.type === slot.items[0]?.type
                                )?.title ||
                                'Widget'}
                          </Text>
                          <Text style={styles.itemSub}>
                            Size: {slot.size} · Style: {slot.glassStyle}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => {
                            hapticLight();
                            onRemoveSlot(slot.id);
                          }}
                          style={styles.removeChip}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={COLORS.accentRed}
                          />
                        </Pressable>
                      </View>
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
    maxHeight: '84%',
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
    paddingVertical: 8,
    borderRadius: 14,
    alignItems: 'center',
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
  stackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    marginBottom: 4,
  },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  itemSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stackBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  stackBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  addBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeChip: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(248, 113, 113, 0.16)',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 28,
    paddingHorizontal: 12,
  },
});
