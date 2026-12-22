import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EventForm, type EventDraft } from '../../../src/components/EventForm';
import { createLocalEvent } from '../../../src/db/events';
import { useAuth } from '../../../src/auth/AuthProvider';
import { useNetworkStatus } from '../../../src/network/NetworkStatusProvider';
import { useEventSync } from '../../../src/sync/EventSyncProvider';

export default function NewEventScreen() {
  const database = useSQLiteContext();
  const { api, session } = useAuth();
  const { isOnline } = useNetworkStatus();
  const { syncNow } = useEventSync();
  const router = useRouter();

  async function saveEvent(draft: EventDraft) {
    if (!session) throw new Error('No hay una sesión activa.');

    const now = new Date().toISOString();
    await createLocalEvent(database, {
      id: Crypto.randomUUID(),
      userId: session.user.id,
      title: draft.title,
      description: draft.description,
      address: draft.address?.address ?? null,
      latitude: draft.address?.latitude ?? null,
      longitude: draft.address?.longitude ?? null,
      placeId: draft.address?.placeId ?? null,
      createdAt: now,
      updatedAt: now,
    });
    void syncNow();
    AccessibilityInfo.announceForAccessibility('Evento guardado en este teléfono.');
    router.back();
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver a eventos"
            accessibilityHint="Regresa a la lista de eventos."
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed ? styles.pressed : null]}
          >
            <Text style={styles.backText}>Volver a eventos</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.heading}>
            Nuevo evento
          </Text>
          <Text style={styles.intro}>
            Se guardará en este teléfono. La dirección requiere conexión a internet.
          </Text>
          <EventForm api={api} isOnline={isOnline} onSave={saveEvent} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f7fb' },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24 },
  backButton: { justifyContent: 'center', minHeight: 44, alignSelf: 'flex-start' },
  backText: { color: '#174ea6', fontSize: 15, fontWeight: '700' },
  heading: { color: '#13243a', fontSize: 30, fontWeight: '700', marginTop: 8 },
  intro: { color: '#43536a', fontSize: 16, lineHeight: 23, marginTop: 8, marginBottom: 24 },
  pressed: { opacity: 0.82 },
});
