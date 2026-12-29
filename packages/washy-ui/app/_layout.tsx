import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { AuthProvider, useAuth } from '../src/shared/auth/AuthProvider';
import { useReconciliation } from '../src/shared/hooks/useReconciliation';
import { useReducedMotion } from '../src/shared/hooks/useReducedMotion';
import { ThemeProvider } from '../src/shared/theme/ThemeProvider';

// Exportando el Error Boundary por defecto de Expo Router
export { ErrorBoundary } from 'expo-router';

function AppNavigator() {
  const { loading, authRequired, authenticated } = useAuth();
  const reduceMotion = useReducedMotion();
  const canRunReconcile = !loading && (authenticated || !authRequired);

  useReconciliation(canRunReconcile);

  return (
    <Stack screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : 'default' }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = 'es';
    document.title = 'Washy';
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <AppNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}
