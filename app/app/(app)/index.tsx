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
import { colors, fonts } from '../../src/theme/tokens';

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
        <View style={styles.utilityRow}>
          <Text style={styles.email}>{session?.user.email}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={loggingOut ? 'Cerrando sesión' : 'Cerrar sesión'}
            accessibilityHint="Borra los tokens guardados en este dispositivo."
            accessibilityState={{ disabled: loggingOut, busy: loggingOut }}
            disabled={loggingOut}
            onPress={() => void handleLogout()}
            style={({ pressed }) => [
              styles.logoutButton,
              pressed && !loggingOut ? styles.pressedSoft : null,
              loggingOut ? styles.disabledButton : null,
            ]}
          >
            <Text
              style={[
                styles.logoutButtonText,
                loggingOut ? styles.disabledButtonText : null,
              ]}
            >
              {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </Text>
          </Pressable>
        </View>

        {logoutError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.errorBanner}
          >
            {logoutError}
          </Text>
        ) : null}

        <Text accessibilityRole="header" style={styles.heading}>
          Tus eventos
        </Text>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.titleBar}
        />

        {isOnline === false ? (
          <Text accessibilityLiveRegion="polite" style={styles.offlineNotice}>
            Sin conexión. Puedes ver y crear eventos; las direcciones requieren internet.
          </Text>
        ) : null}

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
            <ActivityIndicator accessibilityLabel="Cargando eventos" color={colors.accent} size="large" />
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
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed ? styles.pressedSoft : null,
              ]}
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
                    style={({ pressed }) => [
                      styles.eventRow,
                      hasSyncError ? styles.eventRowError : null,
                      pressed ? styles.eventRowPressed : null,
                    ]}
                  >
                    <View style={styles.eventRowBody}>
                      <Text style={styles.eventTitle}>{event.title}</Text>
                      {hasSyncError ? (
                        <Text style={styles.errorStatus}>Error de sincronización</Text>
                      ) : null}
                      {event.syncError ? (
                        <Text style={styles.eventErrorDetail}>{event.syncError}</Text>
                      ) : null}
                      {event.description ? (
                        <Text style={styles.eventDetail}>{event.description}</Text>
                      ) : null}
                      {event.address ? (
                        <Text style={styles.eventAddress}>{event.address}</Text>
                      ) : null}
                    </View>
                    <Text
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      style={styles.chevron}
                    >
                      ›
                    </Text>
                  </Pressable>
                </Link>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Crear evento"
          accessibilityHint="Abre el formulario para guardar un evento en este teléfono."
          onPress={() => router.push('/(app)/events/new')}
          style={({ pressed }) => [
            styles.createButton,
            pressed ? styles.createButtonPressed : null,
          ]}
        >
          <View style={styles.createButtonContent}>
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.createButtonPlus}
            >
              +
            </Text>
            <Text style={styles.createButtonText}>Crear evento</Text>
          </View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 28 },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  email: {
    flex: 1,
    minWidth: 140,
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 22,
  },
  logoutButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderColor: colors.accent,
    borderWidth: 2,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  logoutButtonText: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    textAlign: 'center',
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 42,
    marginTop: 24,
  },
  titleBar: { width: 56, height: 6, backgroundColor: colors.signal, marginTop: 10 },
  offlineNotice: {
    color: colors.ink,
    backgroundColor: colors.signalSoft,
    borderLeftColor: colors.ink,
    borderLeftWidth: 5,
    borderRadius: 6,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
    marginTop: 24,
    padding: 14,
  },
  stateBlock: { marginTop: 32, gap: 16, alignItems: 'flex-start' },
  stateText: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 17,
    lineHeight: 25,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    lineHeight: 24,
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderColor: colors.accent,
    borderWidth: 2,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  secondaryButtonText: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
  },
  emptyState: {
    borderLeftColor: colors.accent,
    borderLeftWidth: 6,
    borderRadius: 6,
    backgroundColor: colors.accentSoft,
    marginTop: 32,
    padding: 20,
    gap: 10,
  },
  emptyHeading: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 21,
    lineHeight: 28,
  },
  eventList: { marginTop: 28, gap: 14 },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderLeftWidth: 6,
    borderLeftColor: colors.accent,
    borderRadius: 6,
    backgroundColor: colors.surface,
    paddingVertical: 18,
    paddingHorizontal: 16,
  },
  eventRowError: { borderLeftColor: colors.danger },
  eventRowPressed: { backgroundColor: colors.accentSoft },
  eventRowBody: { flex: 1, gap: 6 },
  eventTitle: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 21,
    lineHeight: 28,
  },
  errorStatus: {
    color: colors.danger,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    lineHeight: 21,
  },
  eventErrorDetail: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
  },
  eventDetail: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
  },
  eventAddress: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
  },
  chevron: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 30,
    lineHeight: 34,
    paddingHorizontal: 2,
  },
  errorBanner: {
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderLeftColor: colors.danger,
    borderLeftWidth: 5,
    borderRadius: 6,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
    marginTop: 16,
    padding: 14,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.paper,
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 16,
  },
  createButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 62,
    borderRadius: 14,
    backgroundColor: colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  createButtonPressed: { backgroundColor: '#08493F' },
  createButtonContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  createButtonPlus: {
    color: colors.onAccent,
    fontFamily: fonts.bodyBold,
    fontSize: 28,
    lineHeight: 30,
  },
  createButtonText: {
    color: colors.onAccent,
    fontFamily: fonts.bodyBold,
    fontSize: 19,
    textAlign: 'center',
  },
  pressedSoft: { backgroundColor: colors.accentSoft },
  disabledButton: { backgroundColor: colors.disabledBg, borderColor: colors.border },
  disabledButtonText: { color: colors.muted },
});
