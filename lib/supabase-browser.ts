import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Public database configuration is missing');
  client = createClient(url, key);
  return client;
}

export const supabaseBrowser = {
  auth: {
    getSession: async () => (await getSupabaseBrowser()).auth.getSession(),
    onAuthStateChange: (cb: Parameters<SupabaseClient['auth']['onAuthStateChange']>[0]) =>
      getSupabaseBrowser().auth.onAuthStateChange(cb),
    signInWithPassword: (credentials: { email: string; password: string }) =>
      getSupabaseBrowser().auth.signInWithPassword(credentials),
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
