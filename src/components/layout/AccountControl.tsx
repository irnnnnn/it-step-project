import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogIn, LogOut, UserRound } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useAccountName } from '@/src/context/PersonalizationContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';
import { useGuardedSignOut } from '@/src/components/account/SignOutGuard';

const trigger = 'inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-2.5 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AccountControl({ onNavigate, currentRoute, open, setOpen }: {
  onNavigate: (route: AppRoute) => void;
  currentRoute: AppRoute;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const { user, pending, feedback } = useAuth();
  const { requestSignOut, dialog: signOutDialog } = useGuardedSignOut();
  const displayName = useAccountName();
  const { t } = useSettings();
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef(setOpen);
  close.current = setOpen;

  useLayoutEffect(() => {
    if (!open || !user) return;
    const viewport = window.visualViewport;
    const place = () => {
      const anchor = button.current?.getBoundingClientRect();
      if (!anchor) return;
      const zoomed = viewport && viewport.scale > 1.01;
      const offset = zoomed ? viewport.offsetLeft : 0;
      const available = zoomed ? viewport.width : document.documentElement.clientWidth;
      const width = Math.max(0, Math.min(256, available - 24));
      const left = Math.max(offset + 12, Math.min(anchor.right - width, offset + available - width - 12));
      const top = Math.max(8, anchor.bottom + 8);
      const viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const maxHeight = Math.max(0, viewportBottom - top - 12);
      setPosition({ top, left, width, maxHeight });
    };
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !button.current?.contains(event.target)) {
        close.current(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      button.current?.focus({ preventScroll: true });
      close.current(false);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, user]);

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
  return <>
    <button ref={button} type="button" className={trigger} aria-label={label} aria-expanded={open}
      aria-controls={open ? 'profile-menu' : undefined} onClick={() => setOpen(!open)}
      onKeyDown={(event) => {
        if (open && (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey))) {
          event.preventDefault();
          panel.current?.querySelector<HTMLElement>('a[href]')?.focus();
        }
      }}>
      <UserRound className="size-4" aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={panel} id="profile-menu" style={{ ...position, maxWidth: 'calc(100vw - 24px)',
      left: `clamp(12px, ${position.left}px, calc(100vw - min(${position.width}px, 100vw - 24px) - 12px))` }}
      className="fixed z-[45] overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-primary)] shadow-lg [overflow-wrap:anywhere]">
      <div className="border-b border-[var(--border-hairline)] px-3 py-2.5">
        <p className="break-words text-sm font-semibold">{displayName || t('Мій профіль', 'My profile')}</p>
        <p className="text-xs text-[var(--text-secondary)]">{user.email}</p>
      </div>
      <a className={link} href="/account" onClick={(event) => {
        event.preventDefault();
        setOpen(false);
        if (currentRoute === '/account') window.location.hash = 'profile';
        else onNavigate('/account');
      }}>{t('Мій профіль', 'My profile')}</a>
      {currentRoute !== '/account' && <button className={link} type="button" disabled={pending !== null} onClick={() => { setOpen(false); requestSignOut(); }}>
        <LogOut className="size-4" aria-hidden="true" />{t('Вийти', 'Sign out')}
      </button>}
      {feedback && pending === null && <p role="status" className="px-3 py-1.5 text-xs text-muted-foreground">
        <a href="/account" className="underline" onClick={(event) => {
          event.preventDefault();
          setOpen(false);
          onNavigate('/account');
        }}>{t('Переглянути стан акаунта', 'View account status')}</a>
      </p>}
    </div>, document.body)}
    {signOutDialog}
  </>;
}
