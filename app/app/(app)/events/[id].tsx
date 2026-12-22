import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../src/auth/AuthProvider';
import { getLocalEvent, type LocalEvent } from '../../../src/db/events';
import { useNetworkStatus } from '../../../src/network/NetworkStatusProvider';
import { useEventSync } from '../../../src/sync/EventSyncProvider';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const database = useSQLiteContext();
  const { session } = useAuth();
  const { isOnline } = useNetworkStatus();
  const { syncVersion } = useEventSync();
  const userId = session?.user.id;
  const [event, setEvent] = useState<LocalEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      setLoading(true);
      setLoadError(null);
      if (!userId) {
        setEvent(null);
        setLoading(false);
      } else {
        void getLocalEvent(database, userId, id)
          .then((result) => {
            if (focused) setEvent(result);
          })
          .catch(() => {
            if (focused) setLoadError('No se pudo cargar el evento guardado.');
          })
          .finally(() => {
            if (focused) setLoading(false);
          });
      }
      return () => {
        focused = false;
      };
    }, [database, id, retryKey, syncVersion, userId]),
  );

  const hasSyncError = event?.syncStatus === 'error';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver a eventos"
          accessibilityHint="Regresa a la lista de eventos."
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.backText}>Volver a eventos</Text>
        </Pressable>

        {loading ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator accessibilityLabel="Cargando evento" color="#174ea6" />
            <Text accessibilityRole="progressbar" style={styles.bodyText}>
              Cargando evento…
            </Text>
          </View>
        ) : loadError ? (
          <View style={styles.stateBlock}>
            <Text accessibilityRole="alert" style={styles.errorText}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reintentar cargar evento"
              accessibilityState={{ busy: loading, disabled: loading }}
              disabled={loading}
              onPress={() => setRetryKey((key) => key + 1)}
              style={({ pressed }) => [styles.secondaryButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.secondaryText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : !event ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            Evento no encontrado.
          </Text>
        ) : (
          <View>
            <Text accessibilityRole="header" style={styles.heading}>{event.title}</Text>
            {hasSyncError ? (
              <Text style={styles.status}>Error de sincronización</Text>
            ) : null}
            {event.syncError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>{event.syncError}</Text>
            ) : null}
            {isOnline === false ? (
              <Text accessibilityLiveRegion="polite" style={styles.offlineNotice}>
                Sin conexión. Mostrando los datos guardados en este teléfono.
              </Text>
            ) : null}

            <Text accessibilityRole="header" style={styles.label}>Descripción</Text>
            <Text style={styles.bodyText}>{event.description || 'Sin descripción.'}</Text>

            <Text accessibilityRole="header" style={styles.label}>Dirección</Text>
            <Text style={styles.bodyText}>{event.address || 'Sin dirección.'}</Text>

            <Text accessibilityRole="header" style={styles.label}>Creado</Text>
            <Text style={styles.bodyText}>
              {new Date(event.createdAt).toLocaleString()}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24 },
  backButton: { justifyContent: 'center', minHeight: 44, alignSelf: 'flex-start' },
  backText: { color: '#174ea6', fontSize: 15, fontWeight: '700' },
  heading: { color: '#13243a', fontSize: 30, fontWeight: '700', marginTop: 16 },
  status: { color: '#174ea6', fontSize: 15, fontWeight: '700', marginTop: 10 },
  label: { color: '#13243a', fontSize: 18, fontWeight: '700', marginTop: 26 },
  bodyText: { color: '#43536a', fontSize: 16, lineHeight: 24, marginTop: 8 },
  stateBlock: { marginTop: 28, gap: 12 },
  errorText: { color: '#8a1717', fontSize: 16, lineHeight: 24, marginTop: 16 },
  offlineNotice: {
    color: '#13243a',
    backgroundColor: '#e5e9ef',
    borderRadius: 8,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 20,
    padding: 12,
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderColor: '#174ea6',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  secondaryText: { color: '#174ea6', fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.82 },
});
