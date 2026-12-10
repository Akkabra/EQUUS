import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';

function resolveFirebaseProjectId(): string {
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envProjectId) return envProjectId;

  const candidatePaths: string[] = [];
  try {
    candidatePaths.push(path.resolve(process.cwd(), 'firebase-applet-config.json'));
  } catch {
    // ignore cwd errors
  }

  try {
    if (typeof __dirname === 'string' && __dirname) {
      candidatePaths.push(path.resolve(__dirname, '../../firebase-applet-config.json'));
    } else if (typeof import.meta !== 'undefined' && typeof import.meta.dirname === 'string') {
      candidatePaths.push(path.resolve(import.meta.dirname, '../../firebase-applet-config.json'));
    }
  } catch {
    // ignore dirname resolution errors in bundled runtimes
  }

  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
        if (parsed.projectId) return parsed.projectId;
      }
    } catch {
      // Try next candidate
    }
  }
  return 'model-river-pg33w';
}

const defaultAdminApp: App = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolveFirebaseProjectId(),
    });

interface ServiceAccountShape {
  project_id: string;
  client_email: string;
  private_key: string;
  [key: string]: unknown;
}

function tryJsonParseObject(candidate: string): Record<string, unknown> | null {
  const cleaned = candidate.trim().replace(/,\s*\}$/, '}');
  for (const attempt of [candidate.trim(), cleaned]) {
    try {
      let parsed: unknown = JSON.parse(attempt);
      if (typeof parsed === 'string') {
        parsed = JSON.parse(parsed);
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next parsing strategy
    }
  }
  return null;
}

export function parseServiceAccountJson(rawInput: string): ServiceAccountShape | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const candidates: string[] = [trimmed];

  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.slice(1, -1).trim().startsWith('{'))
  ) {
    candidates.push(trimmed.slice(1, -1).trim());
  }

  // Handle pasted JSON body missing outer { } (e.g. starting directly with "type": "service_account")
  if (!trimmed.startsWith('{')) {
    const body = trimmed.replace(/,\s*$/, '');
    candidates.push(`{${body}}`);
  }

  // Handle Base64-encoded service account JSON
  if (!trimmed.includes('{') && !trimmed.includes(' ') && trimmed.length > 64) {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        candidates.push(decoded);
      }
    } catch {
      // Not valid base64
    }
  }

  for (const candidate of candidates) {
    const parsed = tryJsonParseObject(candidate);
    if (
      parsed &&
      typeof parsed.project_id === 'string' &&
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string'
    ) {
      return {
        ...parsed,
        project_id: parsed.project_id.trim(),
        client_email: parsed.client_email.trim(),
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
  }

  // Fallback extraction if literal unescaped newlines were introduced inside private_key
  const projectMatch = trimmed.match(/"project_id"\s*:\s*"([^"]+)"/);
  const emailMatch = trimmed.match(/"client_email"\s*:\s*"([^"]+)"/);
  const keyMatch = trimmed.match(/"private_key"\s*:\s*"([\s\S]*?-----END PRIVATE KEY-----(?:\\n|\r?\n)?)"/);
  if (projectMatch?.[1] && emailMatch?.[1] && keyMatch?.[1]) {
    return {
      type: 'service_account',
      project_id: projectMatch[1].trim(),
      client_email: emailMatch[1].trim(),
      private_key: keyMatch[1].replace(/\\n/g, '\n').replace(/\r\n/g, '\n'),
    };
  }

  return null;
}

function resolveFcmAdminApp(): { app: App; customServiceAccount: boolean } {
  const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawServiceAccount) {
    return { app: defaultAdminApp, customServiceAccount: false };
  }

  const parsed = parseServiceAccountJson(rawServiceAccount);
  if (!parsed) {
    console.warn(
      'FIREBASE_SERVICE_ACCOUNT_JSON configurado pero incompleto: verifica que incluya project_id, client_email y private_key completos.'
    );
    return { app: defaultAdminApp, customServiceAccount: false };
  }

  try {
    const existing = getApps().find((a) => a.name === 'equus-fcm-admin');
    if (existing) {
      return { app: existing, customServiceAccount: true };
    }

    const fcmApp = initializeApp(
      {
        credential: cert(parsed as Parameters<typeof cert>[0]),
        projectId: parsed.project_id,
      },
      'equus-fcm-admin'
    );
    return { app: fcmApp, customServiceAccount: true };
  } catch (err) {
    console.warn('No se pudo inicializar la cuenta de servicio FCM:', err);
    return { app: defaultAdminApp, customServiceAccount: false };
  }
}

const fcmAdmin = resolveFcmAdminApp();

export const adminAuth = getAuth(defaultAdminApp);
export const adminMessaging = getMessaging(fcmAdmin.app);
export const hasCustomFcmServiceAccount = fcmAdmin.customServiceAccount;
