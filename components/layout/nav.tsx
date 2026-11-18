'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ClipboardList, LayoutGrid, LineChart, GraduationCap, Bell } from 'lucide-react';
import { CURRENT_USER } from '@/lib/mock-data';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { AuthDialog } from '@/components/auth/AuthDialog';
import { Chippu } from '@/components/ui/Chippu';
import { useAuth } from '@/components/auth/AuthProvider';

const LINKS = [
  { href: '/requests', label: 'Marketplace Requests', icon: LayoutGrid },
  { href: '/rentals', label: 'Active Rentals', icon: ClipboardList },
  { href: '/analytics', label: 'Platform Analytics', icon: LineChart },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, profile } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const initials = profile?.fullName.split(' ').map((part) => part[0]).slice(0, 2).join('') ?? CURRENT_USER.initials;

  return (
    <div className="min-h-screen bg-[color:var(--bg-surface)]">
      <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2 font-semibold text-[color:var(--brand-campus)]">
          <GraduationCap className="h-5 w-5" />
          College Rentals
        </div>
        <div className="flex items-center gap-3 text-slate-500">
          <ThemeToggle />
          <Bell className="h-4.5 w-4.5" />
          <button onClick={() => setAuthOpen(true)} className="flex items-center gap-2 rounded-full px-1 transition hover:bg-slate-100" aria-label={session ? 'Open student profile' : 'Sign in'}>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[color:var(--brand-campus)]/10 text-xs font-semibold text-[color:var(--brand-campus)]">{session && profile ? initials : 'AM'}</div>
            <span className="hidden text-sm font-semibold text-[color:var(--brand-campus)] sm:inline">{session && profile ? profile.fullName.split(' ')[0] : 'Sign in'}</span>
          </button>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl">
        <aside className="hidden w-56 shrink-0 border-r border-slate-200 px-3 py-6 sm:block">
          <nav className="space-y-1">
            {LINKS.map(({ href, label, icon: Icon }) => {
              const active = pathname?.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active ? 'bg-[color:var(--brand-campus)] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      <Chippu />
    </div>
  );
}
