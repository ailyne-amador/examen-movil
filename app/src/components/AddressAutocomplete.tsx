import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError, type ApiClient } from '../api/client';
import { colors, fonts } from '../theme/tokens';

export interface AddressSuggestion {
  address: string;
  latitude: number;
  longitude: number;
  placeId: string;
}

type SearchStatus = 'idle' | 'searching' | 'results' | 'empty' | 'error' | 'offline';

interface AddressAutocompleteProps {
  api: ApiClient;
  isOnline: boolean | null;
  query: string;
  selected: AddressSuggestion | null;
  error?: string;
  onQueryChange: (query: string) => void;
  onSelectionChange: (suggestion: AddressSuggestion | null) => void;
}

export function AddressAutocomplete({
  api,
  isOnline,
  query,
  selected,
  error,
  onQueryChange,
  onSelectionChange,
}: AddressAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const normalizedQuery = query.trim();

  useEffect(() => {
    if (isOnline !== true || selected || normalizedQuery.length < 3) {
      setSuggestions([]);
      setStatus('idle');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setStatus('searching');
      void api
        .request<AddressSuggestion[]>(
          `/addresses/autocomplete?q=${encodeURIComponent(normalizedQuery)}`,
          { auth: true, signal: controller.signal },
        )
        .then((results) => {
          if (controller.signal.aborted) return;
          setSuggestions(results);
          setStatus(results.length > 0 ? 'results' : 'empty');
        })
        .catch((requestError: unknown) => {
          if (controller.signal.aborted) return;
          setSuggestions([]);
          const cannotReachApi = !(requestError instanceof ApiError);
          setErrorMessage(
            cannotReachApi
              ? 'No se pudo conectar con la API. Podrás añadir la dirección cuando vuelva la conexión.'
              : requestError.message,
          );
          setStatus(cannotReachApi ? 'offline' : 'error');
        });
    }, 300);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [api, isOnline, normalizedQuery, retryCount, selected]);

  useEffect(() => {
    if (status === 'results') {
      AccessibilityInfo.announceForAccessibility(
        `${suggestions.length} ${suggestions.length === 1 ? 'sugerencia disponible' : 'sugerencias disponibles'}.`,
      );
    } else if ((status === 'error' || status === 'offline') && errorMessage) {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage, status, suggestions]);

  function changeQuery(value: string) {
    onQueryChange(value);
    onSelectionChange(null);
    setSuggestions([]);
    setStatus('idle');
    setErrorMessage(null);
  }

  function selectSuggestion(suggestion: AddressSuggestion) {
    onQueryChange(suggestion.address);
    onSelectionChange(suggestion);
    setSuggestions([]);
    setStatus('idle');
    AccessibilityInfo.announceForAccessibility(
      `Dirección seleccionada: ${suggestion.address}`,
    );
  }

  const fieldDisabled = isOnline !== true || status === 'offline';
  const helperText =
    isOnline === false
      ? 'Podrás añadir la dirección cuando tengas internet.'
      : isOnline === null
        ? 'Comprobando conexión…'
        : selected
          ? 'Dirección seleccionada.'
          : normalizedQuery.length > 0 && normalizedQuery.length < 3
            ? 'Escribe al menos 3 caracteres para buscar.'
            : null;

  return (
    <View>
      <TextInput
        accessibilityLabel="Dirección"
        accessibilityHint={
          error ??
          (status === 'offline'
            ? 'La API no responde. Reintenta la búsqueda cuando vuelva la conexión.'
            : isOnline === true
              ? 'Escribe al menos 3 caracteres y elige una sugerencia.'
              : helperText ?? 'La dirección requiere conexión a internet.')
        }
        accessibilityState={{ disabled: fieldDisabled }}
        autoCapitalize="sentences"
        autoComplete={Platform.OS === 'ios' ? undefined : 'off'}
        autoCorrect={false}
        editable={!fieldDisabled}
        keyboardType="default"
        maxLength={200}
        onChangeText={changeQuery}
        placeholder="Busca una dirección"
        placeholderTextColor={colors.muted}
        returnKeyType="done"
        style={[styles.input, fieldDisabled ? styles.disabledInput : null]}
        textContentType={Platform.OS === 'ios' ? 'none' : undefined}
        value={query}
      />

      {helperText ? (
        <Text accessibilityLiveRegion="polite" style={styles.helper}>
          {helperText}
        </Text>
      ) : null}
      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.fieldError}
        >
          {error}
        </Text>
      ) : null}

      {isOnline === true && status === 'searching' ? (
        <Text accessibilityLiveRegion="polite" style={styles.helper}>
          Buscando direcciones…
        </Text>
      ) : null}
      {isOnline === true && status === 'empty' ? (
        <Text accessibilityLiveRegion="polite" style={styles.helper}>
          No se encontraron direcciones.
        </Text>
      ) : null}
      {isOnline === true && (status === 'error' || status === 'offline') ? (
        <View>
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.fieldError}
          >
            {errorMessage}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar búsqueda de direcciones"
            accessibilityHint="Vuelve a consultar sugerencias para el texto escrito."
            onPress={() => setRetryCount((count) => count + 1)}
            style={({ pressed }) => [styles.retryButton, pressed ? styles.pressed : null]}
          >
            <Text style={styles.retryText}>Reintentar</Text>
          </Pressable>
        </View>
      ) : null}

      {isOnline === true && status === 'results' ? (
        <View style={styles.suggestionsBox}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion.placeId}
              accessibilityRole="button"
              accessibilityLabel={suggestion.address}
              accessibilityHint="Selecciona esta dirección para el evento."
              onPress={() => selectSuggestion(suggestion)}
              style={({ pressed }) => [
                styles.suggestion,
                pressed ? styles.suggestionPressed : null,
              ]}
            >
              <Text style={styles.suggestionText}>{suggestion.address}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {isOnline === true ? (
        <Text style={styles.attribution}>
          Powered by Geoapify · © OpenStreetMap contributors
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
  disabledInput: { backgroundColor: colors.disabledBg, color: colors.muted },
  helper: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
  },
  fieldError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
  },
  suggestionsBox: {
    marginTop: 10,
    borderColor: colors.accent,
    borderWidth: 2,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  suggestion: {
    minHeight: 52,
    justifyContent: 'center',
    borderBottomColor: colors.divider,
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  suggestionPressed: { backgroundColor: colors.accentSoft },
  suggestionText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
  },
  attribution: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
  },
  retryButton: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderColor: colors.accent,
    borderWidth: 2,
    borderRadius: 12,
    backgroundColor: colors.surface,
    marginTop: 10,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  retryText: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
  },
  pressed: { opacity: 0.86 },
});
