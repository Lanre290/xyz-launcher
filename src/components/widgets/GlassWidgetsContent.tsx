import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../design-system';
import { useLiveClock } from '../../hooks/useLiveClock';
import {
  ActiveMediaSession,
  SystemControlBridge,
} from '../../native/systemBridge';
import {
  BluetoothBatteryDevice,
  CalendarEventItem,
  DailyAppUsageReport,
  GlassAppWidgetNativeView,
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../../native/widgetsBridge';
import { formatDurationShort } from '../../services/focusAndClipboardService';
import {
  loadPhotoMemories,
  loadQuickNote,
  loadTodos,
  loadWeatherCity,
  savePhotoMemories,
  saveQuickNote,
  saveTodos,
  TodoItem,
  WidgetItemConfig,
} from '../../services/widgetService';
import { hapticLight, hapticSelection } from '../../animations/springs';

export interface WidgetRenderContext {
  batteryPercent: number;
  isCharging: boolean;
  media: ActiveMediaSession | null;
  onPlayPause: () => void;
  onNextTrack: () => void;
  onPreviousTrack: () => void;
  accentColor: string;
}

function formatBytesShort(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${Math.round(bytesPerSec / 1024)} KB/s`;
  }
  return `${Math.max(0, Math.round(bytesPerSec))} B/s`;
}

function weatherCodeToMeta(code: number): {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (code === 0) return { label: 'Clear', icon: 'sunny' };
  if (code <= 3) return { label: 'Partly Cloudy', icon: 'partly-sunny' };
  if (code <= 48) return { label: 'Foggy', icon: 'cloudy' };
  if (code <= 67) return { label: 'Rain', icon: 'rainy' };
  if (code <= 77) return { label: 'Snow', icon: 'snow' };
  if (code <= 82) return { label: 'Showers', icon: 'rainy' };
  return { label: 'Storm', icon: 'thunderstorm' };
}

/* 1. Digital Clock */
const DigitalClockWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const now = useLiveClock();
  const timeLabel = now.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const dateLabel = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return (
    <View style={styles.widgetFill}>
      <Text style={[styles.microTag, { color: accent }]}>CLOCK</Text>
      <Text style={styles.bigTime} numberOfLines={1} adjustsFontSizeToFit>
        {timeLabel}
      </Text>
      <Text style={styles.subText} numberOfLines={1}>
        {dateLabel}
      </Text>
    </View>
  );
};

/* 2. Analog Clock */
const AnalogClockWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const secDeg = now.getSeconds() * 6;
  const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
  const hourDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;

  return (
    <View style={styles.analogWrap}>
      <View style={styles.analogDial}>
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
          <View
            key={deg}
            style={[
              styles.tickWrap,
              { transform: [{ rotate: `${deg}deg` }] },
            ]}
          >
            <View
              style={[
                styles.tickMark,
                deg % 90 === 0 && styles.tickMarkMajor,
              ]}
            />
          </View>
        ))}

        {/* Hour Hand */}
        <View
          style={[
            styles.handWrap,
            { transform: [{ rotate: `${hourDeg}deg` }] },
          ]}
        >
          <View style={styles.hourHand} />
        </View>
        {/* Minute Hand */}
        <View
          style={[
            styles.handWrap,
            { transform: [{ rotate: `${minDeg}deg` }] },
          ]}
        >
          <View style={styles.minHand} />
        </View>
        {/* Second Hand */}
        <View
          style={[
            styles.handWrap,
            { transform: [{ rotate: `${secDeg}deg` }] },
          ]}
        >
          <View style={[styles.secHand, { backgroundColor: accent }]} />
        </View>
        <View style={[styles.centerPin, { backgroundColor: accent }]} />
      </View>
    </View>
  );
};

/* 3. Weather (Open-Meteo, no API key required) */
const WeatherWidget: React.FC = () => {
  const [city, setCity] = useState('Lagos');
  const [temp, setTemp] = useState<number | null>(null);
  const [hi, setHi] = useState<number | null>(null);
  const [lo, setLo] = useState<number | null>(null);
  const [code, setCode] = useState<number>(1);

  useEffect(() => {
    let active = true;
    loadWeatherCity().then(async (saved) => {
      if (!active) return;
      setCity(saved.name);
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${saved.latitude}&longitude=${saved.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
        const res = await fetch(url);
        const json = await res.json();
        if (!active) return;
        if (typeof json?.current?.temperature_2m === 'number') {
          setTemp(Math.round(json.current.temperature_2m));
          setCode(json.current.weather_code ?? 1);
        }
        if (Array.isArray(json?.daily?.temperature_2m_max)) {
          setHi(Math.round(json.daily.temperature_2m_max[0]));
          setLo(Math.round(json.daily.temperature_2m_min[0]));
        }
      } catch {
        // Offline fallback gracefully shows dash
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const meta = weatherCodeToMeta(code);

  return (
    <View style={styles.widgetFill}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {city}
        </Text>
        <Ionicons name={meta.icon} size={20} color="#FDE047" />
      </View>
      <Text style={styles.bigTemp}>{temp != null ? `${temp}°` : '--°'}</Text>
      <View>
        <Text style={styles.subText} numberOfLines={1}>
          {meta.label}
        </Text>
        {hi != null && lo != null && (
          <Text style={styles.mutedText}>
            H:{hi}° L:{lo}°
          </Text>
        )}
      </View>
    </View>
  );
};

/* 4. Battery & Bluetooth Device Batteries */
const BatteryWidget: React.FC<{
  batteryPercent: number;
  isCharging: boolean;
}> = ({ batteryPercent, isCharging }) => {
  const [btDevices, setBtDevices] = useState<BluetoothBatteryDevice[]>([]);

  useEffect(() => {
    if (!isWidgetsModuleAvailable) return;
    WidgetsBridge.getBluetoothDeviceBatteries()
      .then(setBtDevices)
      .catch(() => {});
  }, []);

  const pct = batteryPercent >= 0 ? batteryPercent : 0;
  const barColor =
    isCharging ? '#4ADE80' : pct <= 20 ? '#F87171' : '#38BDF8';

  return (
    <View style={styles.widgetFill}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>Battery</Text>
        <Ionicons
          name={isCharging ? 'flash' : 'battery-half'}
          size={17}
          color={barColor}
        />
      </View>
      <Text style={styles.bigMetric}>
        {batteryPercent >= 0 ? `${batteryPercent}%` : '--%'}
      </Text>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${Math.max(4, Math.min(100, pct))}%`, backgroundColor: barColor },
          ]}
        />
      </View>
      {btDevices.length > 0 ? (
        <Text style={styles.mutedText} numberOfLines={1}>
          {btDevices[0].name}: {btDevices[0].batteryPercent}%
        </Text>
      ) : (
        <Text style={styles.mutedText} numberOfLines={1}>
          {isCharging ? 'Charging' : 'Galaxy Device'}
        </Text>
      )}
    </View>
  );
};

/* 5. Calendar & Upcoming Events */
const CalendarEventsWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [hasPerm, setHasPerm] = useState<boolean>(false);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);

  const loadEvents = async () => {
    const granted = await WidgetsBridge.hasCalendarPermission();
    setHasPerm(granted);
    if (granted) {
      const list = await WidgetsBridge.getUpcomingCalendarEvents(3);
      setEvents(list);
    }
  };

  useEffect(() => {
    if (isWidgetsModuleAvailable) {
      loadEvents();
    }
  }, []);

  const today = new Date();
  const dayName = today.toLocaleDateString(undefined, { weekday: 'short' });
  const dayNum = today.getDate();

  return (
    <View style={styles.widgetFill}>
      <View style={styles.rowBetween}>
        <View style={styles.rowGap}>
          <Text style={[styles.microTag, { color: accent }]}>
            {dayName.toUpperCase()} {dayNum}
          </Text>
          <Text style={styles.cardTitle}>Upcoming</Text>
        </View>
        {!hasPerm && isWidgetsModuleAvailable && (
          <Pressable
            onPress={async () => {
              hapticLight();
              const ok = await WidgetsBridge.requestCalendarPermission();
              if (ok) loadEvents();
            }}
            style={styles.miniActionPill}
          >
            <Text style={styles.miniActionText}>Allow</Text>
          </Pressable>
        )}
      </View>

      {events.length === 0 ? (
        <Text style={styles.mutedText}>
          {hasPerm
            ? 'No upcoming events in the next 7 days'
            : 'Tap Allow to display your Android calendar events'}
        </Text>
      ) : (
        <View style={styles.eventList}>
          {events.slice(0, 3).map((ev) => {
            const timeStr = ev.allDay
              ? 'All day'
              : new Date(ev.startMs).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                });
            return (
              <View key={ev.id} style={styles.eventRow}>
                <View style={[styles.eventDot, { backgroundColor: accent }]} />
                <Text style={styles.eventTitle} numberOfLines={1}>
                  {ev.title}
                </Text>
                <Text style={styles.eventTime}>{timeStr}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

/* 6. Music Player Widget */
const MusicWidget: React.FC<{
  media: ActiveMediaSession | null;
  onPlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
}> = ({ media, onPlayPause, onNext, onPrev }) => {
  return (
    <View style={styles.musicRow}>
      {media?.artworkUri ? (
        <Image
          source={{ uri: media.artworkUri }}
          style={styles.musicArt}
          resizeMode="cover"
        />
      ) : (
        <View style={styles.musicArtFallback}>
          <Ionicons name="musical-notes" size={24} color={COLORS.textPrimary} />
        </View>
      )}
      <View style={styles.musicMeta}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {media?.title || 'Not Playing'}
        </Text>
        <Text style={styles.mutedText} numberOfLines={1}>
          {media?.artist || 'Start music to control here'}
        </Text>
        <View style={styles.musicControls}>
          <Pressable
            onPress={() => {
              hapticLight();
              onPrev();
            }}
            hitSlop={8}
          >
            <Ionicons name="play-skip-back" size={18} color={COLORS.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => {
              hapticLight();
              onPlayPause();
            }}
            style={styles.musicPlayCircle}
            hitSlop={8}
          >
            <Ionicons
              name={media?.isPlaying ? 'pause' : 'play'}
              size={16}
              color="#0B1120"
            />
          </Pressable>
          <Pressable
            onPress={() => {
              hapticLight();
              onNext();
            }}
            hitSlop={8}
          >
            <Ionicons
              name="play-skip-forward"
              size={18}
              color={COLORS.textPrimary}
            />
          </Pressable>
        </View>
      </View>
    </View>
  );
};

/* 7. Quick Notes */
const QuickNotesWidget: React.FC = () => {
  const [note, setNote] = useState('');

  useEffect(() => {
    loadQuickNote().then(setNote);
  }, []);

  return (
    <View style={styles.widgetFill}>
      <Text style={styles.microTag}>QUICK NOTE</Text>
      <TextInput
        value={note}
        onChangeText={(txt) => {
          setNote(txt);
          saveQuickNote(txt);
        }}
        placeholder="Jot down a note…"
        placeholderTextColor={COLORS.textMuted}
        multiline
        style={styles.noteInput}
      />
    </View>
  );
};

/* 8. Interactive To-Do List */
const TodoListWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [items, setItems] = useState<TodoItem[]>([]);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    loadTodos().then(setItems);
  }, []);

  const persist = (next: TodoItem[]) => {
    setItems(next);
    saveTodos(next);
  };

  const addTodo = () => {
    const clean = draft.trim();
    if (!clean) return;
    hapticSelection();
    persist([{ id: `t-${Date.now()}`, text: clean, done: false }, ...items].slice(0, 6));
    setDraft('');
  };

  return (
    <View style={styles.widgetFill}>
      <View style={styles.todoInputRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Add task…"
          placeholderTextColor={COLORS.textMuted}
          onSubmitEditing={addTodo}
          returnKeyType="done"
          style={styles.todoInput}
        />
        <Pressable onPress={addTodo} style={styles.todoAddBtn}>
          <Ionicons name="add" size={16} color={COLORS.textPrimary} />
        </Pressable>
      </View>
      <View style={styles.todoList}>
        {items.slice(0, 3).map((item) => (
          <Pressable
            key={item.id}
            style={styles.todoRow}
            onPress={() => {
              hapticSelection();
              persist(
                items.map((t) =>
                  t.id === item.id ? { ...t, done: !t.done } : t
                )
              );
            }}
          >
            <Ionicons
              name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
              size={16}
              color={item.done ? accent : COLORS.textSecondary}
            />
            <Text
              style={[styles.todoText, item.done && styles.todoTextDone]}
              numberOfLines={1}
            >
              {item.text}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

/* 9. Quick Actions */
const QuickActionsWidget: React.FC = () => {
  const [torchOn, setTorchOn] = useState(false);

  const actions: Array<{
    id: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    active?: boolean;
    onPress: () => void;
  }> = [
    {
      id: 'torch',
      label: 'Flash',
      icon: torchOn ? 'flashlight' : 'flashlight-outline',
      active: torchOn,
      onPress: async () => {
        hapticLight();
        const next = !torchOn;
        setTorchOn(next);
        await SystemControlBridge.setTorchEnabled(next);
      },
    },
    {
      id: 'camera',
      label: 'Camera',
      icon: 'camera-outline',
      onPress: () => {
        hapticLight();
        SystemControlBridge.openCamera();
      },
    },
    {
      id: 'calc',
      label: 'Calc',
      icon: 'calculator-outline',
      onPress: () => {
        hapticLight();
        SystemControlBridge.openCalculator();
      },
    },
    {
      id: 'voice',
      label: 'Voice',
      icon: 'mic-outline',
      onPress: () => {
        hapticLight();
        WidgetsBridge.openVoiceRecorder();
      },
    },
  ];

  return (
    <View style={styles.quickActionsRow}>
      {actions.map((a) => (
        <Pressable
          key={a.id}
          onPress={a.onPress}
          style={[
            styles.quickActionBtn,
            a.active && styles.quickActionBtnActive,
          ]}
        >
          <Ionicons
            name={a.icon}
            size={20}
            color={a.active ? '#0B1120' : COLORS.textPrimary}
          />
          <Text
            style={[
              styles.quickActionLabel,
              a.active && { color: '#0B1120' },
            ]}
          >
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};

/* 10. Next Alarm */
const AlarmWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [alarmText, setAlarmText] = useState<string>('No alarm set');

  useEffect(() => {
    if (!isWidgetsModuleAvailable) return;
    WidgetsBridge.getNextAlarm()
      .then((info) => {
        if (info?.triggerTimeMs) {
          const d = new Date(info.triggerTimeMs);
          setAlarmText(
            d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          );
        }
      })
      .catch(() => {});
  }, []);

  return (
    <Pressable
      style={styles.alarmRow}
      onPress={() => {
        hapticLight();
        SystemControlBridge.openAlarms();
      }}
    >
      <Ionicons name="alarm-outline" size={20} color={accent} />
      <View style={styles.flexOne}>
        <Text style={styles.microTag}>NEXT ALARM</Text>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {alarmText}
        </Text>
      </View>
    </Pressable>
  );
};

/* 11. Network Monitor & Mobile Data Usage */
const NetworkDataWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [transport, setTransport] = useState('Wi-Fi');
  const [downSpeed, setDownSpeed] = useState('0 KB/s');
  const [mobileUsage, setMobileUsage] = useState('0 MB');
  const prevRef = useRef<{ rx: number; ts: number } | null>(null);

  useEffect(() => {
    if (!isWidgetsModuleAvailable) return;
    let active = true;
    const poll = async () => {
      const snap = await WidgetsBridge.getNetworkSnapshot();
      if (!active) return;
      setTransport(snap.transport);
      setMobileUsage(formatBytesShort(snap.mobileTotalBytes));
      if (prevRef.current && snap.timestampMs > prevRef.current.ts) {
        const dt = (snap.timestampMs - prevRef.current.ts) / 1000;
        const drx = Math.max(0, snap.totalRxBytes - prevRef.current.rx);
        setDownSpeed(formatSpeed(drx / dt));
      }
      prevRef.current = { rx: snap.totalRxBytes, ts: snap.timestampMs };
    };
    poll();
    const t = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  return (
    <View style={styles.widgetFill}>
      <View style={styles.rowBetween}>
        <Text style={[styles.microTag, { color: accent }]}>
          {transport.toUpperCase()}
        </Text>
        <Ionicons name="speedometer-outline" size={16} color={accent} />
      </View>
      <Text style={styles.bigMetric} numberOfLines={1} adjustsFontSizeToFit>
        {downSpeed}
      </Text>
      <Text style={styles.mutedText} numberOfLines={1}>
        Mobile: {mobileUsage}
      </Text>
    </View>
  );
};

/* 12. Photo Memories */
const PhotoMemoriesWidget: React.FC = () => {
  const [photos, setPhotos] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    loadPhotoMemories().then(setPhotos);
  }, []);

  useEffect(() => {
    if (photos.length <= 1) return;
    const t = setInterval(() => {
      setIdx((i) => (i + 1) % photos.length);
    }, 8000);
    return () => clearInterval(t);
  }, [photos.length]);

  const handleAddPhoto = async () => {
    hapticLight();
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: true,
    });
    if (!res.canceled && res.assets.length > 0) {
      const uris = res.assets.map((a) => a.uri);
      const next = [...uris, ...photos].slice(0, 12);
      setPhotos(next);
      savePhotoMemories(next);
    }
  };

  if (photos.length === 0) {
    return (
      <Pressable style={styles.photoEmpty} onPress={handleAddPhoto}>
        <Ionicons name="images-outline" size={24} color={COLORS.textSecondary} />
        <Text style={styles.mutedText}>Tap to add Photos</Text>
      </Pressable>
    );
  }

  return (
    <Pressable style={styles.photoFill} onPress={handleAddPhoto}>
      <Image
        source={{ uri: photos[idx % photos.length] }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      />
      <View style={styles.photoTag}>
        <Text style={styles.photoTagText}>Memories</Text>
      </View>
    </Pressable>
  );
};

/* 13. Screen-Time Tracker Widget */
const ScreenTimeWidget: React.FC<{ accent: string }> = ({ accent }) => {
  const [report, setReport] = useState<DailyAppUsageReport | null>(null);

  useEffect(() => {
    if (!isWidgetsModuleAvailable) return;
    WidgetsBridge.getDailyAppUsage().then(setReport).catch(() => {});
  }, []);

  if (!report?.granted) {
    return (
      <Pressable
        style={styles.widgetFill}
        onPress={() => {
          hapticLight();
          WidgetsBridge.openUsageStatsSettings();
        }}
      >
        <Text style={[styles.microTag, { color: accent }]}>SCREEN TIME</Text>
        <Text style={styles.cardTitle}>Allow Usage Access</Text>
        <Text style={styles.mutedText}>Tap to enable real app usage stats</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.widgetFill}>
      <View style={styles.rowBetween}>
        <Text style={[styles.microTag, { color: accent }]}>TODAY</Text>
        <Ionicons name="hourglass-outline" size={15} color={accent} />
      </View>
      <Text style={styles.bigMetric} numberOfLines={1}>
        {formatDurationShort(report.totalScreenTimeMs)}
      </Text>
      <Text style={styles.mutedText} numberOfLines={1}>
        {report.apps[0]
          ? `Top: ${report.apps[0].appName} (${formatDurationShort(report.apps[0].totalTimeMs)})`
          : 'No app usage recorded yet'}
      </Text>
    </View>
  );
};

/* 14. Third-Party Android Widget Host */
const AndroidNativeWidget: React.FC<{ item: WidgetItemConfig }> = ({ item }) => {
  if (!GlassAppWidgetNativeView || !item.androidWidgetId || item.androidWidgetId <= 0) {
    return (
      <View style={styles.photoEmpty}>
        <Ionicons name="cube-outline" size={22} color={COLORS.textSecondary} />
        <Text style={styles.mutedText}>
          {item.androidWidgetLabel || 'Android Widget'}
        </Text>
      </View>
    );
  }
  return (
    <GlassAppWidgetNativeView
      appWidgetId={item.androidWidgetId}
      style={StyleSheet.absoluteFill}
    />
  );
};

export const WidgetContentRenderer: React.FC<{
  item: WidgetItemConfig;
  ctx: WidgetRenderContext;
}> = React.memo(({ item, ctx }) => {
  switch (item.type) {
    case 'digital-clock':
      return <DigitalClockWidget accent={ctx.accentColor} />;
    case 'analog-clock':
      return <AnalogClockWidget accent={ctx.accentColor} />;
    case 'weather':
      return <WeatherWidget />;
    case 'battery':
      return (
        <BatteryWidget
          batteryPercent={ctx.batteryPercent}
          isCharging={ctx.isCharging}
        />
      );
    case 'calendar-events':
      return <CalendarEventsWidget accent={ctx.accentColor} />;
    case 'music':
      return (
        <MusicWidget
          media={ctx.media}
          onPlayPause={ctx.onPlayPause}
          onNext={ctx.onNextTrack}
          onPrev={ctx.onPreviousTrack}
        />
      );
    case 'quick-notes':
      return <QuickNotesWidget />;
    case 'todo-list':
      return <TodoListWidget accent={ctx.accentColor} />;
    case 'quick-actions':
      return <QuickActionsWidget />;
    case 'alarm':
      return <AlarmWidget accent={ctx.accentColor} />;
    case 'network-data':
      return <NetworkDataWidget accent={ctx.accentColor} />;
    case 'screen-time':
      return <ScreenTimeWidget accent={ctx.accentColor} />;
    case 'photo-memories':
      return <PhotoMemoriesWidget />;
    case 'android-widget':
      return <AndroidNativeWidget item={item} />;
    default:
      return null;
  }
});

const styles = StyleSheet.create({
  widgetFill: {
    flex: 1,
    justifyContent: 'space-between',
  },
  flexOne: { flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  microTag: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: COLORS.textSecondary,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  mutedText: {
    fontSize: 11.5,
    color: COLORS.textMuted,
  },
  bigTime: {
    fontSize: 32,
    fontWeight: '300',
    color: COLORS.textPrimary,
    letterSpacing: -0.8,
  },
  bigTemp: {
    fontSize: 36,
    fontWeight: '300',
    color: COLORS.textPrimary,
    letterSpacing: -1,
  },
  bigMetric: {
    fontSize: 26,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  analogWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analogDial: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.42)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickWrap: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    alignItems: 'center',
  },
  tickMark: {
    width: 1.5,
    height: 5,
    marginTop: 4,
    backgroundColor: 'rgba(255,255,255,0.45)',
    borderRadius: 1,
  },
  tickMarkMajor: {
    width: 2,
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  handWrap: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourHand: {
    width: 3,
    height: 24,
    borderRadius: 2,
    backgroundColor: COLORS.textPrimary,
    transform: [{ translateY: -12 }],
  },
  minHand: {
    width: 2,
    height: 34,
    borderRadius: 1.5,
    backgroundColor: COLORS.textPrimary,
    transform: [{ translateY: -17 }],
  },
  secHand: {
    width: 1.5,
    height: 38,
    borderRadius: 1,
    transform: [{ translateY: -16 }],
  },
  centerPin: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  miniActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  miniActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  eventList: {
    gap: 6,
    marginTop: 4,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eventTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  eventTime: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  musicRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  musicArt: {
    width: 72,
    height: 72,
    borderRadius: 14,
  },
  musicArtFallback: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  musicMeta: {
    flex: 1,
    gap: 4,
  },
  musicControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 4,
  },
  musicPlayCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 12.5,
    lineHeight: 17,
    textAlignVertical: 'top',
    marginTop: 4,
    padding: 0,
  },
  todoInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  todoInput: {
    flex: 1,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    color: COLORS.textPrimary,
    fontSize: 12,
  },
  todoAddBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todoList: {
    gap: 5,
    marginTop: 6,
  },
  todoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  todoText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.textPrimary,
  },
  todoTextDone: {
    textDecorationLine: 'line-through',
    color: COLORS.textMuted,
  },
  quickActionsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickActionBtn: {
    flex: 1,
    height: '100%',
    maxHeight: 68,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quickActionBtnActive: {
    backgroundColor: COLORS.textPrimary,
  },
  quickActionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  alarmRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  photoEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoFill: {
    flex: 1,
    margin: -14,
    borderRadius: 24,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  photoTag: {
    alignSelf: 'flex-start',
    margin: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  photoTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
