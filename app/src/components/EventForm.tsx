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
import { colors, fonts } from '../theme/tokens';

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
        placeholderTextColor={colors.muted}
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
        placeholderTextColor={colors.muted}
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

      <View style={styles.saveArea}>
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
          <Text
            style={[
              styles.saveButtonText,
              saving ? styles.disabledButtonText : null,
            ]}
          >
            {saving ? 'Guardando…' : 'Guardar evento'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    marginBottom: 8,
  },
  spacedLabel: { marginTop: 24 },
  input: {
    minHeight: 56,
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 17,
    paddingHorizontal: 16,
  },
  descriptionInput: { minHeight: 128, paddingTop: 14 },
  fieldError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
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
    marginTop: 20,
    padding: 14,
  },
  saveArea: {
    borderTopColor: colors.divider,
    borderTopWidth: 1,
    marginTop: 32,
    paddingTop: 20,
  },
  saveButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    borderRadius: 14,
    backgroundColor: colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  saveButtonText: {
    color: colors.onAccent,
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    textAlign: 'center',
  },
  disabledButton: { backgroundColor: colors.disabledBg },
  disabledButtonText: { color: colors.muted },
  pressed: { opacity: 0.86 },
});
