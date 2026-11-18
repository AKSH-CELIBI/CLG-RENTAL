import { ShieldCheck, ShieldQuestion, GraduationCap } from 'lucide-react';
import { UserProfile } from '@/lib/models/UserProfile';

export function TrustCard({ user }: { user: UserProfile }) {
  return (
    <div
      className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
      title={user.describe()}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--brand-campus)]/10 text-[color:var(--brand-campus)] font-semibold">
        {user.initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[color:var(--text-main)]">{user.name}</p>
        <p className="flex items-center gap-1 truncate text-xs text-slate-500">
          <GraduationCap className="h-3.5 w-3.5" /> {user.department}, Year {user.academicYear}
        </p>
      </div>
      {user.isVerified ? (
        <span className="flex items-center gap-1 rounded-full bg-[color:var(--brand-accent)]/10 px-2 py-0.5 text-xs font-medium text-[color:var(--brand-accent)]">
          <ShieldCheck className="h-3.5 w-3.5" /> Verified
        </span>
      ) : (
        <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
          <ShieldQuestion className="h-3.5 w-3.5" /> Unverified
        </span>
      )}
    </div>
  );
}
