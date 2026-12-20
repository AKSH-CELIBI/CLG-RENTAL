import { createServerClient as createSsrServerClient } from '@supabase/ssr';
import { createClient, type User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

function getSupabaseUrl(): string {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('Database URL is not configured');
  return url;
}

function getSupabaseAnonKey(): string {
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('Public database key is not configured');
  return key;
}

/**
 * Cookie-aware SSR Supabase client for App Router server components and route handlers.
 */
export async function createServerClient() {
  const cookieStore = await cookies();
  return createSsrServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is a no-op; middleware handles refresh.
        }
      },
    },
  });
}

/**
 * Stateless anon client for validating explicit Bearer tokens or running user-scoped RPCs.
 */
export function createStatelessAnonClient(bearerToken?: string) {
  return createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    ...(bearerToken
      ? { global: { headers: { Authorization: `Bearer ${bearerToken}` } } }
      : {}),
  });
}

/**
 * Returns an RLS/auth.uid()-scoped client using SSR cookies or Bearer header.
 */
export async function createUserScopedClient(req?: NextRequest) {
  const authorization = req?.headers.get('authorization');
  if (authorization?.startsWith('Bearer ')) {
    const token = authorization.slice('Bearer '.length).trim();
    if (token) return createStatelessAnonClient(token);
  }
  return await createServerClient();
}

/**
 * Privileged service-role client. Server-side ONLY. Bypasses RLS.
 */
export function createPrivilegedServerClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Server database key is not configured');

  return createClient(getSupabaseUrl(), key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Resolves the authenticated Supabase Auth user from SSR cookies first, falling back to Bearer JWT.
 */
export async function getAuthenticatedUser(req?: NextRequest): Promise<User | null> {
  try {
    const ssrClient = await createServerClient();
    const { data, error } = await ssrClient.auth.getUser();
    if (!error && data.user) return data.user;
  } catch {
    // Fallback to Bearer token when outside cookie context
  }

  const authorization = req?.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const token = authorization.slice('Bearer '.length).trim();
  if (!token) return null;

  const { data, error } = await createStatelessAnonClient().auth.getUser(token);
  return error ? null : data.user;
}

export interface VerifiedMarketplaceActor {
  authUser: User;
  marketplaceUserId: string;
  institutionId: string;
  rollNumber: string | null;
  isVerified: boolean;
  role: 'STUDENT' | 'ADMIN';
  name: string;
}

/**
 * Resolves the authenticated user AND their linked marketplace `public.users` record.
 */
export async function getMarketplaceActor(req?: NextRequest): Promise<VerifiedMarketplaceActor | null> {
  const authUser = await getAuthenticatedUser(req);
  if (!authUser) return null;

  const admin = createPrivilegedServerClient();
  const { data, error } = await admin
    .from('users')
    .select('id, institution_id, roll_number, is_verified, role, name')
    .eq('auth_user_id', authUser.id)
    .maybeSingle();

  if (error || !data) return null;

  return {
    authUser,
    marketplaceUserId: data.id,
    institutionId: data.institution_id,
    rollNumber: data.roll_number,
    isVerified: Boolean(data.is_verified),
    role: data.role === 'ADMIN' ? 'ADMIN' : 'STUDENT',
    name: data.name,
  };
}
