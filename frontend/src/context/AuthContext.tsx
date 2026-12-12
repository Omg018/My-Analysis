import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: string;
  employeeId?: string | null;
  mustChangePassword?: boolean;
  permissions: string[];
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  hasPermission: (module: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('ol_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('ol_token');
    if (!token) {
      setLoading(false);
      return;
    }
    apiRequest<UserProfile>('/auth/me')
      .then((profile) => {
        setUser(profile);
        localStorage.setItem('ol_user', JSON.stringify(profile));
      })
      .catch(() => {
        localStorage.removeItem('ol_token');
        localStorage.removeItem('ol_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('ol_token', res.token);
    localStorage.setItem('ol_user', JSON.stringify(res.user));
    setUser(res.user);
  };

  const logout = () => {
    localStorage.removeItem('ol_token');
    localStorage.removeItem('ol_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const profile = await apiRequest<UserProfile>('/auth/me');
    setUser(profile);
    localStorage.setItem('ol_user', JSON.stringify(profile));
  };

  const hasPermission = (module: string) => {
    if (!user) return false;
    return user.permissions.includes(module);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

