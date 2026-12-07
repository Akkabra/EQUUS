import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import { getFcmClientApp, type FcmWebConfig } from './firebase.ts';
import { apiRequest } from './api.ts';

const FCM_SW_URL = '/firebase-messaging-sw.js';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

let cachedMessaging: { projectId: string; instance: Messaging } | null = null;
let cachedDeviceToken: string | null = null;

export interface ForegroundPushMessage {
  title: string;
  body: string;
  actionUrl: string;
  category?: string;
}

export function sanitizeActionUrl(rawUrl?: string | null): string {
  if (typeof rawUrl !== 'string') return '/agenda';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/agenda';
}

export async function getBrowserPushEnvironment(): Promise<{
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
}> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { supported: false, permission: 'unsupported' };
  }
  const fcmSupported = await isSupported().catch(() => false);
  if (!fcmSupported) {
    return { supported: false, permission: 'unsupported' };
  }
  return { supported: true, permission: Notification.permission };
}

async function getMessagingInstance(fcmConfig?: FcmWebConfig | null): Promise<Messaging | null> {
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;

  const targetApp = getFcmClientApp(fcmConfig);
  const targetProjectId = targetApp.options.projectId || 'default';

  if (cachedMessaging && cachedMessaging.projectId === targetProjectId) {
    return cachedMessaging.instance;
  }

  const instance = getMessaging(targetApp);
  cachedMessaging = { projectId: targetProjectId, instance };
  return instance;
}

async function ensureFcmServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
    scope: FCM_SW_SCOPE,
  });

  if (registration.active) {
    return registration;
  }

  const worker = registration.installing || registration.waiting;
  if (!worker) {
    return registration;
  }

  await new Promise<void>((resolve) => {
    const onStateChange = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', onStateChange);
        resolve();
      }
    };
    worker.addEventListener('statechange', onStateChange);
    setTimeout(resolve, 4000);
  });

  return registration;
}

function resolveVapidKey(serverVapidKey?: string | null): string {
  const envKey = typeof import.meta.env.VITE_FIREBASE_VAPID_KEY === 'string'
    ? import.meta.env.VITE_FIREBASE_VAPID_KEY
    : '';
  return (envKey || serverVapidKey || '').trim();
}

export async function registerFcmForCurrentUser(
  serverVapidKey?: string | null,
  fcmConfig?: FcmWebConfig | null
): Promise<{ token: string }> {
  const env = await getBrowserPushEnvironment();
  if (!env.supported) {
    throw new Error('Este navegador no admite notificaciones push web.');
  }

  const vapidKey = resolveVapidKey(serverVapidKey);
  if (!vapidKey) {
    throw new Error(
      'Falta configurar la clave pública Web Push (VITE_FIREBASE_VAPID_KEY) para activar FCM.'
    );
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    throw new Error(
      'Debes conceder permiso de notificaciones en tu navegador para recibir avisos en tiempo real.'
    );
  }

  const messaging = await getMessagingInstance(fcmConfig);
  if (!messaging) {
    throw new Error('No se pudo inicializar Firebase Cloud Messaging en este dispositivo.');
  }

  const serviceWorkerRegistration = await ensureFcmServiceWorker();
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration,
  });

  if (!token) {
    throw new Error('No se obtuvo un token válido de mensajería para este navegador.');
  }

  cachedDeviceToken = token;
  await apiRequest('/api/push/tokens', {
    method: 'POST',
    body: JSON.stringify({ token, platform: 'web' }),
  });

  return { token };
}

export async function syncExistingFcmTokenIfGranted(
  serverVapidKey?: string | null,
  fcmConfig?: FcmWebConfig | null
): Promise<void> {
  const env = await getBrowserPushEnvironment();
  if (!env.supported || env.permission !== 'granted') return;

  const vapidKey = resolveVapidKey(serverVapidKey);
  if (!vapidKey) return;

  const messaging = await getMessagingInstance(fcmConfig);
  if (!messaging) return;

  try {
    const serviceWorkerRegistration = await ensureFcmServiceWorker();
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration,
    });
    if (token && token !== cachedDeviceToken) {
      cachedDeviceToken = token;
      await apiRequest('/api/push/tokens', {
        method: 'POST',
        body: JSON.stringify({ token, platform: 'web' }),
      });
    }
  } catch {
    // Silent background sync failure should never interrupt normal app usage
  }
}

export async function unregisterFcmForCurrentUser(
  fcmConfig?: FcmWebConfig | null
): Promise<void> {
  const messaging = await getMessagingInstance(fcmConfig);
  const tokenToDeactivate = cachedDeviceToken;

  if (messaging) {
    try {
      await deleteToken(messaging);
    } catch {
      // Ignore if token was already invalidated locally
    }
  }

  cachedDeviceToken = null;
  await apiRequest('/api/push/tokens', {
    method: 'DELETE',
    body: JSON.stringify(tokenToDeactivate ? { token: tokenToDeactivate } : {}),
  });
}

export function subscribeForegroundFcm(
  onMessageReceived: (msg: ForegroundPushMessage) => void,
  fcmConfig?: FcmWebConfig | null
): () => void {
  let cancelled = false;
  let unsubscribeFn: (() => void) | null = null;

  void (async () => {
    const messaging = await getMessagingInstance(fcmConfig);
    if (!messaging || cancelled) return;

    unsubscribeFn = onMessage(messaging, (payload: MessagePayload) => {
      const title =
        payload.notification?.title ||
        (typeof payload.data?.title === 'string' ? payload.data.title : '') ||
        'EQUUS — Notificación';
      const body =
        payload.notification?.body ||
        (typeof payload.data?.body === 'string' ? payload.data.body : '') ||
        '';
      const actionUrl = sanitizeActionUrl(
        (typeof payload.data?.actionUrl === 'string' ? payload.data.actionUrl : null) ||
          payload.fcmOptions?.link ||
          '/agenda'
      );
      const category =
        typeof payload.data?.category === 'string' ? payload.data.category : undefined;

      onMessageReceived({ title, body, actionUrl, category });
    });
  })();

  return () => {
    cancelled = true;
    if (unsubscribeFn) {
      unsubscribeFn();
    }
  };
}
