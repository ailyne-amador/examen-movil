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
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text accessibilityRole="header" style={styles.heading}>
            {isLogin ? 'Iniciar sesión' : 'Crear cuenta'}
          </Text>
          <Text style={styles.intro}>
            {isLogin
              ? 'Ingresa con tu correo y contraseña.'
              : 'Regístrate para empezar a gestionar tus eventos.'}
          </Text>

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

          <Text nativeID="password-label" style={[styles.label, styles.passwordLabel]}>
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
              style={styles.errorBanner}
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
            <Text style={styles.primaryButtonText}>
              {submitting
                ? 'Espera…'
                : isLogin
                  ? 'Iniciar sesión'
                  : 'Crear cuenta'}
            </Text>
          </Pressable>

          <View style={styles.linkRow}>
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
                style={styles.textLink}
              >
                <Text style={styles.linkText}>
                  {isLogin ? 'Regístrate' : 'Inicia sesión'}
                </Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f5f7fb' },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  heading: { color: '#13243a', fontSize: 30, fontWeight: '700' },
  intro: { color: '#43536a', fontSize: 16, marginTop: 8, marginBottom: 28 },
  label: { color: '#13243a', fontSize: 16, fontWeight: '600', marginBottom: 8 },
  passwordLabel: { marginTop: 20 },
  input: {
    minHeight: 50,
    borderColor: '#68778b',
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: '#fff',
    color: '#13243a',
    fontSize: 16,
    paddingHorizontal: 14,
  },
  fieldError: { color: '#a61b1b', fontSize: 14, marginTop: 6 },
  errorBanner: {
    color: '#8a1717',
    backgroundColor: '#fff0f0',
    borderRadius: 8,
    fontSize: 15,
    marginBottom: 16,
    padding: 12,
  },
  successBanner: {
    color: '#14532d',
    backgroundColor: '#e9f8ef',
    borderRadius: 8,
    fontSize: 15,
    marginBottom: 16,
    padding: 12,
  },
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
  pressed: { opacity: 0.82 },
  disabledButton: { backgroundColor: '#536780' },
  linkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    minHeight: 44,
  },
  linkPrompt: { color: '#43536a', fontSize: 15 },
  textLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { color: '#174ea6', fontSize: 15, fontWeight: '700' },
});
