import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { LogIn, ShieldCheck } from 'lucide-react';
import { InlineNotice, PhysicalButton, RitualScreenShell } from '../../components/ui';
import { getAuthMe, getGoogleAuthUrl, logoutSession, type WashyAuthUser } from '../lib/api';
import { useTheme } from '../theme/ThemeProvider';
import { iconTokens, radius, spacing, typography } from '../theme/tokens';

interface AuthContextValue {
  loading: boolean;
  authRequired: boolean;
  authenticated: boolean;
  user: WashyAuthUser | null;
  refreshAuth: () => Promise<void>;
  signInWithGoogle: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  loading: true,
  authRequired: false,
  authenticated: false,
  user: null,
  refreshAuth: async () => {},
  signInWithGoogle: () => {},
  signOut: async () => {},
});

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

function getInitialAuthError(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('authError');
  if (!code) return null;

  params.delete('authError');
  const nextQuery = params.toString();
  const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);

  if (code === 'unauthorized') {
    return 'Esa cuenta de Google no está autorizada para entrar a este espacio privado.';
  }
  if (code === 'invalid_state') {
    return 'La sesión de acceso expiró. Intenta continuar con Google de nuevo.';
  }
  if (code === 'not_configured') {
    return 'El acceso con Google aún no está configurado en el servidor.';
  }
  return 'No pudimos completar el inicio de sesión con Google. Intenta de nuevo.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<WashyAuthUser | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => getInitialAuthError());

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const me = await getAuthMe();
      setAuthRequired(me.authRequired);
      setAuthenticated(me.authenticated);
      setUser(me.user);
    } catch (err) {
      console.error('Error verificando sesión:', err);
      setErrorMessage('No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const signInWithGoogle = useCallback(() => {
    const url = getGoogleAuthUrl();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.assign(url);
    } else {
      Linking.openURL(url).catch((err) => {
        console.error('No se pudo abrir Google OAuth:', err);
        setErrorMessage('No pudimos abrir el acceso con Google.');
      });
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logoutSession();
      setAuthenticated(false);
      setUser(null);
      await refreshAuth();
    } catch (err) {
      console.error('Error cerrando sesión:', err);
      setErrorMessage('No pudimos cerrar la sesión. Intenta de nuevo.');
    }
  }, [refreshAuth]);

  const value: AuthContextValue = {
    loading,
    authRequired,
    authenticated,
    user,
    refreshAuth,
    signInWithGoogle,
    signOut,
  };

  if (loading) {
    return (
      <AuthContext.Provider value={value}>
        <RitualScreenShell title="Washy">
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        </RitualScreenShell>
      </AuthContext.Provider>
    );
  }

  if (authRequired && !authenticated) {
    return (
      <AuthContext.Provider value={value}>
        <RitualScreenShell title="Washy">
          {errorMessage ? (
            <InlineNotice
              tone="error"
              message={errorMessage}
              onRetry={refreshAuth}
              onDismiss={() => setErrorMessage(null)}
            />
          ) : null}

          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: colors.statusViableBg,
                  borderColor: colors.statusViableBorder,
                },
              ]}
            >
              <ShieldCheck
                size={iconTokens.lg}
                color={colors.statusViableInk}
                strokeWidth={iconTokens.strokeWidth}
              />
            </View>

            <Text style={[typography.section, { color: colors.ink }]} accessibilityRole="header">
              Acceso privado
            </Text>
            <Text style={[typography.body, { color: colors.muted }]}>
              Tu espacio privado de lavado. Inicia sesión con tu cuenta autorizada de Google.
            </Text>

            <PhysicalButton
              label="Continuar con Google"
              variant="primary"
              icon={
                <LogIn
                  size={iconTokens.md}
                  color={colors.onAccent}
                  strokeWidth={iconTokens.strokeWidth}
                />
              }
              onPress={signInWithGoogle}
            />
          </View>
        </RitualScreenShell>
      </AuthContext.Provider>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
