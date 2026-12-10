import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  authApi,
  setUnauthorizedHandler,
  persistToken,
  clearSessionStorage,
  clearMemoryAuth,
  setSessionWritable,
} from '../services/api';
import { disconnectSocket, setSocketAuthToken } from '../services/socket';

const AuthContext = createContext(null);

const RIDE_KEYS = ['genda_active_ride_id', 'active_ride_id', 'genda_active_ride'];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [rider, setRider] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [welcomeVisible, setWelcomeVisible] = useState(false);
  const [pendingVerify, setPendingVerify] = useState(null);

  /** Bumped on every logout so in-flight /auth/me cannot restore the session. */
  const sessionGenRef = useRef(0);
  const tokenRef = useRef(null);
  tokenRef.current = token;

  const logout = async () => {
    sessionGenRef.current += 1;
    setSessionWritable(false);
    // Clear UI immediately so RootNavigator switches to guest stack
    setToken(null);
    setUser(null);
    setRider(null);
    setWelcomeVisible(false);
    setPendingVerify(null);
    setSocketAuthToken('');
    disconnectSocket();
    await clearSessionStorage([...RIDE_KEYS]);
  };

  const logoutRef = useRef(logout);
  logoutRef.current = logout;

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logoutRef.current?.();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    (async () => {
      const gen = sessionGenRef.current;
      try {
        const stored = await AsyncStorage.getItem('token');
        if (!stored) return;
        if (gen !== sessionGenRef.current) return;
        setSessionWritable(true);
        await persistToken(stored);
        if (gen !== sessionGenRef.current) return;
        const { data } = await authApi.me();
        if (gen !== sessionGenRef.current) return;
        const nextToken = data?.data?.token || stored;
        if (data?.data?.token) {
          await persistToken(data.data.token);
          if (gen !== sessionGenRef.current) return;
        }
        // Only mark logged-in after /auth/me succeeds (avoids token-without-user)
        setToken(nextToken);
        setUser(data?.data?.user || null);
        setRider(data?.data?.rider || null);
      } catch (err) {
        if (gen !== sessionGenRef.current) return;
        const status = err?.response?.status;
        disconnectSocket();
        setToken(null);
        setUser(null);
        setRider(null);
        if (status === 401 || status === 403) {
          await clearSessionStorage();
        } else {
          // Network / 5xx: guest UI now; keep disk token for next cold start
          clearMemoryAuth();
        }
      } finally {
        if (gen === sessionGenRef.current) setLoading(false);
        else setLoading(false);
      }
    })();
  }, []);

  const login = async (username, password) => {
    try {
      const { data } = await authApi.login({ username, password });
      sessionGenRef.current += 1;
      setSessionWritable(true);
      await persistToken(data.data.token);
      setToken(data.data.token);
      setUser(data.data.user);
      setRider(data.data.rider);
      setPendingVerify(null);
      setWelcomeVisible(true);
      disconnectSocket();
      return data.data;
    } catch (err) {
      const payload = err?.response?.data?.data;
      if (payload?.needs_email_verification) {
        setPendingVerify(payload);
        return payload;
      }
      throw err;
    }
  };

  const register = async (payload) => {
    const { data } = await authApi.register(payload);
    if (data.data?.needs_email_verification) {
      setPendingVerify(data.data);
      return data.data;
    }
    sessionGenRef.current += 1;
    setSessionWritable(true);
    await persistToken(data.data.token);
    setToken(data.data.token);
    setUser(data.data.user);
    setRider(data.data.rider || null);
    setWelcomeVisible(true);
    disconnectSocket();
    return data.data;
  };

  const completeVerifiedLogin = async (session) => {
    if (!session?.token) return;
    sessionGenRef.current += 1;
    setSessionWritable(true);
    await persistToken(session.token);
    setToken(session.token);
    setUser(session.user);
    setRider(session.rider || null);
    setPendingVerify(null);
    setWelcomeVisible(true);
    disconnectSocket();
  };

  const clearPendingVerify = () => setPendingVerify(null);

  const refreshMe = async () => {
    const gen = sessionGenRef.current;
    if (!tokenRef.current) return null;
    const { data } = await authApi.me();
    // Logout happened while /auth/me was in flight — do not restore session
    if (gen !== sessionGenRef.current || !tokenRef.current) return null;
    if (data?.data?.token) {
      await persistToken(data.data.token);
      if (gen !== sessionGenRef.current || !tokenRef.current) return null;
      setToken(data.data.token);
    }
    setUser(data.data.user);
    setRider(data.data.rider);
    return data.data;
  };

  const refreshMeRef = useRef(refreshMe);
  refreshMeRef.current = refreshMe;

  useEffect(() => {
    let last = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !tokenRef.current) return;
      const now = Date.now();
      if (now - last < 15000) return;
      last = now;
      refreshMeRef.current?.().catch(() => {});
    });
    return () => sub.remove();
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        rider,
        token,
        loading,
        login,
        register,
        logout,
        setRider,
        setUser,
        refreshMe,
        welcomeVisible,
        dismissWelcome: () => setWelcomeVisible(false),
        pendingVerify,
        setPendingVerify,
        completeVerifiedLogin,
        clearPendingVerify,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
