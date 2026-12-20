import { createBrowserClient } from '@supabase/ssr';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Public database configuration is missing');
  }
  client = createBrowserClient(url, key);
  return client;
}

export const supabaseBrowser = {
  auth: {
    getSession: () => getSupabaseBrowser().auth.getSession(),
    getUser: () => getSupabaseBrowser().auth.getUser(),
    onAuthStateChange: (cb: Parameters<SupabaseClient['auth']['onAuthStateChange']>[0]) =>
      getSupabaseBrowser().auth.onAuthStateChange(cb),
    signInWithPassword: (credentials: { email: string; password: string }) =>
      getSupabaseBrowser().auth.signInWithPassword(credentials),
    signInWithOtp: (credentials: { email: string; options?: { shouldCreateUser?: boolean; emailRedirectTo?: string } }) =>
      getSupabaseBrowser().auth.signInWithOtp(credentials),
    verifyOtp: (params: { email: string; token: string; type: 'email' | 'signup' }) =>
      getSupabaseBrowser().auth.verifyOtp(params),
    signUp: (credentials: { email: string; password: string }) =>
      getSupabaseBrowser().auth.signUp(credentials),
    signOut: () => getSupabaseBrowser().auth.signOut(),
  },
  from: (table: string) => getSupabaseBrowser().from(table),
  rpc: (fn: string, args?: Record<string, unknown>) => getSupabaseBrowser().rpc(fn, args),
};

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseBrowser.auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export type AuthIdentity = { session: Session | null; user: User | null };
