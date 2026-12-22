import { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../src/auth/AuthProvider';

type HealthState = 'checking' | 'online' | 'offline';

export default function HomeScreen() {
  const { api, logout, session } = useAuth();
  const [health, setHealth] = useState<HealthState>('checking');
  const [checking, setChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    try {
      const response = await api.request<{ status: string }>('/health');
      setHealth(response.status === 'ok' ? 'online' : 'offline');
    } catch {
      setHealth('offline');
    } finally {
      setChecking(false);
    }
  }, [api]);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  useEffect(() => {
    if (health !== 'checking') {
      AccessibilityInfo.announceForAccessibility(
        health === 'online' ? 'La API está disponible.' : 'La API no responde.',
      );
    }
  }, [health]);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
    } catch {
      const message = 'No se pudo borrar la sesión guardada. Inténtalo de nuevo.';
      setLogoutError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>
          Sesión iniciada
        </Text>
        <Text style={styles.email}>{session?.user.email}</Text>

        <View style={styles.healthCard}>
          <Text accessibilityRole="header" style={styles.sectionHeading}>
            Conexión con la API
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={styles.healthStatus}
          >
            {health === 'checking'
              ? 'Comprobando disponibilidad…'
              : health === 'online'
                ? 'API disponible'
                : 'Sin conexión con la API'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Comprobar conexión con la API"
            accessibilityHint="Consulta el endpoint de salud de la API."
            accessibilityState={{ disabled: checking, busy: checking }}
            disabled={checking}
            onPress={() => void checkHealth()}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && !checking ? styles.pressed : null,
              checking ? styles.disabledButton : null,
            ]}
          >
            <Text style={styles.secondaryButtonText}>
              {checking ? 'Comprobando…' : 'Comprobar conexión'}
            </Text>
          </Pressable>
        </View>

        {logoutError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.error}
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
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  heading: { color: '#13243a', fontSize: 28, fontWeight: '700' },
  email: { color: '#43536a', fontSize: 16, marginTop: 8 },
  healthCard: {
    borderColor: '#c4ccd7',
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: '#fff',
    marginTop: 32,
    padding: 18,
  },
  sectionHeading: { color: '#13243a', fontSize: 18, fontWeight: '700' },
  healthStatus: { color: '#27394f', fontSize: 16, marginTop: 10 },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderColor: '#174ea6',
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 16,
    paddingHorizontal: 12,
  },
  secondaryButtonText: { color: '#174ea6', fontSize: 16, fontWeight: '700' },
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
  pressed: { opacity: 0.82 },
  disabledButton: { backgroundColor: '#e5e9ef', borderColor: '#68778b' },
  disabledLogout: { backgroundColor: '#536780' },
  error: {
    color: '#8a1717',
    backgroundColor: '#fff0f0',
    borderRadius: 8,
    fontSize: 15,
    marginTop: 16,
    padding: 12,
  },
});
