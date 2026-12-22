import { useCallback, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../src/auth/AuthProvider';
import {
  deleteSyncedLocalEvents,
  listLocalEvents,
  type LocalEvent,
} from '../../src/db/events';
import { useEventSync } from '../../src/sync/EventSyncProvider';
import { useNetworkStatus } from '../../src/network/NetworkStatusProvider';

export default function HomeScreen() {
  const database = useSQLiteContext();
  const { logout, session } = useAuth();
  const router = useRouter();
  const { isOnline } = useNetworkStatus();
  const { isSyncing, syncError, syncNow, syncVersion } = useEventSync();
  const userId = session?.user.id;
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      setLoading(true);
      setLoadError(null);

      if (!userId) {
        setEvents([]);
        setLoading(false);
      } else {
        void listLocalEvents(database, userId)
          .then((result) => {
            if (focused) setEvents(result);
          })
          .catch(() => {
            const message = 'No se pudieron cargar los eventos guardados en este teléfono.';
            if (focused) {
              setLoadError(message);
              AccessibilityInfo.announceForAccessibility(message);
            }
          })
          .finally(() => {
            if (focused) setLoading(false);
          });
      }

      return () => {
        focused = false;
      };
    }, [database, reloadKey, syncVersion, userId]),
  );

  async function finishLogout(syncPendingEvents = false) {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(null);
    try {
      if (userId) {
        if (isSyncing || (syncPendingEvents && isOnline === true)) await syncNow();
        await deleteSyncedLocalEvents(database, userId);
      }
      await logout();
    } catch {
      const message = 'No se pudo cerrar la sesión de forma segura. Inténtalo de nuevo.';
      setLogoutError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLogoutError(null);

    let pendingCount = 0;
    if (userId) {
      try {
        const localEvents = await listLocalEvents(database, userId);
        pendingCount = localEvents.filter((event) => event.syncStatus !== 'synced').length;
      } catch {
        const message = 'No se pudo comprobar si quedan eventos pendientes.';
        setLogoutError(message);
        AccessibilityInfo.announceForAccessibility(message);
        return;
      }
    }

    if (pendingCount === 0) {
      await finishLogout();
      return;
    }

    Alert.alert(
      'Eventos sin sincronizar',
      `${pendingCount} ${pendingCount === 1 ? 'evento queda' : 'eventos quedan'} sin sincronizar. Se conservarán para esta cuenta si no se pueden enviar antes de cerrar sesión.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Cerrar sesión',
          style: 'destructive',
          onPress: () => void finishLogout(true),
        },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>
          Tus eventos
        </Text>
        <Text style={styles.email}>{session?.user.email}</Text>

        {isOnline === false ? (
          <Text accessibilityLiveRegion="polite" style={styles.offlineNotice}>
            Sin conexión. Puedes ver y crear eventos; las direcciones requieren internet.
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Crear evento"
          accessibilityHint="Abre el formulario para guardar un evento en este teléfono."
          onPress={() => router.push('/(app)/events/new')}
          style={({ pressed }) => [styles.createButton, pressed ? styles.pressed : null]}
        >
          <View style={styles.createButtonContent}>
            <Text accessibilityElementsHidden style={styles.createButtonPlus}>+</Text>
            <Text style={styles.createButtonText}>Crear evento</Text>
          </View>
        </Pressable>

        {syncError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.errorBanner}
          >
            {syncError}
          </Text>
        ) : null}

        {loading ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator accessibilityLabel="Cargando eventos" color="#174ea6" />
            <Text accessibilityRole="progressbar" style={styles.stateText}>
              Cargando eventos…
            </Text>
          </View>
        ) : loadError ? (
          <View style={styles.stateBlock}>
            <Text accessibilityRole="alert" style={styles.errorText}>
              {loadError}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reintentar cargar eventos"
              accessibilityHint="Vuelve a leer la lista guardada en este teléfono."
              accessibilityState={{ disabled: loading, busy: loading }}
              disabled={loading}
              onPress={() => setReloadKey((key) => key + 1)}
              style={({ pressed }) => [styles.secondaryButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.secondaryButtonText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : events.length === 0 ? (
          <View style={styles.emptyState}>
            <Text accessibilityRole="header" style={styles.emptyHeading}>
              Aún no tienes eventos
            </Text>
            <Text style={styles.stateText}>
              Crea uno para tenerlo disponible en tu lista, incluso sin conexión.
            </Text>
          </View>
        ) : (
          <View style={styles.eventList}>
            {events.map((event) => {
              const hasSyncError = event.syncStatus === 'error';
              return (
                <Link
                  key={event.id}
                  href={{ pathname: '/(app)/events/[id]', params: { id: event.id } }}
                  asChild
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Abrir evento: ${event.title}${hasSyncError ? '. Error de sincronización' : ''}.`}
                    accessibilityHint="Abre el detalle del evento."
                    style={({ pressed }) => [styles.eventRow, pressed ? styles.pressed : null]}
                  >
                    <Text style={styles.eventTitle}>{event.title}</Text>
                    {hasSyncError ? (
                      <Text style={styles.errorStatus}>Error de sincronización</Text>
                    ) : null}
                    {event.syncError ? (
                      <Text style={styles.eventDetail}>{event.syncError}</Text>
                    ) : null}
                    {event.description ? (
                      <Text style={styles.eventDetail}>{event.description}</Text>
                    ) : null}
                    {event.address ? (
                      <Text style={styles.eventDetail}>{event.address}</Text>
                    ) : null}
                  </Pressable>
                </Link>
              );
            })}
          </View>
        )}

        {logoutError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.errorBanner}
          >
            {logoutError}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={loggingOut ? 'Cerrando sesión' : 'Cerrar sesión'}
          accessibilityHint="Borra los tokens guardados en este dispositivo."
          accessibilityState={{ disabled: loggingOut, busy: loggingOut }}
          disabled={loggingOut}
          onPress={() => void handleLogout()}
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && !loggingOut ? styles.pressed : null,
            loggingOut ? styles.disabledLogout : null,
          ]}
        >
          <Text style={styles.logoutButtonText}>
            {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 28 },
  heading: { color: '#13243a', fontSize: 28, fontWeight: '700' },
  email: { color: '#43536a', fontSize: 16, marginTop: 8 },
  offlineNotice: {
    color: '#13243a',
    backgroundColor: '#e5e9ef',
    borderRadius: 8,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 20,
    padding: 12,
  },
  createButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 64,
    borderColor: '#13243a',
    borderWidth: 3,
    borderRadius: 14,
    backgroundColor: '#f2b84b',
    elevation: 7,
    marginTop: 24,
    paddingHorizontal: 20,
    shadowColor: '#13243a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 6,
  },
  createButtonContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  createButtonPlus: { color: '#13243a', fontSize: 28, fontWeight: '700', lineHeight: 32 },
  createButtonText: { color: '#13243a', fontSize: 20, fontWeight: '800' },
  stateBlock: { marginTop: 28, gap: 12 },
  stateText: { color: '#43536a', fontSize: 16, lineHeight: 24 },
  errorText: { color: '#8a1717', fontSize: 16, lineHeight: 24 },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderColor: '#174ea6',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  secondaryButtonText: { color: '#174ea6', fontSize: 16, fontWeight: '700' },
  emptyState: {
    borderColor: '#c4ccd7',
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: '#fff',
    marginTop: 28,
    padding: 18,
    gap: 8,
  },
  emptyHeading: { color: '#13243a', fontSize: 20, fontWeight: '700' },
  eventList: { marginTop: 28, gap: 12 },
  eventRow: {
    borderColor: '#c4ccd7',
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: '#fff',
    padding: 16,
    gap: 8,
  },
  eventTitle: { color: '#13243a', fontSize: 20, fontWeight: '700' },
  errorStatus: { color: '#8a1717', fontSize: 14, fontWeight: '700' },
  eventDetail: { color: '#43536a', fontSize: 15, lineHeight: 22 },
  errorBanner: {
    color: '#8a1717',
    backgroundColor: '#fff0f0',
    borderRadius: 8,
    fontSize: 15,
    marginTop: 16,
    padding: 12,
  },
  logoutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#174ea6',
    marginTop: 24,
    paddingHorizontal: 16,
  },
  logoutButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  disabledLogout: { backgroundColor: '#536780' },
  pressed: { opacity: 0.82 },
});
