'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Radio, ShieldCheck, LogOut, LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { SocketStatus } from '@/lib/useMatchSocket';

interface NavbarProps {
  socketStatus?: SocketStatus;
  lastSeq?: number;
}

export function Navbar({ socketStatus, lastSeq }: NavbarProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const statusMeta: Record<SocketStatus, { label: string; dot: string; text: string }> = {
    live: { label: 'DEMO STREAM', dot: 'bg-live animate-pulse-dot', text: 'text-live' },
    replaying: { label: 'SYNCING', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-300' },
    reconnecting: { label: 'RECONNECTING', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-300' },
    connecting: { label: 'CONNECTING', dot: 'bg-sky-400 animate-pulse', text: 'text-sky-300' },
    error: { label: 'OFFLINE', dot: 'bg-rose-500', text: 'text-rose-400' },
  };

  const badge = socketStatus ? statusMeta[socketStatus] : null;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-navy-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-live/15 ring-1 ring-live/40 transition group-hover:bg-live/25">
              <Radio className="h-5 w-5 text-live" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-base font-bold tracking-tight text-white">
                Krikbuzz <span className="text-live">Live</span>
              </div>
              <div className="hidden text-[10px] font-medium uppercase tracking-widest text-slate-400 sm:block">
                AI Cricket Companion
              </div>
            </div>
          </Link>

          {badge && (
            <div className="hidden items-center gap-2 rounded-full border border-slate-700/70 bg-navy-900/90 px-3 py-1 text-xs font-semibold md:flex">
              <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
              <span className={badge.text}>{badge.label}</span>
              {typeof lastSeq === 'number' && lastSeq > 0 && (
                <span className="border-l border-slate-700 pl-2 font-mono text-[11px] text-slate-400">
                  #{lastSeq}
                </span>
              )}
            </div>
          )}
        </div>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/"
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              pathname === '/'
                ? 'bg-live/15 text-live ring-1 ring-live/30'
                : 'text-slate-300 hover:bg-navy-800 hover:text-white'
            }`}
          >
            Match
          </Link>
          <Link
            href="/admin"
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              pathname === '/admin'
                ? 'bg-live/15 text-live ring-1 ring-live/30'
                : 'text-slate-300 hover:bg-navy-800 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span className="hidden sm:inline">Admin</span>
          </Link>

          <div className="mx-1 h-5 w-px bg-slate-800" />

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-lg border border-slate-700/70 bg-navy-900 px-2.5 py-1 sm:flex">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-live/20 text-xs font-bold text-live">
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
                <span className="max-w-[110px] truncate text-xs font-medium text-white">
                  {user.name}
                </span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                    Admin
                  </span>
                )}
              </div>
              <button
                onClick={logout}
                title="Logout"
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/70 bg-navy-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                href="/login"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-navy-800 hover:text-white sm:px-3 sm:text-sm"
              >
                <LogIn className="h-3.5 w-3.5" />
                Login
              </Link>
              <Link
                href="/signup"
                className="flex items-center gap-1.5 rounded-lg bg-live px-2.5 py-1.5 text-xs font-bold text-navy-950 transition hover:bg-live-dim sm:px-3 sm:text-sm"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Up</span>
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
