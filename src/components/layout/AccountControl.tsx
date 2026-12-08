import { useEffect, useRef, useState } from 'react';
import { LogIn, LogOut, UserRound } from 'lucide-react';
import { SyncIndicator } from '@/src/components/account/SyncStatus';
import { useAuth } from '@/src/context/AuthContext';
import { useAccountName } from '@/src/context/PersonalizationContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';

const trigger = 'inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-2.5 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AccountControl({ onNavigate, currentRoute }: { onNavigate: (route: AppRoute) => void; currentRoute: AppRoute }) {
  const { user, signOut, pending, feedback } = useAuth();
  const displayName = useAccountName();
  const { t } = useSettings();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  if (!user) {
    const label = t('Увійти', 'Sign in');
    return <a href="/account" aria-label={label} aria-current={currentRoute === '/account' ? 'page' : undefined}
      className={trigger} onClick={(event) => { event.preventDefault(); onNavigate('/account'); }}>
      <LogIn className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline lg:hidden min-[1320px]:inline">{label}</span>
    </a>;
  }

  const label = t('Меню профілю', 'Profile menu');
  const link = 'flex w-full min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return <div className="relative" ref={root} onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={button} type="button" className={trigger} aria-label={label} aria-expanded={open}
      aria-controls={open ? 'profile-menu' : undefined} onClick={() => setOpen(!open)}>
      <UserRound className="size-4" aria-hidden="true" />
    </button>
    {open && <div id="profile-menu" className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg">
      <div className="border-b border-border px-3 py-2.5">
        <p className="break-words text-sm font-semibold">{displayName || t('Мій профіль', 'My profile')}</p>
        <p className="break-all text-xs text-muted-foreground">{user.email}</p>
        <div className="mt-2"><SyncIndicator /></div>
      </div>
      <a className={link} href="/account" onClick={(event) => {
        event.preventDefault();
        setOpen(false);
        onNavigate('/account');
      }}>{t('Мій профіль', 'My profile')}</a>
      <button className={link} type="button" disabled={pending !== null} onClick={() => void signOut()}>
        <LogOut className="size-4" aria-hidden="true" />{t('Вийти', 'Sign out')}
      </button>
      {feedback && pending === null && <p role="status" className="px-3 py-1.5 text-xs text-muted-foreground">
        <a href="/account" className="underline" onClick={(event) => {
          event.preventDefault();
          setOpen(false);
          onNavigate('/account');
        }}>{t('Переглянути стан акаунта', 'View account status')}</a>
      </p>}
    </div>}
  </div>;
}
