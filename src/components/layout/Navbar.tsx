import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';

interface NavbarProps {
  brandName?: string;
}

const BOOTH_STEPS = [
  { path: '/booth', label: '1. Camera' },
  { path: '/booth/templates', label: '2. Template' },
  { path: '/booth/capture', label: '3. Capture' },
  { path: '/booth/preview', label: '4. Preview' },
];

export const Navbar: React.FC<NavbarProps> = ({ brandName }) => {
  const location = useLocation();
  const isBooth = location.pathname.startsWith('/booth');
  const isAdmin = location.pathname.startsWith('/admin');

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#25243A]/6 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-8">
        <Link to="/" className="hover:opacity-90 transition-opacity">
          <BrandLogo brandName={brandName} size="md" />
        </Link>

        {isBooth && (
          <nav
            aria-label="Photobooth steps"
            className="hidden md:flex items-center gap-1.5 rounded-full bg-[#FAFAFC] p-1 border border-[#25243A]/8"
          >
            {BOOTH_STEPS.map((step) => {
              const active = location.pathname === step.path;
              return (
                <Link
                  key={step.path}
                  to={step.path}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#25243A] text-white shadow-xs'
                      : 'text-[#77768A] hover:text-[#25243A]'
                  }`}
                >
                  {step.label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-2">
          {!isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#77768A] hover:bg-[#25243A]/5 hover:text-[#25243A] transition-colors"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          )}
          {isAdmin && (
            <Link
              to="/booth"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE] px-4 py-1.5 text-xs font-semibold text-[#6D28D9] hover:bg-[#DDD6FE] transition-colors"
            >
              Open Booth
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};
