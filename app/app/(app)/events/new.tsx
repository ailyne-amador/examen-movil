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
import { colors, fonts } from '../../../src/theme/tokens';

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
            style={({ pressed }) => [
              styles.backButton,
              pressed ? styles.backButtonPressed : null,
            ]}
          >
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.backChevron}
            >
              ‹
            </Text>
            <Text style={styles.backText}>Volver a eventos</Text>
          </Pressable>

          <Text accessibilityRole="header" style={styles.heading}>
            Nuevo evento
          </Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.titleBar}
          />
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
  safeArea: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 20 },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    minHeight: 48,
    borderColor: colors.border,
    borderWidth: 1.5,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    gap: 6,
  },
  backButtonPressed: { backgroundColor: colors.accentSoft },
  backChevron: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 24,
    lineHeight: 26,
  },
  backText: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
  },
  heading: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 31,
    lineHeight: 39,
    marginTop: 24,
  },
  titleBar: { width: 52, height: 6, backgroundColor: colors.signal, marginTop: 10 },
  intro: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 16,
    marginBottom: 28,
  },
});
