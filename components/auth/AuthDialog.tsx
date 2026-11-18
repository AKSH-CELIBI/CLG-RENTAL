'use client';

import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, LockKeyhole, X } from 'lucide-react';
import { useAuth } from './AuthProvider';

type Props = { open: boolean; onClose: () => void };
type Mode = 'signin' | 'signup' | 'profile';

export function AuthDialog({ open, onClose }: Props) {
  const { session, profile, signIn, signUp, signOut, saveProfile } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [hostelName, setHostelName] = useState('');
  const [fullName, setFullName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(session ? (profile ? 'profile' : 'profile') : 'signin');
    setMessage('');
    if (profile) {
      setRollNumber(profile.rollNumber);
      setCollegeId(profile.collegeId);
      setPhoneNumber(profile.phoneNumber);
      setHostelName(profile.hostelName);
      setFullName(profile.fullName);
    }
  }, [open, profile, session]);

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'signin') {
        await signIn(email, password);
        setMessage('Signed in. Complete your student profile to post requests.');
      } else if (mode === 'signup') {
        const hasSession = await signUp(email, password);
        setMessage(hasSession ? 'Account created. Add your student details.' : 'Account created. Check your email to confirm, then sign in.');
        if (hasSession) setMode('profile');
      } else {
        await saveProfile({ rollNumber, collegeId, phoneNumber, hostelName, fullName });
        setMessage('Your student profile is saved.');
      }
    } catch {
      setMessage('We could not complete that step. Check the details and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOut();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-[dialog-in_180ms_ease-out]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">Campus identity</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">{session ? 'Your student profile' : mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close dialog"><X className="h-5 w-5" /></button>
        </div>

        {session && profile && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Signed in as {profile.fullName}</div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          {!session ? (
            <>
              <label className="block text-sm font-medium text-slate-700">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100" /></label>
              <label className="block text-sm font-medium text-slate-700">Password<input required minLength={6} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100" /></label>
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">Roll number<input required value={rollNumber} onChange={(event) => setRollNumber(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5" /></label>
                <label className="text-sm font-medium text-slate-700">College ID<input required value={collegeId} onChange={(event) => setCollegeId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5" /></label>
                <label className="text-sm font-medium text-slate-700">Phone number<input required type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5" /></label>
                <label className="text-sm font-medium text-slate-700">Hostel name<input required value={hostelName} onChange={(event) => setHostelName(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5" /></label>
              </div>
              <label className="block text-sm font-medium text-slate-700">Full name<input required value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5" /></label>
            </>
          )}
          {message && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{message}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"><LockKeyhole className="h-4 w-4" />{busy ? 'Working…' : session ? 'Save student profile' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        </form>

        {!session ? <button onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(''); }} className="mt-4 w-full text-center text-sm font-medium text-blue-800 hover:underline">{mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button> : <button onClick={handleSignOut} className="mt-4 w-full text-center text-sm font-medium text-slate-500 hover:text-slate-800">Sign out</button>}
      </div>
    </div>
  );
}
