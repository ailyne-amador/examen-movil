import { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import type { ApiClient } from '../api/client';
import {
  AddressAutocomplete,
  type AddressSuggestion,
} from './AddressAutocomplete';

export interface EventDraft {
  title: string;
  description: string | null;
  address: AddressSuggestion | null;
}

interface EventFormProps {
  api: ApiClient;
  isOnline: boolean | null;
  onSave: (event: EventDraft) => Promise<void>;
}

export function EventForm({ api, isOnline, onSave }: EventFormProps) {
  const descriptionInput = useRef<TextInputInstance>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [address, setAddress] = useState<AddressSuggestion | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (saving) return;

    const normalizedTitle = title.trim();
    const nextTitleError = normalizedTitle.length === 0
      ? 'Escribe un título para el evento.'
      : null;
    const nextAddressError = addressQuery.trim() && !address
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

    setSaving(true);
    try {
      await onSave({
        title: normalizedTitle,
        description: description.trim() || null,
        address,
      });
    } catch {
      const message = 'No se pudo guardar el evento en este teléfono. Inténtalo de nuevo.';
      setSaveError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View>
      <Text nativeID="event-title-label" style={styles.label}>
        Título
      </Text>
      <TextInput
        accessibilityLabel="Título del evento"
        accessibilityHint={titleError ?? 'Campo obligatorio, hasta 120 caracteres.'}
        accessibilityState={{ disabled: saving }}
        autoCapitalize="sentences"
        autoComplete={Platform.OS === 'ios' ? undefined : 'off'}
        autoCorrect
        editable={!saving}
        keyboardType="default"
        maxLength={120}
        onChangeText={(value) => {
          setTitle(value);
          setTitleError(null);
          setSaveError(null);
        }}
        onSubmitEditing={() => descriptionInput.current?.focus()}
        placeholder="Ej. Taller de cerámica"
        returnKeyType="next"
        style={styles.input}
        textContentType={Platform.OS === 'ios' ? 'none' : undefined}
        value={title}
      />
      {titleError ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.fieldError}
        >
          {titleError}
        </Text>
      ) : null}

      <Text nativeID="event-description-label" style={[styles.label, styles.spacedLabel]}>
        Descripción (opcional)
      </Text>
      <TextInput
        ref={descriptionInput}
        accessibilityLabel="Descripción del evento"
        accessibilityHint="Opcional, hasta 2000 caracteres."
        accessibilityState={{ disabled: saving }}
        autoCapitalize="sentences"
        autoComplete={Platform.OS === 'ios' ? undefined : 'off'}
        autoCorrect
        editable={!saving}
        keyboardType="default"
        maxLength={2000}
        multiline
        onChangeText={setDescription}
        placeholder="Añade información útil"
        returnKeyType="default"
        style={[styles.input, styles.descriptionInput]}
        textAlignVertical="top"
        textContentType={Platform.OS === 'ios' ? 'none' : undefined}
        value={description}
      />

      <Text style={[styles.label, styles.spacedLabel]}>Dirección (opcional)</Text>
      <AddressAutocomplete
        api={api}
        error={addressError ?? undefined}
        isOnline={isOnline}
        onQueryChange={(value) => {
          setAddressQuery(value);
          setAddress(null);
          setAddressError(null);
          setSaveError(null);
        }}
        onSelectionChange={setAddress}
        query={addressQuery}
        selected={address}
      />

      {saveError ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.errorBanner}
        >
          {saveError}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saving ? 'Guardando evento' : 'Guardar evento'}
        accessibilityHint="Guarda el evento en este teléfono."
        accessibilityState={{ disabled: saving, busy: saving }}
        disabled={saving}
        onPress={() => void submit()}
        style={({ pressed }) => [
          styles.saveButton,
          pressed && !saving ? styles.pressed : null,
          saving ? styles.disabledButton : null,
        ]}
      >
        <Text style={styles.saveButtonText}>
          {saving ? 'Guardando…' : 'Guardar evento'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: '#13243a', fontSize: 16, fontWeight: '600', marginBottom: 8 },
  spacedLabel: { marginTop: 20 },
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
  fieldError: { color: '#8a1717', fontSize: 14, marginTop: 6 },
  errorBanner: {
    color: '#8a1717',
    backgroundColor: '#fff0f0',
    borderRadius: 8,
    fontSize: 15,
    marginTop: 16,
    padding: 12,
  },
  saveButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#174ea6',
    marginTop: 24,
    paddingHorizontal: 16,
  },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  disabledButton: { backgroundColor: '#536780' },
  pressed: { opacity: 0.82 },
});
