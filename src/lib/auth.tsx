'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiFetch } from './api';
import type { AuthUser } from './types';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    role?: 'fan' | 'admin';
    adminCode?: string;
  }) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const persistSession = useCallback((nextToken: string, nextUser: AuthUser) => {
    setToken(nextToken);
    setUser(nextUser);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TOKEN_KEY, nextToken);
      window.localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    }
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const savedToken =
      typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null;
    const savedUserRaw =
      typeof window !== 'undefined' ? window.localStorage.getItem(USER_KEY) : null;

    if (!savedToken) {
      setLoading(false);
      return;
    }

    setToken(savedToken);
    if (savedUserRaw) {
      try {
        setUser(JSON.parse(savedUserRaw));
      } catch {
        // ignore
      }
    }

    apiFetch<{ user: AuthUser }>('/api/auth/me', { token: savedToken })
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        window.localStorage.setItem(USER_KEY, JSON.stringify(res.user));
      })
      .catch(() => {
        if (!active) return;
        logout();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        token: null,
      });
      persistSession(res.token, res.user);
      return res.user;
    },
    [persistSession]
  );

  const signup = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      role?: 'fan' | 'admin';
      adminCode?: string;
    }) => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload),
        token: null,
      });
      persistSession(res.token, res.user);
      return res.user;
    },
    [persistSession]
  );

  return (
    <AuthContext.Provider value={{ user, token, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
