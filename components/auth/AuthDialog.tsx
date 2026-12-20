'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, LockKeyhole, MailCheck, ShieldCheck, X } from 'lucide-react';
import { useAuth } from './AuthProvider';

type Props = { open: boolean; onClose: () => void };
type Mode = 'otp_request' | 'otp_verify' | 'password' | 'profile';

export function AuthDialog({ open, onClose }: Props) {
  const { session, profile, sendOtp, verifyOtp, signIn, signOut, saveProfile } = useAuth();
  const [mode, setMode] = useState<Mode>('otp_request');
  const [email, setEmail] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [password, setPassword] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [hostelName, setHostelName] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [academicYear, setAcademicYear] = useState(1);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(session ? 'profile' : 'otp_request');
    setMessage('');
    setIsError(false);
    setOtpToken('');
    if (profile) {
      setRollNumber(profile.rollNumber);
      setCollegeId(profile.collegeId);
      setPhoneNumber(profile.phoneNumber);
      setHostelName(profile.hostelName);
      setFullName(profile.fullName);
      setDepartment(profile.department || 'Computer Science');
      setAcademicYear(profile.academicYear || 1);
    }
  }, [open, profile, session]);

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setIsError(false);
    try {
      if (mode === 'otp_request') {
        const res = await sendOtp(email);
        setMessage(res.message);
        setMode('otp_verify');
      } else if (mode === 'otp_verify') {
        await verifyOtp(email, otpToken);
        setMessage('Campus email verified. Complete your student profile below.');
        setMode('profile');
      } else if (mode === 'password') {
        await signIn(email, password);
        setMessage('Signed in.');
      } else {
        const saved = await saveProfile({
          rollNumber,
          collegeId,
          phoneNumber,
          hostelName,
          fullName,
          department,
          academicYear,
        });
        setMessage(
          saved.isVerified
            ? 'Your student profile is saved and verified.'
            : 'Profile saved. Verify your @thapar.edu email with OTP to unlock posting and renting.',
        );
      }
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'We could not complete that step.');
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-[dialog-in_180ms_ease-out]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">Campus identity</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">
              {session
                ? 'Your student profile'
                : mode === 'otp_verify'
                  ? 'Enter verification code'
                  : mode === 'password'
                    ? 'Password sign in'
                    : 'Verify with @thapar.edu'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {session && profile && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl p-3 text-sm ${
              profile.isVerified ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {profile.isVerified ? (
              <>
                <ShieldCheck className="h-4 w-4 shrink-0" /> Verified TIET student: {profile.fullName}
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Signed in as {profile.fullName} (OTP pending)
              </>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          {!session && mode === 'otp_request' && (
            <label className="block text-sm font-medium text-slate-700">
              Institutional email (@thapar.edu)
              <input
                required
                type="email"
                placeholder="rollno@thapar.edu"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
              />
            </label>
          )}

          {!session && mode === 'otp_verify' && (
            <>
              <p className="text-xs text-slate-500">
                Code sent to <span className="font-medium text-slate-800">{email}</span>
              </p>
              <label className="block text-sm font-medium text-slate-700">
                6-digit OTP code
                <input
                  required
                  inputMode="numeric"
                  pattern="\d{6,8}"
                  maxLength={8}
                  placeholder="123456"
                  value={otpToken}
                  onChange={(event) => setOtpToken(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-center text-lg tracking-[0.3em] outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </>
          )}

          {!session && mode === 'password' && (
            <>
              <label className="block text-sm font-medium text-slate-700">
                Institutional email (@thapar.edu)
                <input
                  required
                  type="email"
                  placeholder="name@thapar.edu"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Password
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </>
          )}

          {session && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">
                  Roll number
                  <input
                    required
                    disabled={Boolean(profile?.isVerified)}
                    value={rollNumber}
                    onChange={(event) => setRollNumber(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 disabled:bg-slate-100"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  College ID Card No.
                  <input
                    required
                    value={collegeId}
                    onChange={(event) => setCollegeId(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Phone number
                  <input
                    required
                    type="tel"
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Hostel name
                  <input
                    required
                    value={hostelName}
                    onChange={(event) => setHostelName(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Department
                  <input
                    required
                    value={department}
                    onChange={(event) => setDepartment(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Year of study
                  <input
                    required
                    type="number"
                    min={1}
                    max={8}
                    value={academicYear}
                    onChange={(event) => setAcademicYear(Number(event.target.value))}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                  />
                </label>
              </div>
              <label className="block text-sm font-medium text-slate-700">
                Full name
                <input
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5"
                />
              </label>
            </>
          )}

          {message && (
            <p
              className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
                isError ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'
              }`}
            >
              {isError && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{message}</span>
            </p>
          )}

          <button
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
          >
            {mode === 'otp_request' || mode === 'otp_verify' ? (
              <MailCheck className="h-4 w-4" />
            ) : (
              <LockKeyhole className="h-4 w-4" />
            )}
            {busy
              ? 'Working…'
              : session
                ? 'Save student profile'
                : mode === 'otp_request'
                  ? 'Send 6-digit OTP'
                  : mode === 'otp_verify'
                    ? 'Verify OTP & sign in'
                    : 'Sign in with password'}
          </button>
        </form>

        {!session ? (
          <div className="mt-4 flex flex-col gap-2 text-center text-sm">
            {mode === 'otp_verify' && (
              <button
                type="button"
                onClick={() => {
                  setMode('otp_request');
                  setMessage('');
                  setIsError(false);
                }}
                className="font-medium text-slate-500 hover:text-slate-800"
              >
                Use a different @thapar.edu email
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'password' ? 'otp_request' : 'password');
                setMessage('');
                setIsError(false);
              }}
              className="font-medium text-blue-800 hover:underline"
            >
              {mode === 'password' ? 'Use 6-digit email OTP instead' : 'Sign in with password instead'}
            </button>
          </div>
        ) : (
          <button
            onClick={handleSignOut}
            className="mt-4 w-full text-center text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            Sign out
          </button>
        )}
      </div>
    </div>
  );
}
