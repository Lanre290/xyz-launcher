import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../../design-system';
import { WeatherCity } from '../../services/widgetService';
import {
  GeocodedCity,
  searchWeatherCities,
  updateSavedWeatherCity,
} from '../../services/weatherService';
import { hapticLight, hapticSelection } from '../../animations/springs';

const QUICK_CITIES: GeocodedCity[] = [
  { name: 'Lagos', subtitle: 'Nigeria', latitude: 6.5244, longitude: 3.3792 },
  { name: 'Abuja', subtitle: 'Nigeria', latitude: 9.0765, longitude: 7.3986 },
  { name: 'London', subtitle: 'United Kingdom', latitude: 51.5072, longitude: -0.1276 },
  { name: 'New York', subtitle: 'United States', latitude: 40.7128, longitude: -74.006 },
  { name: 'Dubai', subtitle: 'UAE', latitude: 25.2048, longitude: 55.2708 },
  { name: 'Tokyo', subtitle: 'Japan', latitude: 35.6762, longitude: 139.6503 },
];

export interface WeatherCityPickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export const WeatherCityPickerModal: React.FC<WeatherCityPickerModalProps> = ({
  visible,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodedCity[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      return;
    }
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      searchWeatherCities(clean)
        .then(setResults)
        .finally(() => setSearching(false));
    }, 260);
    return () => clearTimeout(t);
  }, [visible, query]);

  const handleSelect = async (city: WeatherCity) => {
    hapticSelection();
    await updateSavedWeatherCity(city);
    onClose();
  };

  const listToRender = query.trim().length >= 2 ? results : QUICK_CITIES;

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
              <Text style={styles.title}>Weather City</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.searchRow}>
              <Ionicons name="search" size={16} color={COLORS.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search any city…"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
                autoFocus
                returnKeyType="search"
              />
              {query.length > 0 && (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    setQuery('');
                  }}
                >
                  <Ionicons
                    name="close-circle"
                    size={16}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
              )}
            </View>

            {searching ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={COLORS.textPrimary} />
              </View>
            ) : (
              <ScrollView
                style={styles.list}
                contentContainerStyle={styles.listContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.sectionLabel}>
                  {query.trim().length >= 2 ? 'Search Results' : 'Popular Cities'}
                </Text>
                {listToRender.length === 0 ? (
                  <Text style={styles.emptyText}>No matching cities found</Text>
                ) : (
                  listToRender.map((c, idx) => (
                    <Pressable
                      key={`${c.name}-${c.latitude}-${idx}`}
                      style={styles.cityRow}
                      onPress={() =>
                        handleSelect({
                          name: c.name,
                          latitude: c.latitude,
                          longitude: c.longitude,
                        })
                      }
                    >
                      <Ionicons
                        name="location-outline"
                        size={17}
                        color={COLORS.textSecondary}
                      />
                      <View style={styles.flexOne}>
                        <Text style={styles.cityName} numberOfLines={1}>
                          {c.name}
                        </Text>
                        {Boolean(c.subtitle) && (
                          <Text style={styles.citySub} numberOfLines={1}>
                            {c.subtitle}
                          </Text>
                        )}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={15}
                        color={COLORS.textMuted}
                      />
                    </Pressable>
                  ))
                )}
              </ScrollView>
            )}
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
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.34)',
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14.5,
  },
  loadingWrap: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  list: {
    maxHeight: 280,
  },
  listContent: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    color: COLORS.textMuted,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.20)',
  },
  flexOne: { flex: 1 },
  cityName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  citySub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 18,
  },
});
