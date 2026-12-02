// Session utilisateur. Le jeton vit uniquement dans expo-secure-store (chiffré par le système)
// et en mémoire pour les appels ; il n'est jamais loggé ni mis dans une URL.
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { api, ApiError, configureHttp, realtime, type User } from '../api';
import { isPushEnabled, registerPush, unregisterPush } from '../notifications/push';

const TOKEN_KEY = 'auth_token';

type AuthState = { status: 'loading' | 'signedOut' | 'signedIn'; user: User | null; token: string | null };

type AuthContextValue = AuthState & {
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const signedOut: AuthState = { status: 'signedOut', user: null, token: null };

async function startPush() {
  if (await isPushEnabled()) await registerPush();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null, token: null });

  // Efface la session locale sans appeler l'API (utilisé aussi sur toute réponse 401).
  const clearLocal = useCallback(async () => {
    configureHttp({ token: null });
    realtime.disconnect();
    setState(signedOut);
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  }, []);

  useEffect(() => {
    configureHttp({ onUnauthorized: () => void clearLocal() });
    (async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
      if (!token) return setState(signedOut);
      configureHttp({ token });
      try {
        setState({ status: 'signedIn', user: await api.me(), token });
      } catch (error) {
        // 401 : clearLocal s'en est chargé. Hors ligne : on garde la session, les écrans afficheront l'erreur.
        if (error instanceof ApiError && error.kind === 'unauthorized') return;
        setState({ status: 'signedIn', user: null, token });
      }
      void startPush();
    })();
  }, [clearLocal]);

  const login = useCallback(async (email: string, password: string) => {
    const { token, user } = await api.login(email, password);
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    configureHttp({ token });
    setState({ status: 'signedIn', user, token });
    void startPush();
  }, []);

  const logout = useCallback(async () => {
    await unregisterPush();
    await api.logout().catch(() => {});
    await clearLocal();
  }, [clearLocal]);

  return <AuthContext.Provider value={{ ...state, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être utilisé sous <AuthProvider>');
  return value;
}
