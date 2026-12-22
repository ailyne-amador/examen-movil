import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth/AuthProvider';
import { colors, fonts } from '../src/theme/tokens';

function RootNavigator() {
  const { session, isRestoringSession } = useAuth();

  if (isRestoringSession) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator
          accessibilityLabel="Cargando sesión"
          color={colors.accent}
          size="large"
        />
        <Text accessibilityRole="progressbar" style={styles.loadingText}>
          Cargando sesión…
        </Text>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: styles.screen }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [fonts.display]: require('../assets/fonts/ArchivoBlack-Regular.ttf'),
    [fonts.body]: require('../assets/fonts/AtkinsonHyperlegible-Regular.ttf'),
    [fonts.bodyBold]: require('../assets/fonts/AtkinsonHyperlegible-Bold.ttf'),
    [fonts.bodyItalic]: require('../assets/fonts/AtkinsonHyperlegible-Italic.ttf'),
  });

  return (
    <SafeAreaProvider style={styles.screen}>
      <StatusBar style="dark" />
      {fontsLoaded || fontError ? (
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator
            accessibilityLabel="Cargando sesión"
            color={colors.accent}
            size="large"
          />
          <Text accessibilityRole="progressbar" style={styles.loadingText}>
            Cargando sesión…
          </Text>
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: colors.paper,
  },
  loadingText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 17,
  },
});
