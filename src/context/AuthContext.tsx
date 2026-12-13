import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Auth, User } from '@firebase/auth';
import { getFirebaseAuth, getFirebaseServices } from '@/src/lib/firebase/client';
import type { AuthIssue } from '@/src/lib/firebase/auth';
import { useSettings } from './SettingsContext';

type AuthModule = typeof import('@/src/lib/firebase/auth');
type Actions = ReturnType<AuthModule['createAuthActions']>;
type AuthStatus = 'checking' | 'guest' | 'authenticated' | 'unverified' | 'unavailable' | 'error';
type AuthState =
  | { status: 'checking' | 'guest' | 'unavailable' | 'error'; user: null }
  | { status: 'authenticated' | 'unverified'; user: User };
type Profile = { uid: string; status: 'loading' | 'error' } | { uid: string; status: 'ready'; displayName: string };
type Feedback = AuthIssue | 'verification-sent' | 'verification-pending' | 'verification-cooldown' | 'reset-sent';
type Operation = 'signup' | 'login' | 'google' | 'reset' | 'resend' | 'check' | 'logout';

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  displayName: string;
  profileStatus: Profile['status'];
  feedback: Feedback | null;
  pending: Operation | null;
  canRedirect: boolean;
  retryAt: number;
  clearFeedback: () => void;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  google: (redirect?: boolean) => Promise<void>;
  reset: (email: string) => Promise<void>;
  resend: () => Promise<void>;
  checkVerification: () => Promise<void>;
  signOut: () => Promise<void>;
  retryProfile: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const sessionFor = (user: User | null): AuthState => user
  ? { status: user.emailVerified ? 'authenticated' : 'unverified', user }
  : { status: 'guest', user: null };

export function AuthProvider({ children }: { children: ReactNode }) {
  const { language } = useSettings();
  const [session, setSession] = useState<AuthState>({ status: 'checking', user: null });
  const [runtime, setRuntime] = useState<{ auth: Auth; sdk: AuthModule; actions: Actions }>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState<Operation | null>(null);
  const [profile, setProfile] = useState<Profile>();
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [retryAt, setRetryAt] = useState(0);
  const activeOperation = useRef(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let appliedUid: string | undefined;
    // If initialization or restoration stalls, allow local guest use.
    const timeout = window.setTimeout(() => setSession({ status: 'unavailable', user: null }), 3500);
    const unavailable = () => {
      if (!active) return;
      window.clearTimeout(timeout);
      setSession({ status: 'unavailable', user: null });
    };

    void getFirebaseAuth().then(async (connection) => {
      if (!active) return;
      if (connection.status !== 'ready') {
        unavailable();
        return;
      }
      const sdk = await import('@/src/lib/firebase/auth');
      if (!active) return;
      const { services } = connection;
      const actions = sdk.createAuthActions(services.auth, new URL('/account', window.location.origin).href);
      setRuntime({ auth: services.auth, sdk, actions });
      unsubscribe = actions.observe((user) => {
        if (!active || user?.uid !== services.auth.currentUser?.uid) return;
        window.clearTimeout(timeout);
        if (appliedUid !== user?.uid) {
          appliedUid = user?.uid;
          setFeedback(null);
        }
        setSession(sessionFor(user));
      }, (issue) => {
        if (!active) return;
        window.clearTimeout(timeout);
        setFeedback(issue);
        setSession({ status: 'error', user: null });
      });
      await actions.finishGoogleRedirect().catch((error: unknown) => {
        if (active) setFeedback(sdk.getAuthIssue(error));
      });
    }).catch(unavailable);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      unsubscribe?.();
    };
  }, []);

  const { user } = session;
  const uid = user?.uid;
  const profileForUser = profile?.uid === uid ? profile : undefined;

  useEffect(() => {
    if (!user || !runtime || pending || profileForUser?.status === 'ready') return;
    let active = true;
    setProfile({ uid: user.uid, status: 'loading' });
    void getFirebaseServices().then((connection) => {
      if (connection.status !== 'ready' || !active) return undefined;
      return runtime.sdk.loadOrCreateProfile(connection.services, user);
    }).then((data) => {
      if (active) setProfile(data ? { uid: user.uid, status: 'ready', ...data } : { uid: user.uid, status: 'error' });
    }, () => {
      if (active) setProfile({ uid: user.uid, status: 'error' });
    });
    return () => { active = false; };
    // Depend on the ready state so loading/error messages do not restart the request.
  }, [runtime, user, pending, profileForUser?.status === 'ready', profileAttempt]);

  useEffect(() => {
    if (!runtime || !uid || session.status !== 'unverified') {
      setRetryAt(0);
      return;
    }
    const update = () => setRetryAt(runtime.sdk.verificationRetryAt(uid));
    update();
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [runtime, uid, session.status, pending]);

  async function run(operation: Operation, work: (actions: Actions) => Promise<Feedback | null | void>, accountOnly = false) {
    if (!runtime || activeOperation.current) return;
    const auth = runtime.auth;
    if (accountOnly && (!uid || auth.currentUser?.uid !== uid)) return;
    activeOperation.current = true;
    setFeedback(null);
    setPending(operation);
    auth.languageCode = language;
    let result: Feedback | null | void;
    try {
      result = await work(runtime.actions);
    } catch (error) {
      result = runtime.sdk.getAuthIssue(error);
      if (operation === 'google' && result === 'email-in-use') result = 'provider-conflict';
    } finally {
      activeOperation.current = false;
      setPending(null);
    }
    if (!accountOnly || auth.currentUser?.uid === uid) setFeedback(result ?? null);
    setSession(sessionFor(auth.currentUser));
  }

  const status = session.status === 'guest' && feedback &&
    feedback !== 'reset-sent' && feedback !== 'popup-closed' ? 'error' : session.status;
  return (
    <AuthContext.Provider value={{
      status, user, feedback, pending, retryAt,
      displayName: profileForUser?.status === 'ready' && profileForUser.displayName
        ? profileForUser.displayName : user?.displayName ?? '',
      profileStatus: profileForUser?.status ?? 'loading',
      canRedirect: runtime ? runtime.sdk.canRedirectGoogle(runtime.auth) : false,
      clearFeedback: () => setFeedback(null),
      signUp: (name, email, password) => run('signup', async (actions) => {
        const { issue, sent } = await actions.signUp(name, email, password);
        return issue ?? (sent ? 'verification-sent' : null);
      }),
      signIn: (email, password) => run('login', (actions) => actions.signIn(email, password)),
      google: (redirect) => run('google', (actions) => actions.signInGoogle(redirect)),
      reset: (email) => run('reset', async (actions) => {
        await actions.reset(email);
        return 'reset-sent';
      }),
      resend: () => user ? run('resend', async (actions) => {
        const result = await actions.resend(user);
        if (result === 'sent') return 'verification-sent';
        if (result === 'cooldown') return 'verification-cooldown';
      }, true) : Promise.resolve(),
      checkVerification: () => user ? run('check', async (actions) =>
        await actions.checkVerification(user) ? null : 'verification-pending', true) : Promise.resolve(),
      signOut: () => run('logout', (actions) => actions.signOut(), true),
      retryProfile: () => setProfileAttempt((attempt) => attempt + 1),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
