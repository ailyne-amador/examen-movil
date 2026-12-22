import { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { validateCredentials, type CredentialErrors } from '../auth/validation';
import { colors, fonts } from '../theme/tokens';

type AuthFormMode = 'login' | 'register';

export function AuthForm({ mode }: { mode: AuthFormMode }) {
  const { login, register, restoreError } = useAuth();
  const passwordInput = useRef<TextInputInstance>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CredentialErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registrationComplete, setRegistrationComplete] = useState(false);
  const isLogin = mode === 'login';

  async function submit() {
    if (submitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    const errors = validateCredentials(normalizedEmail, password);
    setFieldErrors(errors);
    setFormError(null);
    setRegistrationComplete(false);

    if (Object.keys(errors).length > 0) {
      AccessibilityInfo.announceForAccessibility(
        Object.values(errors).join(' '),
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isLogin) {
        await login(normalizedEmail, password);
      } else {
        const user = await register(normalizedEmail, password);
        setEmail(user.email);
        setPassword('');
        setRegistrationComplete(true);
        AccessibilityInfo.announceForAccessibility(
          'Cuenta creada. Ya puedes iniciar sesión.',
        );
      }
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'No se pudo conectar con la API. Revisa la conexión e inténtalo de nuevo.';
      if (error instanceof ApiError) {
        const nextErrors = {
          email: error.fields.email?.[0],
          password: error.fields.password?.[0],
        };
        setFieldErrors(nextErrors);
        setFormError(
          nextErrors.email || nextErrors.password ? null : message,
        );
        AccessibilityInfo.announceForAccessibility(
          [message, nextErrors.email, nextErrors.password]
            .filter(Boolean)
            .join(' '),
        );
      } else {
        setFormError(message);
        AccessibilityInfo.announceForAccessibility(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.masthead}>
            <Text accessibilityRole="header" style={styles.heading}>
              {isLogin ? 'Iniciar sesión' : 'Crear cuenta'}
            </Text>
            <Text style={styles.intro}>
              {isLogin
                ? 'Ingresa con tu correo y contraseña.'
                : 'Regístrate para empezar a gestionar tus eventos.'}
            </Text>
          </View>

          <View style={styles.form}>
            {restoreError && isLogin ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={styles.errorBanner}
              >
                {restoreError}
              </Text>
            ) : null}

            {registrationComplete ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={styles.successBanner}
              >
                Cuenta creada. Ya puedes iniciar sesión.
              </Text>
            ) : null}

            <Text nativeID="email-label" style={styles.label}>
              Correo electrónico
            </Text>
            <TextInput
              accessibilityLabel="Correo electrónico"
              accessibilityHint="Escribe el correo de tu cuenta."
              accessibilityState={{ disabled: submitting }}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              editable={!submitting}
              keyboardType="email-address"
              maxLength={254}
              onChangeText={(value) => {
                setEmail(value);
                setFieldErrors((current) => ({ ...current, email: undefined }));
                setFormError(null);
              }}
              onSubmitEditing={() => passwordInput.current?.focus()}
              placeholder="nombre@ejemplo.com"
              placeholderTextColor={colors.muted}
              returnKeyType="next"
              style={styles.input}
              textContentType="emailAddress"
              value={email}
            />
            {fieldErrors.email ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={styles.fieldError}
              >
                {fieldErrors.email}
              </Text>
            ) : null}

            <Text nativeID="password-label" style={[styles.label, styles.spacedLabel]}>
              Contraseña
            </Text>
            <TextInput
              ref={passwordInput}
              accessibilityLabel="Contraseña"
              accessibilityHint={
                isLogin
                  ? 'Escribe la contraseña de tu cuenta.'
                  : 'Usa entre 8 y 128 caracteres.'
              }
              accessibilityState={{ disabled: submitting }}
              autoCapitalize="none"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              editable={!submitting}
              maxLength={128}
              onChangeText={(value) => {
                setPassword(value);
                setFieldErrors((current) => ({ ...current, password: undefined }));
                setFormError(null);
              }}
              onSubmitEditing={() => void submit()}
              placeholder={isLogin ? 'Tu contraseña' : 'Mínimo 8 caracteres'}
              placeholderTextColor={colors.muted}
              returnKeyType="done"
              secureTextEntry
              style={styles.input}
              textContentType={isLogin ? 'password' : 'newPassword'}
              value={password}
            />
            {fieldErrors.password ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={styles.fieldError}
              >
                {fieldErrors.password}
              </Text>
            ) : null}

            {formError ? (
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.errorBanner, styles.formErrorBanner]}
              >
                {formError}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                submitting
                  ? isLogin
                    ? 'Iniciando sesión'
                    : 'Creando cuenta'
                  : isLogin
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'
              }
              accessibilityHint={
                isLogin
                  ? 'Envía tus credenciales para abrir tu cuenta.'
                  : 'Crea una cuenta con el correo y la contraseña indicados.'
              }
              accessibilityState={{ disabled: submitting, busy: submitting }}
              disabled={submitting}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && !submitting ? styles.pressed : null,
                submitting ? styles.disabledButton : null,
              ]}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  submitting ? styles.disabledButtonText : null,
                ]}
              >
                {submitting
                  ? 'Espera…'
                  : isLogin
                    ? 'Iniciar sesión'
                    : 'Crear cuenta'}
              </Text>
            </Pressable>

            <View style={styles.switchBlock}>
              <Text style={styles.linkPrompt}>
                {isLogin ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}
              </Text>
              <Link href={isLogin ? '/(auth)/register' : '/(auth)/login'} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={isLogin ? 'Crear cuenta' : 'Iniciar sesión'}
                  accessibilityHint={
                    isLogin
                      ? 'Abre el formulario de registro.'
                      : 'Abre el formulario de inicio de sesión.'
                  }
                  style={({ pressed }) => [
                    styles.switchButton,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <Text style={styles.linkText}>
                    {isLogin ? 'Regístrate' : 'Inicia sesión'}
                  </Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  masthead: {
    backgroundColor: colors.ink,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 32,
    borderBottomColor: colors.signal,
    borderBottomWidth: 6,
  },
  heading: {
    color: colors.paper,
    fontFamily: fonts.display,
    fontSize: 31,
    lineHeight: 39,
  },
  intro: {
    color: colors.accentSoft,
    fontFamily: fonts.body,
    fontSize: 17,
    lineHeight: 25,
    marginTop: 12,
  },
  form: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 32 },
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
  fieldError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
  },
  errorBanner: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
    backgroundColor: colors.dangerSoft,
    borderLeftColor: colors.danger,
    borderLeftWidth: 5,
    borderRadius: 6,
    marginBottom: 20,
    padding: 14,
  },
  formErrorBanner: { marginTop: 20, marginBottom: 0 },
  successBanner: {
    color: colors.ink,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    lineHeight: 23,
    backgroundColor: colors.accentSoft,
    borderLeftColor: colors.accent,
    borderLeftWidth: 5,
    borderRadius: 6,
    marginBottom: 20,
    padding: 14,
  },
  primaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    borderRadius: 14,
    backgroundColor: colors.accent,
    marginTop: 28,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: colors.onAccent,
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    textAlign: 'center',
  },
  pressed: { opacity: 0.86 },
  disabledButton: { backgroundColor: colors.disabledBg },
  disabledButtonText: { color: colors.muted },
  switchBlock: { marginTop: 32, gap: 12 },
  linkPrompt: {
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 16,
    textAlign: 'center',
  },
  switchButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    borderColor: colors.accent,
    borderWidth: 2,
    borderRadius: 14,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  linkText: {
    color: colors.accent,
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    textAlign: 'center',
  },
});
