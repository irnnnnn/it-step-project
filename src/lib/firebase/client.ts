import type { FirebaseApp, FirebaseOptions } from '@firebase/app';
import type { Auth } from '@firebase/auth';
import type { Firestore } from '@firebase/firestore';

type WebEnvironment = Readonly<Record<string, unknown>>;
type FirebaseAuthServices = { app: FirebaseApp; auth: Auth };
export interface FirebaseServices extends FirebaseAuthServices { db: Firestore }
export type FirebaseConnection<Services = FirebaseServices> =
  | { status: 'guest'; reason: 'missing-config' | 'invalid-config' | 'initialization-failed'; fields?: string[] }
  | { status: 'ready'; services: Services };

const requiredFields = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID'] as const;
const appName = 'smakota-web';

export function resolveFirebaseConfig(env: WebEnvironment): FirebaseOptions | Extract<FirebaseConnection, { status: 'guest' }> {
  const value = (field: string) => {
    const raw = env[`VITE_FIREBASE_${field}`];
    return typeof raw === 'string' ? raw.trim() : '';
  };
  const missing = requiredFields.filter((key) => !value(key));
  if (missing.length) return { status: 'guest', reason: 'missing-config', fields: missing.map((key) => `VITE_FIREBASE_${key}`) };

  const apiKey = value('API_KEY');
  const authDomain = value('AUTH_DOMAIN');
  const projectId = value('PROJECT_ID');
  const appId = value('APP_ID');
  if (!/^AIza[\w-]{35}$/.test(apiKey) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(authDomain) ||
      !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) || !/^1:\d+:web:[a-f0-9]+$/i.test(appId)) {
    return { status: 'guest', reason: 'invalid-config' };
  }
  return {
    apiKey, authDomain, projectId, appId,
    ...(value('MESSAGING_SENDER_ID') && { messagingSenderId: value('MESSAGING_SENDER_ID') }),
    ...(value('STORAGE_BUCKET') && { storageBucket: value('STORAGE_BUCKET') }),
    ...(value('MEASUREMENT_ID') && { measurementId: value('MEASUREMENT_ID') }),
  };
}

let pending: {
  config: FirebaseOptions;
  emulated: boolean;
  auth: Promise<FirebaseConnection<FirebaseAuthServices>>;
  services?: Promise<FirebaseConnection>;
} | undefined;

async function initializeAuth(config: FirebaseOptions, emulated: boolean): Promise<FirebaseConnection<FirebaseAuthServices>> {
  try {
    const [appSdk, authSdk] = await Promise.all([import('@firebase/app'), import('@firebase/auth')]);
    const existing = appSdk.getApps().find(({ name }) => name === appName);
    if (existing && Object.entries(config).some(([key, value]) => Reflect.get(existing.options, key) !== value)) {
      return { status: 'guest', reason: 'invalid-config' };
    }
    const app = existing ?? appSdk.initializeApp(config, appName);
    const auth = authSdk.getAuth(app);
    if (emulated) authSdk.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    return { status: 'ready', services: { app, auth } };
  } catch {
    return { status: 'guest', reason: 'initialization-failed' };
  }
}

// Signed-out visitors only need Authentication. Invalid or absent configuration keeps local mode.
export function getFirebaseAuth(env: WebEnvironment = import.meta.env ?? {}): Promise<FirebaseConnection<FirebaseAuthServices>> {
  const config = resolveFirebaseConfig(env);
  if ('status' in config) return Promise.resolve(config);
  const emulated = env.VITE_FIREBASE_USE_EMULATORS === 'true' && config.projectId === 'demo-smakota' &&
    typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (pending) return pending.emulated === emulated && JSON.stringify(pending.config) === JSON.stringify(config) ? pending.auth :
    Promise.resolve({ status: 'guest', reason: 'invalid-config' });

  const auth = initializeAuth(config, emulated).then((connection) => {
    if (connection.status === 'guest' && pending?.auth === auth) pending = undefined;
    return connection;
  });
  pending = { config, emulated, auth };
  return auth;
}

export async function getFirebaseServices(env?: WebEnvironment): Promise<FirebaseConnection> {
  const connection = await getFirebaseAuth(env);
  if (connection.status === 'guest') return connection;
  const runtime = pending!;
  runtime.services ??= import('@firebase/firestore').then((sdk): FirebaseConnection => {
    const db = sdk.getFirestore(connection.services.app);
    if (runtime.emulated) sdk.connectFirestoreEmulator(db, '127.0.0.1', 8088);
    return { status: 'ready', services: { ...connection.services, db } };
  }).catch(() => {
    runtime.services = undefined;
    return { status: 'guest', reason: 'initialization-failed' };
  });
  return runtime.services;
}
