'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase-browser';
import type { StudentProfileDTO } from '@/lib/types/api';

type SaveProfileInput = {
  rollNumber: string;
  collegeId: string;
  phoneNumber: string;
  hostelName: string;
  fullName: string;
  department: string;
  academicYear: number;
};

type AuthContextValue = {
  session: Session | null;
  profile: StudentProfileDTO | null;
  loading: boolean;
  sendOtp: (email: string) => Promise<{ message: string; collegeName?: string }>;
  verifyOtp: (email: string, token: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (profile: SaveProfileInput) => Promise<StudentProfileDTO>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchServerProfile(): Promise<StudentProfileDTO | null> {
  const res = await fetch('/api/profile', { credentials: 'same-origin' });
  if (!res.ok) return null;
  const data = (await res.json()) as { profile: StudentProfileDTO | null };
  return data.profile ?? null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StudentProfileDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const next = await fetchServerProfile();
      setProfile(next);
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const { data } = await supabaseBrowser.auth.getSession();
        if (!mounted) return;
        setSession(data.session);
        if (data.session) {
          const loaded = await fetchServerProfile();
          if (mounted) setProfile(loaded);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    init();

    const { data } = supabaseBrowser.auth.onAuthStateChange(async (_, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      fetchServerProfile()
        .then((loaded) => {
          if (mounted) setProfile(loaded);
        })
        .catch(() => {
          if (mounted) setProfile(null);
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      loading,
      async sendOtp(email) {
        const normalized = email.trim().toLowerCase();
        const res = await fetch('/api/auth/otp/send', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalized }),
        });
        const body = (await res.json()) as { message?: string; collegeName?: string; error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Could not send OTP code');
        }
        return { message: body.message || 'OTP sent.', collegeName: body.collegeName };
      },
      async verifyOtp(email, token) {
        const res = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim().toLowerCase(), token: token.trim() }),
        });
        const body = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(body.error || 'Invalid or expired OTP');
        }
        const { data } = await supabaseBrowser.auth.getSession();
        setSession(data.session);
        await refreshProfile();
      },
      async signIn(email, password) {
        const { error } = await supabaseBrowser.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw new Error(error.message);
      },
      async signOut() {
        const { error } = await supabaseBrowser.auth.signOut();
        if (error) throw new Error(error.message);
        setProfile(null);
      },
      async saveProfile(nextProfile) {
        const res = await fetch('/api/profile', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextProfile),
        });
        const body = (await res.json()) as { profile?: StudentProfileDTO; error?: string };
        if (!res.ok || !body.profile) {
          throw new Error(body.error || 'Could not save profile');
        }
        setProfile(body.profile);
        return body.profile;
      },
      refreshProfile,
    }),
    [loading, profile, refreshProfile, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export type { StudentProfileDTO as StudentProfile };
