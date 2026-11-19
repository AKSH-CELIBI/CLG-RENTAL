'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase-browser';

type StudentProfile = {
  publicId: string;
  rollNumber: string;
  collegeId: string;
  phoneNumber: string;
  hostelName: string;
  fullName: string;
  email: string;
};

type AuthContextValue = {
  session: Session | null;
  profile: StudentProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  saveProfile: (profile: Omit<StudentProfile, 'email' | 'publicId'>) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadProfile(userId: string): Promise<StudentProfile | null> {
  const { data, error } = await supabaseBrowser
    .from('student_profiles')
    .select('roll_number, college_id, phone_number, hostel_name, full_name, email')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    publicId: userId,
    rollNumber: data.roll_number,
    collegeId: data.college_id,
    phoneNumber: data.phone_number,
    hostelName: data.hostel_name,
    fullName: data.full_name,
    email: data.email,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let profileRequest = 0;

    async function applySession(nextSession: Session | null) {
      if (!mounted) return;
      const requestId = ++profileRequest;
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const nextProfile = await loadProfile(nextSession.user.id);
        if (mounted && requestId === profileRequest) setProfile(nextProfile);
      } catch {
        if (mounted && requestId === profileRequest) setProfile(null);
      } finally {
        if (mounted && requestId === profileRequest) setLoading(false);
      }
    }

    const { data } = supabaseBrowser.auth.onAuthStateChange((_event, nextSession) => {
      void applySession(nextSession);
    });
    void supabaseBrowser.auth.getSession()
      .then(({ data: sessionData, error }) => {
        if (error) throw error;
        return applySession(sessionData.session);
      })
      .catch(() => {
        if (mounted) {
          setSession(null);
          setProfile(null);
          setLoading(false);
        }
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
      async signIn(email, password) {
        const { error } = await supabaseBrowser.auth.signInWithPassword({ email, password });
        if (error) throw error;
      },
      async signUp(email, password) {
        const { data, error } = await supabaseBrowser.auth.signUp({ email, password });
        if (error) throw error;
        return Boolean(data.session);
      },
      async signOut() {
        const { error } = await supabaseBrowser.auth.signOut();
        if (error) throw error;
      },
      async saveProfile(nextProfile) {
        const { data, error } = await supabaseBrowser.rpc('save_student_profile', {
          p_roll_number: nextProfile.rollNumber,
          p_college_id: nextProfile.collegeId,
          p_phone_number: nextProfile.phoneNumber,
          p_hostel_name: nextProfile.hostelName,
          p_full_name: nextProfile.fullName,
        });
        if (error || !data) throw error ?? new Error('Could not save profile');
        setProfile({ ...nextProfile, publicId: session?.user.id ?? '', email: session?.user.email ?? '' });
      },
    }),
    [loading, profile, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export type { StudentProfile };
