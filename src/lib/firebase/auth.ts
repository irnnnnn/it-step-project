import {
  GoogleAuthProvider, createUserWithEmailAndPassword, getIdToken, getRedirectResult, onIdTokenChanged,
  reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup,
  signInWithRedirect, signOut, updateProfile, type Auth, type User,
} from '@firebase/auth';
import { createAccountStorage } from './accountStorage';
import type { FirebaseServices } from './client';

export type AuthIssue =
  | 'credentials' | 'invalid-email' | 'email-in-use' | 'weak-password' | 'network' | 'rate-limit'
  | 'provider-conflict' | 'popup-closed' | 'popup-blocked' | 'provider-unavailable'
  | 'session-expired' | 'verification-mail' | 'name-not-saved' | 'unknown';

function errorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}

export function getAuthIssue(error: unknown): AuthIssue {
  switch (errorCode(error)) {
    case 'auth/invalid-credential': case 'auth/invalid-login-credentials': case 'auth/wrong-password':
    case 'auth/user-not-found': case 'auth/user-disabled': return 'credentials';
    case 'auth/invalid-email': return 'invalid-email';
    case 'auth/email-already-in-use': return 'email-in-use';
    case 'auth/weak-password': case 'auth/password-does-not-meet-requirements': return 'weak-password';
    case 'auth/network-request-failed': case 'auth/timeout': return 'network';
    case 'auth/too-many-requests': return 'rate-limit';
    case 'auth/account-exists-with-different-credential': case 'auth/credential-already-in-use': return 'provider-conflict';
    case 'auth/popup-closed-by-user': case 'auth/cancelled-popup-request': return 'popup-closed';
    case 'auth/popup-blocked': case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported': return 'popup-blocked';
    case 'auth/operation-not-allowed': case 'auth/unauthorized-domain': case 'auth/auth-domain-config-required':
    case 'auth/invalid-api-key': case 'auth/app-not-authorized': return 'provider-unavailable';
    case 'auth/user-token-expired': case 'auth/invalid-user-token': return 'session-expired';
    default: return 'unknown';
  }
}

const resendDelayMs = 60_000;
const verificationKey = 'verify-email-retry-at';
let recentMail: { uid: string; until: number } | undefined;

export function verificationRetryAt(uid: string, storage = createAccountStorage(uid), now = Date.now()) {
  const saved = storage.read(verificationKey);
  const until = saved.ok ? Number(saved.value) : 0;
  return Math.max(until > now && until <= now + resendDelayMs ? until : 0,
    recentMail?.uid === uid && recentMail.until > now ? recentMail.until : 0);
}

async function verifyMail(auth: Auth, user: User, returnUrl: string) {
  const storage = createAccountStorage(user.uid);
  function reserve() {
    if (auth.currentUser?.uid !== user.uid || auth.currentUser.emailVerified) return 'inactive';
    if (verificationRetryAt(user.uid, storage)) return 'cooldown';
    const until = Date.now() + resendDelayMs;
    recentMail = { uid: user.uid, until };
    storage.write(verificationKey, String(until));
    return 'reserved';
  }
  const reservation = await storage.transact(verificationKey, reserve).catch(reserve);
  if (reservation !== 'reserved') return reservation;
  if (auth.currentUser?.uid !== user.uid || auth.currentUser.emailVerified) return 'inactive';
  await sendEmailVerification(user, { url: returnUrl });
  return 'sent';
}

const redirectKey = 'smakota-google-redirect';
export function canRedirectGoogle(auth: Auth, location: Location = window.location) {
  return location.protocol === 'https:' && location.host === auth.config.authDomain;
}

export function createAuthActions(auth: Auth, returnUrl: string) {
  const google = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };

  return {
    observe: (next: (user: User | null) => void, onError: (issue: AuthIssue) => void) =>
      onIdTokenChanged(auth, next, (error) => onError(getAuthIssue(error))),
    async signUp(name: string, email: string, password: string) {
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      let issue: AuthIssue | undefined;
      if (auth.currentUser?.uid !== user.uid) return {};
      try {
        await updateProfile(user, { displayName: name });
      } catch {
        issue = 'name-not-saved';
      }
      try {
        const result = await verifyMail(auth, user, returnUrl);
        return { issue, sent: result === 'sent' };
      } catch {
        return { issue: issue ?? 'verification-mail' as const };
      }
    },
    async signIn(email: string, password: string) {
      await signInWithEmailAndPassword(auth, email, password);
    },
    async signInGoogle(redirect = false) {
      if (redirect) {
        if (!canRedirectGoogle(auth)) return;
        sessionStorage.setItem(redirectKey, '1');
        try {
          await signInWithRedirect(auth, google());
        } catch (error) {
          sessionStorage.removeItem(redirectKey);
          throw error;
        }
      } else {
        await signInWithPopup(auth, google());
      }
    },
    async finishGoogleRedirect() {
      if (!canRedirectGoogle(auth) || sessionStorage.getItem(redirectKey) !== '1') return;
      sessionStorage.removeItem(redirectKey);
      await getRedirectResult(auth);
    },
    async reset(email: string) {
      try {
        await sendPasswordResetEmail(auth, email, { url: returnUrl });
      } catch (error) {
        // Return the same result for existing and unknown accounts.
        if (errorCode(error) !== 'auth/user-not-found') throw error;
      }
    },
    resend: (user: User) => verifyMail(auth, user, returnUrl),
    async checkVerification(user: User) {
      if (auth.currentUser?.uid !== user.uid) return false;
      await reload(user);
      if (user.emailVerified && auth.currentUser?.uid === user.uid) await getIdToken(user, true);
      return auth.currentUser?.uid === user.uid && user.emailVerified;
    },
    signOut: () => signOut(auth),
  };
}

export async function loadOrCreateProfile({ db, auth }: FirebaseServices, user: Pick<User, 'uid' | 'displayName'>) {
  const { createUserRepository, UserDataError } = await import('./repository');
  if (auth.currentUser?.uid !== user.uid) throw new UserDataError('signed-out');
  const repository = createUserRepository(db, auth);
  const read = () => repository.get('profiles', 'main');
  const profile = await read();
  if (profile && !profile.deleted) return profile.data;
  const data = { displayName: (user.displayName ?? '').trim().slice(0, 120) };
  try {
    await repository.applySync([{ before: null, after: { collection: 'profiles', id: 'main', data } }],
      { operationId: 'initialize-profile', kind: 'adjust' });
    if (auth.currentUser?.uid !== user.uid) throw new UserDataError('signed-out');
    return data;
  } catch (error) {
    if (!(error instanceof UserDataError) || error.code !== 'conflict') throw error;
    const concurrent = await read();
    if (!concurrent || concurrent.deleted) throw error;
    return concurrent.data;
  }
}
