'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  ClipboardList,
  GraduationCap,
  LayoutGrid,
  LineChart,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { AuthDialog } from '@/components/auth/AuthDialog';
import { Chippu } from '@/components/ui/Chippu';
import { useAuth } from '@/components/auth/AuthProvider';
import { getSupabaseBrowser } from '@/lib/supabase-browser';
import type { NotificationDTO } from '@/lib/types/api';

const LINKS = [
  { href: '/requests', label: 'Marketplace Requests', icon: LayoutGrid },
  { href: '/rentals', label: 'Active Rentals', icon: ClipboardList },
  { href: '/analytics', label: 'Platform Analytics', icon: LineChart },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session, profile } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!session) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await fetch('/api/notifications', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = (await res.json()) as { items: NotificationDTO[]; unreadCount: number };
      setNotifications(data.items ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // Non-blocking
    }
  }, [session]);

  useEffect(() => {
    loadNotifications();
    if (!session?.user.id) return;

    const supabase = getSupabaseBrowser();
    const channel = supabase
      .channel(`notif-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_auth_id=eq.${session.user.id}`,
        },
        (payload) => {
          const row = payload.new as {
            id: string;
            type: NotificationDTO['type'];
            title: string;
            body: string;
            link: string;
            is_read: boolean;
            created_at: string;
          };
          setNotifications((prev) => [
            {
              id: row.id,
              type: row.type,
              title: row.title,
              body: row.body,
              link: row.link,
              isRead: row.is_read,
              createdAt: row.created_at,
            },
            ...prev.slice(0, 19),
          ]);
          setUnreadCount((c) => c + 1);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadNotifications, session?.user.id]);

  async function markAllRead() {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await fetch('/api/notifications', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    }).catch(() => {});
  }

  const initials = profile?.fullName
    ? profile.fullName
        .split(' ')
        .filter(Boolean)
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : null;

  const navLinks =
    profile?.role === 'ADMIN'
      ? [...LINKS, { href: '/admin', label: 'Dispute Admin', icon: ShieldAlert }]
      : LINKS;

  return (
    <div className="min-h-screen bg-[color:var(--bg-surface)]">
      <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-2 font-semibold text-[color:var(--brand-campus)]">
          <GraduationCap className="h-5 w-5" />
          <span>College Rentals</span>
          <span className="hidden rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 sm:inline">
            TIET Patiala
          </span>
        </div>
        <div className="relative flex items-center gap-3 text-slate-500">
          <ThemeToggle />
          {session && (
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
          {notifOpen && (
            <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-slate-800">Notifications</span>
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-[11px] font-medium text-blue-800 hover:underline">
                    Mark all read
                  </button>
                )}
              </div>
              <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                {notifications.length === 0 && <p className="py-3 text-center text-xs text-slate-400">No notifications yet.</p>}
                {notifications.map((n) => (
                  <Link
                    key={n.id}
                    href={n.link}
                    onClick={() => setNotifOpen(false)}
                    className={`block rounded-lg p-2 text-xs transition hover:bg-slate-50 ${
                      n.isRead ? 'text-slate-500' : 'bg-blue-50/50 text-slate-900'
                    }`}
                  >
                    <p className="font-semibold">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px]">{n.body}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}
          {session && profile?.isVerified && (
            <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" /> Verified
            </span>
          )}
          <button
            onClick={() => setAuthOpen(true)}
            className="flex items-center gap-2 rounded-full px-1.5 py-1 transition hover:bg-slate-100"
            aria-label={session ? 'Open student profile' : 'Sign in'}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[color:var(--brand-campus)]/10 text-xs font-semibold text-[color:var(--brand-campus)]">
              {initials ?? <UserRound className="h-4 w-4" />}
            </div>
            <span className="hidden text-sm font-semibold text-[color:var(--brand-campus)] sm:inline">
              {session ? (profile ? profile.fullName.split(' ')[0] : 'Complete profile') : 'Sign in'}
            </span>
          </button>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl">
        <aside className="hidden w-56 shrink-0 border-r border-slate-200 px-3 py-6 sm:block">
          <nav className="space-y-1">
            {navLinks.map(({ href, label, icon: Icon }) => {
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
