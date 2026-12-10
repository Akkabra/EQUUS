import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export interface FcmWebConfig {
  apiKey: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
}

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function parseFcmWebConfigRaw(rawInput?: string | null): FcmWebConfig | null {
  const raw = (rawInput || '').trim();
  if (!raw) return null;

  const candidates = [raw];
  if (!raw.startsWith('{')) {
    candidates.push(`{${raw.replace(/,\s*$/, '')}}`);
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate.replace(/,\s*\}$/, '}')) as Partial<FcmWebConfig>;
      if (parsed.apiKey && parsed.projectId && parsed.messagingSenderId && parsed.appId) {
        return {
          apiKey: String(parsed.apiKey).trim(),
          projectId: String(parsed.projectId).trim(),
          messagingSenderId: String(parsed.messagingSenderId).trim(),
          appId: String(parsed.appId).trim(),
        };
      }
    } catch {
      // Try regex extraction for JS object literal (e.g. const firebaseConfig = { apiKey: "..." })
    }
  }

  const pick = (key: string): string | null => {
    const match = raw.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
    return match?.[1]?.trim() || null;
  };

  const apiKey = pick('apiKey');
  const projectId = pick('projectId');
  const messagingSenderId = pick('messagingSenderId');
  const appId = pick('appId');

  if (apiKey && projectId && messagingSenderId && appId) {
    return { apiKey, projectId, messagingSenderId, appId };
  }

  return null;
}

export function parseEnvFcmWebConfig(): FcmWebConfig | null {
  const raw =
    typeof import.meta.env.VITE_FIREBASE_FCM_CONFIG === 'string'
      ? import.meta.env.VITE_FIREBASE_FCM_CONFIG
      : '';
  return parseFcmWebConfigRaw(raw);
}

export function getFcmClientApp(dynamicConfig?: FcmWebConfig | null): FirebaseApp {
  const custom = parseEnvFcmWebConfig() || dynamicConfig || null;
  if (!custom || custom.projectId === firebaseConfig.projectId) {
    return app;
  }

  const existing = getApps().find((a) => a.name === 'equus-fcm');
  if (existing) {
    return existing;
  }

  return initializeApp(
    {
      apiKey: custom.apiKey,
      projectId: custom.projectId,
      messagingSenderId: custom.messagingSenderId,
      appId: custom.appId,
      authDomain: `${custom.projectId}.firebaseapp.com`,
    },
    'equus-fcm'
  );
}
