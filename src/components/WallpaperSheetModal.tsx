import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import {
  AnimationSpeed,
  BackdropMode,
  FontPreset,
  getIconShapeStyle,
  IconShapePreset,
  IconSizePreset,
  IconStyleMode,
  LauncherPrefs,
  PageTransitionStyle,
  resolveAccentColor,
  ThemeMode,
} from '../services/layoutService';
import { InstalledApp } from '../native/launcherBridge';
import { OtaStatus } from '../hooks/useOtaUpdates';
import { hapticLight, hapticSelection } from '../animations/springs';

type SheetTab = 'appearance' | 'layout' | 'motion' | 'hidden';

export interface WallpaperSheetModalProps {
  visible: boolean;
  prefs: LauncherPrefs;
  hiddenApps: InstalledApp[];
  nativeAvailable: boolean;
  otaStatus: OtaStatus;
  onUpdatePrefs: (patch: Partial<LauncherPrefs>) => void;
  onUnhideApp: (packageName: string) => void;
  onLaunchApp: (app: InstalledApp) => void;
  onEnterEditMode: () => void;
  onOpenWidgets: () => void;
  onOpenGestures: () => void;
  onOpenFocusHub: () => void;
  onOpenSystemWallpaper: () => void;
  onOpenGuide: () => void;
  onExportBackup: () => Promise<string>;
  onRestoreBackup: () => Promise<{ ok: boolean; reason?: string }>;
  onCheckUpdate: () => void;
  onApplyUpdate: () => void;
  onClose: () => void;
}

const PRESETS: Array<{ id: BackdropMode; label: string; swatch: string }> = [
  { id: 'liquid-ocean', label: 'Liquid Ocean', swatch: '#1665A0' },
  { id: 'warm-taupe', label: 'Warm Taupe', swatch: '#7A6E62' },
  { id: 'sunset-glass', label: 'Sunset Glass', swatch: '#B36A5E' },
  { id: 'aurora-mist', label: 'Aurora Mist', swatch: '#13505B' },
  { id: 'system-wallpaper', label: 'Galaxy Live', swatch: '#2C3E50' },
];

const ACCENT_SWATCHES: Array<{ id: string; label: string; color: string }> = [
  { id: 'auto', label: 'Auto', color: '#38BDF8' },
  { id: '#38BDF8', label: 'Sky', color: '#38BDF8' },
  { id: '#34D399', label: 'Mint', color: '#34D399' },
  { id: '#FB7185', label: 'Coral', color: '#FB7185' },
  { id: '#A78BFA', label: 'Iris', color: '#A78BFA' },
  { id: '#FBBF24', label: 'Amber', color: '#FBBF24' },
];

export const WallpaperSheetModal: React.FC<WallpaperSheetModalProps> = ({
  visible,
  prefs,
  hiddenApps,
  nativeAvailable,
  otaStatus,
  onUpdatePrefs,
  onUnhideApp,
  onLaunchApp,
  onEnterEditMode,
  onOpenWidgets,
  onOpenGestures,
  onOpenFocusHub,
  onOpenSystemWallpaper,
  onOpenGuide,
  onExportBackup,
  onRestoreBackup,
  onCheckUpdate,
  onApplyUpdate,
  onClose,
}) => {
  const [tab, setTab] = useState<SheetTab>('appearance');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const activeAccent = resolveAccentColor(prefs);

  const handlePickPhoto = async () => {
    hapticLight();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      onUpdatePrefs({
        backdropMode: 'custom-photo',
        customWallpaperUri: result.assets[0].uri,
      });
      onClose();
    }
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
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.title}>Personalize xyz</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            {/* Compact Tab Bar */}
            <View style={styles.tabBar}>
              {(
                [
                  { id: 'appearance', label: 'Theme', icon: 'color-palette-outline' },
                  { id: 'layout', label: 'Layout', icon: 'grid-outline' },
                  { id: 'motion', label: 'Motion', icon: 'sparkles-outline' },
                  {
                    id: 'hidden',
                    label: hiddenApps.length > 0 ? `Hidden (${hiddenApps.length})` : 'Hidden',
                    icon: 'eye-off-outline',
                  },
                ] as Array<{ id: SheetTab; label: string; icon: keyof typeof Ionicons.glyphMap }>
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      hapticSelection();
                      setTab(item.id);
                    }}
                    style={[
                      styles.tabPill,
                      active && {
                        backgroundColor: 'rgba(255, 255, 255, 0.24)',
                        borderColor: activeAccent,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={14}
                      color={active ? COLORS.textPrimary : COLORS.textSecondary}
                    />
                    <Text
                      style={[
                        styles.tabText,
                        active && styles.tabTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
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
              {tab === 'appearance' && (
                <>
                  {/* Icon Finish */}
                  <Text style={styles.sectionLabel}>Icon Finish</Text>
                  <View style={styles.segmentRow}>
                    {(['standard', 'clear'] as IconStyleMode[]).map((mode) => {
                      const active = prefs.iconStyle === mode;
                      return (
                        <Pressable
                          key={mode}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ iconStyle: mode });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Ionicons
                            name={mode === 'clear' ? 'prism' : 'apps'}
                            size={15}
                            color={COLORS.textPrimary}
                          />
                          <Text style={styles.segmentText}>
                            {mode === 'clear' ? 'Clear Glass' : 'Standard'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Icon Shape Selector */}
                  <Text style={styles.sectionLabel}>Icon Shape</Text>
                  <View style={styles.shapeRow}>
                    {(
                      [
                        { id: 'squircle', label: 'Squircle' },
                        { id: 'circle', label: 'Circle' },
                        { id: 'rounded', label: 'Soft' },
                        { id: 'sharp', label: 'Square' },
                        { id: 'teardrop', label: 'Drop' },
                      ] as Array<{ id: IconShapePreset; label: string }>
                    ).map((shape) => {
                      const active = (prefs.iconShape ?? 'squircle') === shape.id;
                      const previewRadii = getIconShapeStyle(20, shape.id);
                      return (
                        <Pressable
                          key={shape.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ iconShape: shape.id });
                          }}
                          style={[
                            styles.shapeChip,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <View
                            style={[
                              styles.shapePreview,
                              previewRadii,
                              active && { backgroundColor: activeAccent },
                            ]}
                          />
                          <Text style={styles.shapeLabel}>{shape.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Glass Theme & Scheduled Dark Mode */}
                  <Text style={styles.sectionLabel}>Glass Theme</Text>
                  <View style={styles.segmentRow}>
                    {(['auto', 'light', 'dark'] as ThemeMode[]).map((mode) => {
                      const active = prefs.themeMode === mode;
                      return (
                        <Pressable
                          key={mode}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ themeMode: mode });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentText}>
                            {mode === 'auto'
                              ? 'Auto'
                              : mode === 'light'
                                ? 'Light'
                                : 'Dark'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      hapticSelection();
                      onUpdatePrefs({
                        scheduledDarkEnabled: !prefs.scheduledDarkEnabled,
                        themeMode: 'auto',
                      });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Scheduled Dark Mode</Text>
                      <Text style={styles.toggleSub}>
                        Automatically dim backdrop 8 PM – 7 AM
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        prefs.scheduledDarkEnabled
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={22}
                      color={
                        prefs.scheduledDarkEnabled
                          ? activeAccent
                          : COLORS.textMuted
                      }
                    />
                  </Pressable>

                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      hapticSelection();
                      onUpdatePrefs({
                        dynamicWallpaperEnabled: !prefs.dynamicWallpaperEnabled,
                      });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Dynamic Time-of-Day</Text>
                      <Text style={styles.toggleSub}>
                        Subtle Dawn, Day, Dusk & Night ambient glass shift
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        prefs.dynamicWallpaperEnabled
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={22}
                      color={
                        prefs.dynamicWallpaperEnabled
                          ? activeAccent
                          : COLORS.textMuted
                      }
                    />
                  </Pressable>

                  {/* Accent Colour */}
                  <Text style={styles.sectionLabel}>Accent Colour</Text>
                  <View style={styles.swatchRow}>
                    {ACCENT_SWATCHES.map((sw) => {
                      const active = prefs.accentColor === sw.id;
                      return (
                        <Pressable
                          key={sw.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ accentColor: sw.id });
                          }}
                          style={[
                            styles.accentChip,
                            active && {
                              borderColor: COLORS.textPrimary,
                              backgroundColor: 'rgba(255,255,255,0.22)',
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.accentDot,
                              {
                                backgroundColor:
                                  sw.id === 'auto'
                                    ? resolveAccentColor({
                                        ...prefs,
                                        accentColor: 'auto',
                                      })
                                    : sw.color,
                              },
                            ]}
                          />
                          <Text style={styles.accentLabel}>{sw.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Font Style */}
                  <Text style={styles.sectionLabel}>Typography</Text>
                  <View style={styles.segmentRow}>
                    {(
                      [
                        { id: 'system', label: 'System' },
                        { id: 'rounded', label: 'Medium' },
                        { id: 'mono', label: 'Mono' },
                        { id: 'editorial', label: 'Serif' },
                      ] as Array<{ id: FontPreset; label: string }>
                    ).map((f) => {
                      const active = prefs.fontPreset === f.id;
                      return (
                        <Pressable
                          key={f.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ fontPreset: f.id });
                          }}
                          style={[
                            styles.segmentBtn,
                            styles.segmentBtnCompact,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentTextSmall}>{f.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Wallpaper Presets */}
                  <Text style={styles.sectionLabel}>Wallpaper Backdrop</Text>
                  <View style={styles.presetGrid}>
                    {PRESETS.map((preset) => {
                      const active = prefs.backdropMode === preset.id;
                      return (
                        <Pressable
                          key={preset.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ backdropMode: preset.id });
                          }}
                          style={[
                            styles.presetCard,
                            active && styles.presetCardActive,
                          ]}
                        >
                          <View
                            style={[
                              styles.swatch,
                              { backgroundColor: preset.swatch },
                            ]}
                          />
                          <Text style={styles.presetLabel}>{preset.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.actions}>
                    <Pressable style={styles.actionBtn} onPress={handlePickPhoto}>
                      <Ionicons
                        name="images-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        Choose Photo Wallpaper (Parallax)
                      </Text>
                    </Pressable>

                    {nativeAvailable && (
                      <Pressable
                        style={styles.actionBtn}
                        onPress={() => {
                          onUpdatePrefs({ backdropMode: 'system-wallpaper' });
                          onClose();
                          onOpenSystemWallpaper();
                        }}
                      >
                        <Ionicons
                          name="phone-portrait-outline"
                          size={18}
                          color={COLORS.textPrimary}
                        />
                        <Text style={styles.actionText}>
                          Open Samsung / Android Wallpaper Picker
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </>
              )}

              {tab === 'layout' && (
                <>
                  {/* Quick Enter Edit Mode */}
                  <Pressable
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: 'rgba(255,255,255,0.22)',
                        borderColor: activeAccent,
                      },
                    ]}
                    onPress={() => {
                      hapticLight();
                      onClose();
                      onEnterEditMode();
                    }}
                  >
                    <Ionicons
                      name="move-outline"
                      size={18}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.actionText}>
                      Edit Home Screen (Drag, Reorder & Folders)
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => {
                      hapticLight();
                      onClose();
                      onOpenWidgets();
                    }}
                  >
                    <Ionicons
                      name="layers-outline"
                      size={18}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.actionText}>
                      Widgets, Smart Stack & Android Widgets
                    </Text>
                  </Pressable>

                  {/* Grid Columns */}
                  <Text style={styles.sectionLabel}>Home Grid Columns (Phone)</Text>
                  <View style={styles.segmentRow}>
                    {([4, 5] as Array<4 | 5>).map((cols) => {
                      const active = prefs.gridColumnsPhone === cols;
                      return (
                        <Pressable
                          key={cols}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ gridColumnsPhone: cols });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentText}>{cols} Columns</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Grid Rows */}
                  <Text style={styles.sectionLabel}>Home Grid Density (Rows)</Text>
                  <View style={styles.segmentRow}>
                    {([4, 5, 6] as Array<4 | 5 | 6>).map((rows) => {
                      const active = prefs.gridRows === rows;
                      return (
                        <Pressable
                          key={rows}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ gridRows: rows });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentText}>{rows} Rows</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Icon Size */}
                  <Text style={styles.sectionLabel}>App Icon Size</Text>
                  <View style={styles.segmentRow}>
                    {(['small', 'default', 'large'] as IconSizePreset[]).map(
                      (size) => {
                        const active = prefs.iconSizePreset === size;
                        return (
                          <Pressable
                            key={size}
                            onPress={() => {
                              hapticSelection();
                              onUpdatePrefs({ iconSizePreset: size });
                            }}
                            style={[
                              styles.segmentBtn,
                              active && styles.segmentBtnActive,
                            ]}
                          >
                            <Text style={styles.segmentText}>
                              {size === 'small'
                                ? 'Small'
                                : size === 'large'
                                  ? 'Large'
                                  : 'Default'}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </View>

                  {/* Dock Capacity */}
                  <Text style={styles.sectionLabel}>Dock Capacity</Text>
                  <View style={styles.segmentRow}>
                    {([4, 5, 6] as Array<4 | 5 | 6>).map((count) => {
                      const active = prefs.dockMaxItems === count;
                      return (
                        <Pressable
                          key={count}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ dockMaxItems: count });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentText}>{count} Apps</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Hide App Labels */}
                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      hapticSelection();
                      onUpdatePrefs({
                        showAppLabels: !(prefs.showAppLabels ?? true),
                      });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Hide App Labels</Text>
                      <Text style={styles.toggleSub}>
                        Hide app & folder names on the Home Screen for a minimal look
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        !(prefs.showAppLabels ?? true)
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={22}
                      color={
                        !(prefs.showAppLabels ?? true)
                          ? activeAccent
                          : COLORS.textMuted
                      }
                    />
                  </Pressable>

                  {/* Notification Badges */}
                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      hapticSelection();
                      onUpdatePrefs({ showBadges: !prefs.showBadges });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Notification Badges</Text>
                      <Text style={styles.toggleSub}>
                        Show live unread counts on app icons & folders
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        prefs.showBadges ? 'checkmark-circle' : 'ellipse-outline'
                      }
                      size={22}
                      color={prefs.showBadges ? activeAccent : COLORS.textMuted}
                    />
                  </Pressable>

                  {/* Dynamic Island */}
                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      hapticSelection();
                      onUpdatePrefs({
                        dynamicIslandEnabled: !prefs.dynamicIslandEnabled,
                      });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Dynamic Island</Text>
                      <Text style={styles.toggleSub}>
                        Floating live-activity pill for music, charging, calls & timers
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        prefs.dynamicIslandEnabled
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={22}
                      color={
                        prefs.dynamicIslandEnabled ? activeAccent : COLORS.textMuted
                      }
                    />
                  </Pressable>
                </>
              )}

              {tab === 'motion' && (
                <>
                  {/* Animation Speed */}
                  <Text style={styles.sectionLabel}>Animation Speed</Text>
                  <View style={styles.segmentRow}>
                    {(
                      [
                        { id: 'snappy', label: 'Snappy' },
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'relaxed', label: 'Relaxed' },
                        { id: 'reduced', label: 'Battery' },
                      ] as Array<{ id: AnimationSpeed; label: string }>
                    ).map((s) => {
                      const active = prefs.animationSpeed === s.id;
                      return (
                        <Pressable
                          key={s.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ animationSpeed: s.id });
                          }}
                          style={[
                            styles.segmentBtn,
                            styles.segmentBtnCompact,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentTextSmall}>{s.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Page Transitions */}
                  <Text style={styles.sectionLabel}>Home Page Transition</Text>
                  <View style={styles.segmentRow}>
                    {(
                      [
                        { id: 'slide', label: 'Slide' },
                        { id: 'depth', label: 'Glass Depth' },
                        { id: 'fade', label: 'Soft Fade' },
                      ] as Array<{ id: PageTransitionStyle; label: string }>
                    ).map((t) => {
                      const active = prefs.pageTransition === t.id;
                      return (
                        <Pressable
                          key={t.id}
                          onPress={() => {
                            hapticSelection();
                            onUpdatePrefs({ pageTransition: t.id });
                          }}
                          style={[
                            styles.segmentBtn,
                            active && styles.segmentBtnActive,
                          ]}
                        >
                          <Text style={styles.segmentText}>{t.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Haptics */}
                  <Pressable
                    style={styles.toggleRow}
                    onPress={() => {
                      onUpdatePrefs({ hapticsEnabled: !prefs.hapticsEnabled });
                    }}
                  >
                    <View style={styles.toggleInfo}>
                      <Text style={styles.toggleTitle}>Haptic Feedback</Text>
                      <Text style={styles.toggleSub}>
                        Subtle tactile clicks on taps, drags & gestures
                      </Text>
                    </View>
                    <Ionicons
                      name={
                        prefs.hapticsEnabled
                          ? 'checkmark-circle'
                          : 'ellipse-outline'
                      }
                      size={22}
                      color={
                        prefs.hapticsEnabled ? activeAccent : COLORS.textMuted
                      }
                    />
                  </Pressable>

                  {/* Quick Guide & OTA Updates */}
                  <Text style={styles.sectionLabel}>Gestures, Guide & Updates</Text>
                  <View style={styles.actions}>
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => {
                        hapticLight();
                        onClose();
                        onOpenGestures();
                      }}
                    >
                      <Ionicons
                        name="hand-left-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        Gestures & Edge Shortcuts Panel
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => {
                        hapticLight();
                        onClose();
                        onOpenFocusHub();
                      }}
                    >
                      <Ionicons
                        name="moon-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        Focus Modes, Screen Time & Clipboard
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => {
                        hapticLight();
                        onClose();
                        onOpenGuide();
                      }}
                    >
                      <Ionicons
                        name="help-circle-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        How to Use xyz (Quick Guide)
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionBtn}
                      onPress={async () => {
                        hapticLight();
                        const msg = await onExportBackup();
                        setBackupStatus(msg);
                        setTimeout(() => setBackupStatus(null), 2600);
                      }}
                    >
                      <Ionicons
                        name="download-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        Export xyz Backup (Copy JSON)
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.actionBtn}
                      onPress={async () => {
                        hapticLight();
                        const res = await onRestoreBackup();
                        setBackupStatus(
                          res.ok
                            ? 'Backup restored!'
                            : res.reason || 'Restore failed'
                        );
                        setTimeout(() => setBackupStatus(null), 2800);
                      }}
                    >
                      <Ionicons
                        name="push-outline"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionText}>
                        Restore Backup from Clipboard
                      </Text>
                    </Pressable>

                    {backupStatus && (
                      <Text style={styles.backupFeedback}>{backupStatus}</Text>
                    )}

                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => {
                        hapticLight();
                        if (otaStatus === 'ready') {
                          onApplyUpdate();
                        } else {
                          onCheckUpdate();
                        }
                      }}
                    >
                      <Ionicons
                        name={
                          otaStatus === 'ready'
                            ? 'refresh-circle-outline'
                            : 'cloud-download-outline'
                        }
                        size={18}
                        color={
                          otaStatus === 'ready'
                            ? COLORS.accentGreen
                            : COLORS.textPrimary
                        }
                      />
                      <Text style={styles.actionText}>
                        {otaStatus === 'checking'
                          ? 'Checking for updates…'
                          : otaStatus === 'downloading'
                            ? 'Downloading update…'
                            : otaStatus === 'ready'
                              ? 'Update Ready — Tap to Restart'
                              : otaStatus === 'up-to-date'
                                ? 'xyz is Up to Date'
                                : otaStatus === 'error'
                                  ? 'Update Check Failed — Retry'
                                  : 'Check for Updates'}
                      </Text>
                    </Pressable>
                  </View>
                </>
              )}

              {tab === 'hidden' && (
                <>
                  <Text style={styles.sectionLabel}>Hidden Apps Vault</Text>
                  {hiddenApps.length === 0 ? (
                    <View style={styles.emptyHidden}>
                      <Ionicons
                        name="eye-off-outline"
                        size={28}
                        color={COLORS.textMuted}
                      />
                      <Text style={styles.emptyHiddenTitle}>
                        No Hidden Apps
                      </Text>
                      <Text style={styles.emptyHiddenSub}>
                        Long-press any app or tap “−” in Edit Mode to hide it
                        from your Home Screen and App Library.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.hiddenList}>
                      {hiddenApps.map((app) => (
                        <View key={app.id} style={styles.hiddenRow}>
                          <Pressable
                            style={styles.hiddenAppInfo}
                            onPress={() => {
                              onClose();
                              onLaunchApp(app);
                            }}
                          >
                            <Ionicons
                              name="apps-outline"
                              size={18}
                              color={COLORS.textPrimary}
                            />
                            <Text style={styles.hiddenAppLabel} numberOfLines={1}>
                              {app.label}
                            </Text>
                          </Pressable>
                          <Pressable
                            style={styles.unhideBtn}
                            onPress={() => {
                              hapticSelection();
                              onUnhideApp(app.packageName);
                            }}
                          >
                            <Text style={styles.unhideText}>Unhide</Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.textPrimary,
  },
  scrollArea: {
    maxHeight: 440,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: COLORS.textMuted,
    marginTop: 6,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  segmentBtnCompact: {
    paddingVertical: 9,
    paddingHorizontal: 4,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderColor: 'rgba(255, 255, 255, 0.72)',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  segmentTextSmall: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  shapeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  shapeChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  shapePreview: {
    width: 20,
    height: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
  shapeLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  toggleInfo: {
    flex: 1,
  },
  toggleTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  toggleSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  accentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  accentDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  accentLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  presetCardActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderColor: 'rgba(255, 255, 255, 0.75)',
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  actions: {
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  actionText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  emptyHidden: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 8,
  },
  emptyHiddenTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  emptyHiddenSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  hiddenList: {
    gap: 8,
  },
  hiddenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.20)',
  },
  hiddenAppInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 10,
  },
  hiddenAppLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  unhideBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  unhideText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  backupFeedback: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.accentGreen,
    textAlign: 'center',
    paddingVertical: 2,
  },
});
