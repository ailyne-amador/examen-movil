import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../src/auth/AuthProvider';
import { ApiError } from '../../../src/api/client';
import {
  getLocalEvent,
  queueLocalEventDeletion,
  removeLocalEvent,
  updateLocalEvent,
  type LocalEvent,
  type RemoteEvent,
} from '../../../src/db/events';
import {
  AddressAutocomplete,
  type AddressSuggestion,
} from '../../../src/components/AddressAutocomplete';
import { useNetworkStatus } from '../../../src/network/NetworkStatusProvider';
import { useEventSync } from '../../../src/sync/EventSyncProvider';

interface EventDraft {
  title: string;
  description: string;
  addressQuery: string;
  addressSelection: AddressSuggestion | null;
}

function addressFromEvent(event: LocalEvent): AddressSuggestion | null {
  if (
    event.address === null ||
    event.latitude === null ||
    event.longitude === null ||
    event.placeId === null
  ) {
    return null;
  }
  return {
    address: event.address,
    latitude: event.latitude,
    longitude: event.longitude,
    placeId: event.placeId,
  };
}

function draftFromEvent(event: LocalEvent): EventDraft {
  return {
    title: event.title,
    description: event.description ?? '',
    addressQuery: event.address ?? '',
    addressSelection: addressFromEvent(event),
  };
}

function hasChanges(event: LocalEvent, draft: EventDraft): boolean {
  const selectedAddress = draft.addressSelection;
  const addressChanged = selectedAddress
    ? selectedAddress.address !== event.address ||
      selectedAddress.latitude !== event.latitude ||
      selectedAddress.longitude !== event.longitude ||
      selectedAddress.placeId !== event.placeId
    : draft.addressQuery.trim() !== (event.address ?? '');

  return (
    draft.title.trim() !== event.title ||
    (draft.description.trim() || null) !== event.description ||
    addressChanged
  );
}

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const database = useSQLiteContext();
  const { api, session } = useAuth();
  const { isOnline } = useNetworkStatus();
  const { syncNow, syncVersion } = useEventSync();
  const userId = session?.user.id;
  const [event, setEvent] = useState<LocalEvent | null>(null);
  const eventRef = useRef<LocalEvent | null>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const draftRef = useRef<EventDraft | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      setLoading(true);
      setLoadError(null);
      if (!userId) {
        eventRef.current = null;
        draftRef.current = null;
        setEvent(null);
        setDraft(null);
        setLoading(false);
      } else {
        void getLocalEvent(database, userId, id)
          .then((result) => {
            if (!focused) return;
            const previousEvent = eventRef.current;
            const previousDraft = draftRef.current;
            if (
              !result ||
              !previousEvent ||
              previousEvent.id !== result.id ||
              !previousDraft ||
              !hasChanges(previousEvent, previousDraft)
            ) {
              const nextDraft = result ? draftFromEvent(result) : null;
              draftRef.current = nextDraft;
              setDraft(nextDraft);
            }
            eventRef.current = result;
            setEvent(result);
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

  const hasUnsavedChanges = Boolean(event && draft && hasChanges(event, draft));
  const canEdit = Boolean(
    event && (event.syncStatus !== 'synced' || isOnline === true),
  );

  function updateDraft(patch: Partial<EventDraft>) {
    const current = draftRef.current;
    if (!current || saving || deleting) return;
    const next = { ...current, ...patch };
    draftRef.current = next;
    setDraft(next);
    setTitleError(null);
    setAddressError(null);
    setSaveError(null);
  }

  const attemptBack = useCallback(() => {
    if (saving || deleting) return;
    if (!hasUnsavedChanges) {
      router.back();
      return;
    }
    Alert.alert(
      'Cambios sin guardar',
      'Si sales ahora, perderás los cambios que escribiste.',
      [
        { text: 'Seguir editando', style: 'cancel' },
        {
          text: 'Salir sin guardar',
          style: 'destructive',
          onPress: () => router.back(),
        },
      ],
    );
  }, [deleting, hasUnsavedChanges, router, saving]);

  useEffect(() => {
    if (!hasUnsavedChanges && !saving && !deleting) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (saving || deleting) return true;
      if (!hasUnsavedChanges) return false;
      attemptBack();
      return true;
    });
    return () => subscription.remove();
  }, [attemptBack, deleting, hasUnsavedChanges, saving]);

  async function saveChanges() {
    if (!event || !draft || !userId || saving || deleting || !canEdit) return;

    const normalizedTitle = draft.title.trim();
    const normalizedDescription = draft.description.trim() || null;
    const normalizedAddress = draft.addressQuery.trim();
    const nextTitleError = normalizedTitle.length === 0
      ? 'Escribe un título para el evento.'
      : null;
    const nextAddressError = normalizedAddress && !draft.addressSelection
      ? 'Elige una sugerencia o borra el texto de dirección.'
      : null;
    setTitleError(nextTitleError);
    setAddressError(nextAddressError);
    setSaveError(null);

    if (nextTitleError || nextAddressError) {
      AccessibilityInfo.announceForAccessibility(
        [nextTitleError, nextAddressError].filter(Boolean).join(' '),
      );
      return;
    }
    if (!hasChanges(event, draft)) return;

    const selectedAddress = normalizedAddress ? draft.addressSelection : null;
    const values = {
      title: normalizedTitle,
      description: normalizedDescription,
      address: selectedAddress?.address ?? null,
      latitude: selectedAddress?.latitude ?? null,
      longitude: selectedAddress?.longitude ?? null,
      placeId: selectedAddress?.placeId ?? null,
    };

    setSaving(true);
    try {
      let savedEvent: LocalEvent;
      if (event.syncStatus === 'synced') {
        if (isOnline !== true) {
          throw new Error('Necesitas internet para editar un evento sincronizado.');
        }
        const remote = await api.request<RemoteEvent>(
          `/events/${encodeURIComponent(event.id)}`,
          { method: 'PATCH', auth: true, body: values },
        );
        await updateLocalEvent(
          database,
          userId,
          event.id,
          values,
          remote.updatedAt,
          'synced',
        );
        savedEvent = { ...event, ...remote, syncStatus: 'synced', syncError: null };
      } else {
        const updatedAt = new Date().toISOString();
        await updateLocalEvent(
          database,
          userId,
          event.id,
          values,
          updatedAt,
          'pending',
        );
        savedEvent = {
          ...event,
          ...values,
          updatedAt,
          syncStatus: 'pending',
          syncError: null,
        };
      }

      const nextDraft = draftFromEvent(savedEvent);
      eventRef.current = savedEvent;
      draftRef.current = nextDraft;
      setEvent(savedEvent);
      setDraft(nextDraft);
      setEditingTitle(false);
      setEditingDescription(false);
      setEditingAddress(false);
      setTitleError(null);
      setAddressError(null);
      setSaveError(null);
      AccessibilityInfo.announceForAccessibility('Cambios guardados.');
      if (savedEvent.syncStatus === 'pending') void syncNow();
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : 'No se pudieron guardar los cambios. Inténtalo de nuevo.';
      setSaveError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setSaving(false);
    }
  }

  function cancelAddressEdit() {
    if (!event) return;
    const originalAddress = addressFromEvent(event);
    updateDraft({
      addressQuery: event.address ?? '',
      addressSelection: originalAddress,
    });
    setEditingAddress(false);
  }

  async function openMap() {
    if (
      !event?.address ||
      event.latitude === null ||
      event.longitude === null ||
      editingAddress
    ) {
      return;
    }
    setMapError(null);
    try {
      await Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${event.latitude},${event.longitude}`,
      );
    } catch {
      const message = 'No se pudo abrir la aplicación de mapas.';
      setMapError(message);
      AccessibilityInfo.announceForAccessibility(message);
    }
  }

  function confirmDelete() {
    if (!event || !canEdit || saving || deleting) return;
    Alert.alert(
      'Eliminar evento',
      `¿Quieres eliminar “${event.title}”? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => void deleteEvent(),
        },
      ],
    );
  }

  async function deleteEvent() {
    if (!event || !userId || deleting) return;
    setDeleting(true);
    setSaveError(null);
    try {
      const current = await getLocalEvent(database, userId, event.id);
      if (!current) {
        router.back();
        return;
      }
      if (current.syncStatus === 'synced') {
        if (isOnline !== true) {
          throw new Error('Necesitas internet para eliminar un evento sincronizado.');
        }
        try {
          await api.request<void>(`/events/${encodeURIComponent(current.id)}`, {
            method: 'DELETE',
            auth: true,
          });
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
        const removed = await removeLocalEvent(
          database,
          userId,
          current.id,
          'synced',
        );
        if (!removed) throw new Error('El evento cambió antes de eliminarse.');
      } else {
        const result = await queueLocalEventDeletion(
          database,
          userId,
          current.id,
        );
        if (!result) throw new Error('El evento cambió antes de eliminarse.');
        if (result === 'queued' && isOnline === true) void syncNow();
      }
      AccessibilityInfo.announceForAccessibility('Evento eliminado.');
      router.back();
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : 'No se pudo eliminar el evento. Inténtalo de nuevo.';
      setSaveError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setDeleting(false);
    }
  }

  const hasSyncError = event?.syncStatus === 'error';
  const readOnlyOffline = event?.syncStatus === 'synced' && isOnline !== true;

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
            accessible
            accessibilityRole="button"
            accessibilityLabel="Volver a eventos"
            accessibilityHint="Regresa a la lista de eventos. Si hay cambios sin guardar, te preguntará antes de salir."
            accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
            disabled={saving || deleting}
            onPress={attemptBack}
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
                accessible
                accessibilityRole="button"
                accessibilityLabel="Reintentar cargar evento"
                accessibilityHint="Vuelve a leer el evento guardado en este teléfono."
                accessibilityState={{ busy: loading, disabled: loading }}
                disabled={loading}
                onPress={() => setRetryKey((key) => key + 1)}
                style={({ pressed }) => [styles.secondaryButton, pressed ? styles.pressed : null]}
              >
                <Text style={styles.secondaryText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : !event || !draft ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              Evento no encontrado.
            </Text>
          ) : (
            <View>
              {editingTitle ? (
                <TextInput
                  accessibilityLabel="Título del evento"
                  accessibilityHint={titleError ?? 'Campo obligatorio, hasta 120 caracteres.'}
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  autoCapitalize="sentences"
                  autoComplete={Platform.OS === 'ios' ? undefined : 'off'}
                  autoCorrect
                  autoFocus
                  editable={!saving && !deleting}
                  keyboardType="default"
                  maxLength={120}
                  onChangeText={(value) => updateDraft({ title: value })}
                  onSubmitEditing={() => setEditingTitle(false)}
                  returnKeyType="done"
                  style={[styles.heading, styles.titleInput]}
                  textContentType={Platform.OS === 'ios' ? 'none' : undefined}
                  value={draft.title}
                />
              ) : canEdit ? (
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`Título: ${event.title}. Toca para editar el título.`}
                  accessibilityHint="Abre el campo para cambiar el título."
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  disabled={saving || deleting}
                  onPress={() => setEditingTitle(true)}
                  style={({ pressed }) => [styles.editableLine, pressed ? styles.pressed : null]}
                >
                  <Text accessibilityRole="header" style={styles.heading}>{event.title}</Text>
                  <Text
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={styles.pencil}
                  >
                    ✎
                  </Text>
                </Pressable>
              ) : (
                <Text accessibilityRole="header" style={styles.heading}>{event.title}</Text>
              )}
              {titleError ? (
                <Text accessibilityRole="alert" style={styles.fieldError}>
                  {titleError}
                </Text>
              ) : null}

              {hasSyncError ? (
                <Text style={styles.status}>Error de sincronización</Text>
              ) : null}
              {event.syncError ? (
                <Text accessibilityRole="alert" style={styles.errorText}>{event.syncError}</Text>
              ) : null}
              {isOnline === false ? (
                <Text accessibilityLiveRegion="polite" style={styles.offlineNotice}>
                  {readOnlyOffline
                    ? 'Sin conexión. Este evento ya sincronizado está en solo lectura.'
                    : 'Sin conexión. Los cambios de este evento se sincronizarán cuando vuelva internet.'}
                </Text>
              ) : readOnlyOffline && isOnline === null ? (
                <Text accessibilityLiveRegion="polite" style={styles.offlineNotice}>
                  Se necesita conexión para editar o eliminar este evento sincronizado.
                </Text>
              ) : null}

              <Text accessibilityRole="header" style={styles.label}>Descripción</Text>
              {editingDescription ? (
                <TextInput
                  accessibilityLabel="Descripción del evento"
                  accessibilityHint="Opcional, hasta 2000 caracteres."
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  autoCapitalize="sentences"
                  autoComplete={Platform.OS === 'ios' ? undefined : 'off'}
                  autoCorrect
                  editable={!saving && !deleting}
                  keyboardType="default"
                  maxLength={2000}
                  multiline
                  onChangeText={(value) => updateDraft({ description: value })}
                  returnKeyType="default"
                  style={[styles.input, styles.descriptionInput]}
                  textAlignVertical="top"
                  textContentType={Platform.OS === 'ios' ? 'none' : undefined}
                  value={draft.description}
                />
              ) : canEdit ? (
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={draft.description.trim()
                    ? 'Toca para editar la descripción'
                    : 'Añadir descripción'}
                  accessibilityHint="Abre el campo para cambiar la descripción."
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  disabled={saving || deleting}
                  onPress={() => setEditingDescription(true)}
                  style={({ pressed }) => [styles.editableLine, styles.descriptionLine, pressed ? styles.pressed : null]}
                >
                  <Text style={styles.bodyText}>
                    {draft.description.trim() || 'Añadir descripción'}
                  </Text>
                  <Text
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={styles.pencil}
                  >
                    ✎
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.bodyText}>{event.description || 'Sin descripción.'}</Text>
              )}

              <Text accessibilityRole="header" style={styles.label}>Dirección</Text>
              {editingAddress ? (
                <View>
                  <AddressAutocomplete
                    api={api}
                    error={addressError ?? undefined}
                    isOnline={isOnline}
                    onQueryChange={(value) => updateDraft({
                      addressQuery: value,
                      addressSelection: null,
                    })}
                    onSelectionChange={(selection) => updateDraft({
                      addressSelection: selection,
                    })}
                    query={draft.addressQuery}
                    selected={draft.addressSelection}
                  />
                  <Pressable
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel="Cancelar edición de dirección"
                    accessibilityHint="Recupera la dirección guardada."
                    accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                    disabled={saving || deleting}
                    onPress={cancelAddressEdit}
                    style={({ pressed }) => [styles.secondaryButton, styles.cancelAddressButton, pressed ? styles.pressed : null]}
                  >
                    <Text style={styles.secondaryText}>Cancelar</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <Text style={styles.bodyText}>{event.address || 'Sin dirección.'}</Text>
                  {canEdit ? (
                    <Pressable
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={event.address ? 'Editar dirección' : 'Añadir dirección'}
                      accessibilityHint="Busca y elige una sugerencia de dirección."
                      accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                      disabled={saving || deleting}
                      onPress={() => {
                        setEditingAddress(true);
                        setAddressError(null);
                      }}
                      style={({ pressed }) => [styles.secondaryButton, styles.inlineButton, pressed ? styles.pressed : null]}
                    >
                      <Text style={styles.secondaryText}>
                        {event.address ? 'Editar dirección' : 'Añadir dirección'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {event.address && event.latitude !== null && event.longitude !== null ? (
                    <Pressable
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel="Ver ubicación en el mapa"
                      accessibilityHint="Abre la aplicación de mapas con las coordenadas guardadas."
                      accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                      disabled={saving || deleting}
                      onPress={() => void openMap()}
                      style={({ pressed }) => [styles.secondaryButton, styles.inlineButton, pressed ? styles.pressed : null]}
                    >
                      <Text style={styles.secondaryText}>Ver en mapa</Text>
                    </Pressable>
                  ) : null}
                </>
              )}

              {mapError ? (
                <Text accessibilityRole="alert" style={styles.errorText}>{mapError}</Text>
              ) : null}

              {hasUnsavedChanges && canEdit ? (
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={saving ? 'Guardando cambios' : 'Guardar cambios'}
                  accessibilityHint="Guarda los cambios del evento."
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  disabled={saving || deleting}
                  onPress={() => void saveChanges()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && !saving ? styles.pressed : null,
                    saving ? styles.disabledButton : null,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>
                    {saving ? 'Guardando…' : 'Guardar cambios'}
                  </Text>
                </Pressable>
              ) : null}

              {saveError ? (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorBanner}>
                  {saveError}
                </Text>
              ) : null}

              <Text accessibilityRole="header" style={styles.label}>Creado</Text>
              <Text style={styles.bodyText}>{new Date(event.createdAt).toLocaleString()}</Text>

              {canEdit ? (
                <Pressable
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={deleting ? 'Eliminando evento' : 'Eliminar evento'}
                  accessibilityHint="Solicita confirmación antes de eliminar este evento."
                  accessibilityState={{ disabled: saving || deleting, busy: saving || deleting }}
                  disabled={saving || deleting}
                  onPress={confirmDelete}
                  style={({ pressed }) => [
                    styles.deleteButton,
                    pressed && !deleting ? styles.pressed : null,
                    deleting ? styles.disabledButton : null,
                  ]}
                >
                  <Text style={styles.deleteButtonText}>
                    {deleting ? 'Eliminando…' : 'Eliminar evento'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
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
  heading: { color: '#13243a', fontSize: 30, fontWeight: '700', marginTop: 16 },
  titleInput: { minHeight: 56, borderBottomColor: '#174ea6', borderBottomWidth: 2, paddingVertical: 4 },
  status: { color: '#174ea6', fontSize: 15, fontWeight: '700', marginTop: 10 },
  label: { color: '#13243a', fontSize: 18, fontWeight: '700', marginTop: 26 },
  bodyText: { color: '#43536a', fontSize: 16, lineHeight: 24, marginTop: 8 },
  editableLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  descriptionLine: { alignItems: 'flex-start', paddingVertical: 4 },
  pencil: { color: '#174ea6', fontSize: 18, fontWeight: '700' },
  input: {
    minHeight: 48,
    borderColor: '#68778b',
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: '#fff',
    color: '#13243a',
    fontSize: 16,
    paddingHorizontal: 12,
  },
  descriptionInput: { minHeight: 112, paddingTop: 12 },
  stateBlock: { marginTop: 28, gap: 12 },
  errorText: { color: '#8a1717', fontSize: 16, lineHeight: 24, marginTop: 16 },
  fieldError: { color: '#8a1717', fontSize: 14, marginTop: 6 },
  errorBanner: {
    color: '#8a1717',
    backgroundColor: '#fff0f0',
    borderRadius: 8,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 16,
    padding: 12,
  },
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
  inlineButton: { alignSelf: 'flex-start', marginTop: 10 },
  cancelAddressButton: { alignSelf: 'flex-start', marginTop: 8 },
  secondaryText: { color: '#174ea6', fontSize: 16, fontWeight: '700' },
  primaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#174ea6',
    marginTop: 24,
    paddingHorizontal: 16,
  },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  deleteButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#8a1717',
    marginTop: 28,
    paddingHorizontal: 16,
  },
  deleteButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  disabledButton: { backgroundColor: '#536780' },
  pressed: { opacity: 0.82 },
});
