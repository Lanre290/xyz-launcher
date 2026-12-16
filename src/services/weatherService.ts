import {
  loadWeatherCity,
  saveWeatherCity,
  WeatherCity,
} from './widgetService';

export interface WeatherSnapshot {
  city: string;
  temp: number;
  hi: number | null;
  lo: number | null;
  code: number;
  fetchedAt: number;
}

export interface GeocodedCity extends WeatherCity {
  subtitle: string;
}

let cachedSnapshot: WeatherSnapshot | null = null;
const listeners = new Set<() => void>();

export function subscribeWeatherChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function updateSavedWeatherCity(city: WeatherCity): Promise<void> {
  await saveWeatherCity(city);
  cachedSnapshot = null;
  listeners.forEach((fn) => fn());
}

export async function getLiveWeather(
  forceRefresh = false
): Promise<WeatherSnapshot | null> {
  const saved = await loadWeatherCity();
  if (
    !forceRefresh &&
    cachedSnapshot &&
    cachedSnapshot.city === saved.name &&
    Date.now() - cachedSnapshot.fetchedAt < 15 * 60 * 1000
  ) {
    return cachedSnapshot;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${saved.latitude}&longitude=${saved.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
    const res = await fetch(url);
    const json = await res.json();
    if (typeof json?.current?.temperature_2m === 'number') {
      const snap: WeatherSnapshot = {
        city: saved.name,
        temp: Math.round(json.current.temperature_2m),
        hi: Array.isArray(json?.daily?.temperature_2m_max)
          ? Math.round(json.daily.temperature_2m_max[0])
          : null,
        lo: Array.isArray(json?.daily?.temperature_2m_min)
          ? Math.round(json.daily.temperature_2m_min[0])
          : null,
        code: json.current.weather_code ?? 1,
        fetchedAt: Date.now(),
      };
      cachedSnapshot = snap;
      return snap;
    }
  } catch {
    // Offline fallback
  }
  return cachedSnapshot;
}

export async function searchWeatherCities(
  query: string
): Promise<GeocodedCity[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      clean
    )}&count=6&language=en&format=json`;
    const res = await fetch(url);
    const json = await res.json();
    if (!Array.isArray(json?.results)) return [];
    return json.results.map((r: any) => ({
      name: String(r.name ?? clean),
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      subtitle: [r.admin1, r.country].filter(Boolean).join(', '),
    }));
  } catch {
    return [];
  }
}

export function weatherCodeToDisplay(code: number): {
  label: string;
  icon: 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'snow' | 'thunderstorm';
} {
  if (code === 0) return { label: 'Clear', icon: 'sunny' };
  if (code <= 3) return { label: 'Partly Cloudy', icon: 'partly-sunny' };
  if (code <= 48) return { label: 'Foggy', icon: 'cloudy' };
  if (code <= 67) return { label: 'Rain', icon: 'rainy' };
  if (code <= 77) return { label: 'Snow', icon: 'snow' };
  if (code <= 82) return { label: 'Showers', icon: 'rainy' };
  return { label: 'Storm', icon: 'thunderstorm' };
}
