import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Aperture,
  CalendarHeart,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Settings,
} from 'lucide-react';
import { PastelBackdrop } from '../ui/PastelBackdrop';
import { Navbar } from '../layout/Navbar';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { useBooth } from '../../context/BoothContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/events', label: 'Events', icon: CalendarHeart },
  { to: '/admin/templates', label: 'Templates', icon: LayoutGrid },
  { to: '/admin/gallery', label: 'Photo Gallery', icon: ImageIcon },
  { to: '/admin/history', label: 'Session History', icon: History },
  { to: '/admin/dslr', label: 'DSLR Camera', icon: Aperture },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const SESSION_KEY = 'andra_admin_unlocked_v1';

export const AdminLayout: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, children }) => {
  const location = useLocation();
  const { settings } = useBooth();

  const [isAuthed, setIsAuthed] = useState<boolean>(() => {
    if (isSupabaseConfigured) return false;
    return sessionStorage.getItem(SESSION_KEY) === 'true';
  });
  const [pinInput, setPinInput] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthed(Boolean(data.session));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthed(Boolean(session));
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (isSupabaseConfigured && supabase) {
      setAuthLoading(true);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setAuthLoading(false);
      if (error) {
        setAuthError(error.message);
      }
      return;
    }

    if (pinInput.trim() === settings.adminPin) {
      sessionStorage.setItem(SESSION_KEY, 'true');
      setIsAuthed(true);
    } else {
      setAuthError('Incorrect Admin PIN. Default PIN is 2026.');
    }
  };

  const handleLogout = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
    setIsAuthed(false);
  };

  if (!isAuthed) {
    return (
      <PastelBackdrop>
        <Navbar brandName={settings.brandName} />
        <main className="mx-auto flex flex-1 w-full max-w-md items-center justify-center px-4 py-12">
          <Card className="w-full">
            <div className="flex flex-col items-center text-center mb-6">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDE9FE] text-[#8B5CF6]">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-extrabold text-[#25243A]">
                Admin Dashboard
              </h1>
              <p className="mt-1 text-xs text-[#77768A]">
                {isSupabaseConfigured
                  ? 'Sign in with your administrator account.'
                  : 'Enter your Admin PIN to manage events, templates, and photos. (Default: 2026)'}
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              {isSupabaseConfigured ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#77768A] mb-1">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#77768A] mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#77768A] mb-1">
                    Admin PIN
                  </label>
                  <input
                    type="password"
                    required
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Enter PIN (default 2026)"
                    className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm text-center tracking-widest focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              )}

              {authError && (
                <p className="text-xs font-medium text-rose-500 text-center">
                  {authError}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={authLoading}
                className="w-full"
              >
                Unlock Dashboard
              </Button>
            </form>
          </Card>
        </main>
      </PastelBackdrop>
    );
  }

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8 lg:flex-row">
        {/* Sidebar */}
        <aside className="w-full lg:w-60 shrink-0">
          <Card padding="sm" className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[#25243A] text-white shadow-xs'
                      : 'text-[#77768A] hover:bg-[#FAFAFC] hover:text-[#25243A]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <button
              type="button"
              onClick={handleLogout}
              className="mt-0 lg:mt-4 flex items-center gap-2.5 whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>Lock</span>
            </button>
          </Card>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-[#25243A]">{title}</h1>
              {subtitle && <p className="text-sm text-[#77768A]">{subtitle}</p>}
            </div>
            {actions && <div className="flex items-center gap-2">{actions}</div>}
          </div>

          {children}
        </main>
      </div>
    </PastelBackdrop>
  );
};
