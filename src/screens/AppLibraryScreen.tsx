import React, { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { InstalledApp } from '../native/launcherBridge';
import {
  buildAppLibraryGroups,
  getIconShapeStyle,
  IconShapePreset,
  IconStyleMode,
  LibraryCategoryGroup,
} from '../services/layoutService';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../design-system';
import { AppIconTile } from '../components/AppIconTile';
import {
  FolderOverlayModal,
  OriginRect,
} from '../components/FolderOverlayModal';
import { hapticLight } from '../animations/springs';

const POD_GAP = 16;
const POD_HORIZONTAL_PADDING = 20;

export interface AppLibraryScreenProps {
  apps: InstalledApp[];
  iconStyle: IconStyleMode;
  iconShape?: IconShapePreset;
  isActive?: boolean;
  onLaunchApp: (app: InstalledApp) => void;
  onLongPressApp: (app: InstalledApp) => void;
  /** Optional external overlay handler so HomeScreen can render the expanded cluster outside BlurTargetView */
  onOpenCluster?: (
    group: LibraryCategoryGroup,
    origin: OriginRect | null
  ) => void;
}

export const AppLibraryScreen: React.FC<AppLibraryScreenProps> = React.memo(
  ({
    apps,
    iconStyle,
    iconShape = 'squircle',
    isActive = false,
    onLaunchApp,
    onLongPressApp,
    onOpenCluster,
  }) => {
    const { width: screenWidth } = useWindowDimensions();
    const podColumns = screenWidth >= 900 ? 4 : screenWidth >= 600 ? 3 : 2;
    const podSize = Math.min(
      176,
      Math.floor(
        (screenWidth - POD_HORIZONTAL_PADDING * 2 - POD_GAP * (podColumns - 1)) /
          podColumns
      )
    );
    const bigIconSize = Math.floor((podSize - 38) / 2);
    const miniIconSize = Math.floor((bigIconSize - 6) / 2);
    const bigIconRadius = Math.round(bigIconSize * 0.24);
    const miniIconRadius = Math.round(miniIconSize * 0.25);
    const searchCols = screenWidth >= 600 ? 6 : 4;

    const [query, setQuery] = useState('');
    const [expandedGroup, setExpandedGroup] =
      useState<LibraryCategoryGroup | null>(null);
    const [expandedOrigin, setExpandedOrigin] = useState<OriginRect | null>(
      null
    );
    const podRefs = useRef<Record<string, ComponentRef<typeof View> | null>>({});

    const openGroupFromPod = (group: LibraryCategoryGroup) => {
      hapticLight();
      const node = podRefs.current[group.id];
      const dispatch = (origin: OriginRect | null) => {
        if (onOpenCluster) {
          onOpenCluster(group, origin);
        } else {
          setExpandedOrigin(origin);
          setExpandedGroup(group);
        }
      };
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow(
          (x: number, y: number, width: number, height: number) => {
            dispatch({ x, y, width, height });
          }
        );
      } else {
        dispatch(null);
      }
    };

    useEffect(() => {
      if (!isActive) {
        Keyboard.dismiss();
      }
    }, [isActive]);

    const groups = useMemo(() => buildAppLibraryGroups(apps), [apps]);

    const filteredApps = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      return apps.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q) ||
          a.packageName.toLowerCase().includes(q)
      );
    }, [apps, query]);

    const isSearching = query.trim().length > 0;

    return (
      <View style={[styles.root, { width: screenWidth }]}>
        {/* Top Liquid Glass Search Pill */}
        <View style={styles.searchWrap}>
          <LiquidGlassSurface
            variant="pill"
            borderRadius={RADII.pill}
            refract
            style={styles.searchPillMax}
            contentStyle={styles.searchRow}
          >
            <Ionicons name="search" size={18} color={COLORS.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="App Library"
              placeholderTextColor={COLORS.textSecondary}
              style={styles.searchInput}
              editable={isActive}
              returnKeyType="search"
            />
            {isSearching && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={COLORS.textSecondary}
                />
              </Pressable>
            )}
          </LiquidGlassSurface>
        </View>

        {isSearching ? (
          <FlatList
            key={`lib-search-${searchCols}`}
            data={filteredApps}
            keyExtractor={(item) => item.id}
            numColumns={searchCols}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.searchResultsContent}
            columnWrapperStyle={styles.searchGridRow}
            renderItem={({ item }) => (
              <View style={[styles.searchGridCell, { width: `${100 / searchCols}%` }]}>
                <AppIconTile
                  app={item}
                  iconStyle={iconStyle}
                  onPress={onLaunchApp}
                  onLongPress={onLongPressApp}
                />
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.emptyText}>No apps found for “{query}”</Text>
            }
          />
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.podsContainer}
          >
            {groups.length === 0 ? (
              <View style={styles.emptyPodState}>
                <Text style={styles.emptyText}>
                  Installed Android apps will automatically organise into
                  Liquid Glass categories here.
                </Text>
              </View>
            ) : (
              <View style={styles.podsGrid}>
                {groups.map((group) => {
                  const slot0 = group.apps[0] ?? null;
                  const slot1 = group.apps[1] ?? null;
                  const slot2 = group.apps[2] ?? null;
                  const fourthSingle =
                    group.apps.length === 4 ? group.apps[3] : null;
                  const miniCluster =
                    group.apps.length > 4 ? group.apps.slice(3, 7) : [];

                  const renderBigSlot = (app: InstalledApp | null) =>
                    app ? (
                      <Pressable
                        key={app.id}
                        onPress={() => {
                          hapticLight();
                          onLaunchApp(app);
                        }}
                        onLongPress={() => onLongPressApp(app)}
                        style={[
                          styles.bigIconSlot,
                          {
                            width: bigIconSize,
                            height: bigIconSize,
                            ...getIconShapeStyle(bigIconSize, iconShape),
                          },
                        ]}
                      >
                        {app.iconUri ? (
                          <Image
                            source={{ uri: app.iconUri }}
                            style={styles.bigIconImg}
                            resizeMode="cover"
                          />
                        ) : (
                          <Ionicons
                            name="apps"
                            size={24}
                            color={COLORS.textPrimary}
                          />
                        )}
                      </Pressable>
                    ) : (
                      <View style={{ width: bigIconSize, height: bigIconSize }} />
                    );

                  return (
                    <View
                      key={group.id}
                      style={[styles.podColumn, { width: podSize }]}
                      ref={(el) => {
                        podRefs.current[group.id] = el;
                      }}
                      collapsable={false}
                    >
                      <Pressable onPress={() => openGroupFromPod(group)}>
                        <LiquidGlassSurface
                          variant="frosted"
                          borderRadius={RADII.widget}
                          style={[
                            styles.podSurface,
                            { width: podSize, height: podSize },
                          ]}
                          contentStyle={styles.podInner}
                        >
                          {/* Top Row: Slot 0 & Slot 1 */}
                          <View style={styles.podRow}>
                            {renderBigSlot(slot0)}
                            {renderBigSlot(slot1)}
                          </View>

                          {/* Bottom Row: Slot 2 & (Slot 3 OR 2x2 Mini Cluster) */}
                          <View style={styles.podRow}>
                            {renderBigSlot(slot2)}

                            {fourthSingle ? (
                              renderBigSlot(fourthSingle)
                            ) : miniCluster.length > 0 ? (
                              <Pressable
                                onPress={() => openGroupFromPod(group)}
                                style={[
                                  styles.miniClusterBox,
                                  { width: bigIconSize, height: bigIconSize },
                                ]}
                              >
                                <View style={styles.miniRow}>
                                  {[miniCluster[0], miniCluster[1]].map(
                                    (miniApp, i) =>
                                      miniApp ? (
                                        <View
                                          key={miniApp.id}
                                          style={[
                                            styles.miniIconSlot,
                                            {
                                              width: miniIconSize,
                                              height: miniIconSize,
                                              ...getIconShapeStyle(miniIconSize, iconShape),
                                            },
                                          ]}
                                        >
                                          {miniApp.iconUri ? (
                                            <Image
                                              source={{ uri: miniApp.iconUri }}
                                              style={styles.miniIconImg}
                                              resizeMode="cover"
                                            />
                                          ) : (
                                            <Ionicons
                                              name="apps"
                                              size={11}
                                              color={COLORS.textPrimary}
                                            />
                                          )}
                                        </View>
                                      ) : (
                                        <View
                                          key={`empty-top-${i}`}
                                          style={{
                                            width: miniIconSize,
                                            height: miniIconSize,
                                          }}
                                        />
                                      )
                                  )}
                                </View>
                                <View style={styles.miniRow}>
                                  {[miniCluster[2], miniCluster[3]].map(
                                    (miniApp, i) =>
                                      miniApp ? (
                                        <View
                                          key={miniApp.id}
                                          style={[
                                            styles.miniIconSlot,
                                            {
                                              width: miniIconSize,
                                              height: miniIconSize,
                                              ...getIconShapeStyle(miniIconSize, iconShape),
                                            },
                                          ]}
                                        >
                                          {miniApp.iconUri ? (
                                            <Image
                                              source={{ uri: miniApp.iconUri }}
                                              style={styles.miniIconImg}
                                              resizeMode="cover"
                                            />
                                          ) : (
                                            <Ionicons
                                              name="apps"
                                              size={11}
                                              color={COLORS.textPrimary}
                                            />
                                          )}
                                        </View>
                                      ) : (
                                        <View
                                          key={`empty-bot-${i}`}
                                          style={{
                                            width: miniIconSize,
                                            height: miniIconSize,
                                          }}
                                        />
                                      )
                                  )}
                                </View>
                              </Pressable>
                            ) : (
                              <View
                                style={{
                                  width: bigIconSize,
                                  height: bigIconSize,
                                }}
                              />
                            )}
                          </View>
                        </LiquidGlassSurface>
                      </Pressable>

                      <Text style={styles.podLabel} numberOfLines={1}>
                        {group.title}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        )}

        <FolderOverlayModal
          visible={expandedGroup != null}
          title={expandedGroup?.title ?? ''}
          apps={expandedGroup?.apps ?? []}
          iconStyle={iconStyle}
          originRect={expandedOrigin}
          borderless
          onLaunchApp={onLaunchApp}
          onLongPressApp={onLongPressApp}
          onClose={() => setExpandedGroup(null)}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  searchWrap: {
    paddingHorizontal: POD_HORIZONTAL_PADDING,
    marginBottom: SPACING.lg,
    alignItems: 'center',
  },
  searchPillMax: {
    width: '100%',
    maxWidth: 460,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '500',
  },
  podsContainer: {
    paddingHorizontal: POD_HORIZONTAL_PADDING,
    paddingBottom: 32,
  },
  podsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    columnGap: POD_GAP,
    rowGap: 20,
  },
  podColumn: {
    alignItems: 'center',
  },
  podSurface: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 8,
  },
  podInner: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  podRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bigIconSlot: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigIconImg: {
    width: '100%',
    height: '100%',
  },
  miniClusterBox: {
    justifyContent: 'space-between',
  },
  miniRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  miniIconSlot: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniIconImg: {
    width: '100%',
    height: '100%',
  },
  podLabel: {
    ...TYPOGRAPHY.appLabel,
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
  },
  searchResultsContent: {
    paddingBottom: 32,
  },
  searchGridRow: {
    justifyContent: 'flex-start',
    paddingHorizontal: POD_HORIZONTAL_PADDING,
    marginBottom: 18,
  },
  searchGridCell: {
    width: '25%',
    alignItems: 'center',
  },
  emptyPodState: {
    paddingTop: 64,
    paddingHorizontal: 24,
  },
  emptyText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
});
