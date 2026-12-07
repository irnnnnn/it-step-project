import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

type WebEnvironment = Readonly<Record<string, unknown>>;
export interface FirebaseServices { app: FirebaseApp; auth: Auth; db: Firestore }
export type FirebaseConnection =
  | { status: 'guest'; reason: 'missing-config' | 'invalid-config' | 'initialization-failed'; fields?: string[] }
  | { status: 'ready'; services: FirebaseServices };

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

let pending: { config: FirebaseOptions; result: Promise<FirebaseConnection> } | undefined;

async function initialize(config: FirebaseOptions): Promise<FirebaseConnection> {
  try {
    const [appSdk, authSdk, firestoreSdk] = await Promise.all([
      import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
    ]);
    const existing = appSdk.getApps().find(({ name }) => name === appName);
    if (existing && Object.entries(config).some(([key, value]) => Reflect.get(existing.options, key) !== value)) {
      return { status: 'guest', reason: 'invalid-config' };
    }
    const app = existing ?? appSdk.initializeApp(config, appName);
    return { status: 'ready', services: { app, auth: authSdk.getAuth(app), db: firestoreSdk.getFirestore(app) } };
  } catch {
    return { status: 'guest', reason: 'initialization-failed' };
  }
}

// Account flows call this explicitly. Guest routes do not load the SDK or subscribe to Firebase.
export function getFirebaseServices(env: WebEnvironment = import.meta.env ?? {}): Promise<FirebaseConnection> {
  const config = resolveFirebaseConfig(env);
  if ('status' in config) return Promise.resolve(config);
  if (pending) return JSON.stringify(pending.config) === JSON.stringify(config) ? pending.result :
    Promise.resolve({ status: 'guest', reason: 'invalid-config' });

  const result = initialize(config).then((connection) => {
    if (connection.status === 'guest') pending = undefined;
    return connection;
  });
  pending = { config, result };
  return result;
}
