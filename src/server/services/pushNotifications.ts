import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  guardians,
  instructors,
  notificationPreferences,
  notifications,
  pushTokens,
  studentGuardians,
  students,
} from '../../db/schema.ts';
import { adminMessaging } from '../../lib/firebase-admin.ts';

export interface NotificationDispatchInput {
  schoolId: number;
  recipientProfileIds: number[];
  title: string;
  message: string;
  category: 'schedule' | 'evaluations' | 'general' | 'payments' | 'health';
  actionUrl?: string;
}

export interface NotificationDispatchResult {
  inAppSent: number;
  pushSent: number;
  pushFailed: number;
  pushError?: string;
}

const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

export function formatEsDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Bogota',
  }).format(d);
}

export async function getInstructorProfileId(instructorId: number): Promise<number | null> {
  const [row] = await db
    .select({ profileId: instructors.profileId })
    .from(instructors)
    .where(eq(instructors.id, instructorId))
    .limit(1);
  return row?.profileId ?? null;
}

export async function getStudentAndGuardianProfileIds(studentIds: number[]): Promise<number[]> {
  if (studentIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(studentIds));

  const [stuRows, guardRows] = await Promise.all([
    db
      .select({ profileId: students.profileId })
      .from(students)
      .where(inArray(students.id, uniqueIds)),
    db
      .select({ profileId: guardians.profileId })
      .from(studentGuardians)
      .innerJoin(guardians, eq(studentGuardians.guardianId, guardians.id))
      .where(inArray(studentGuardians.studentId, uniqueIds)),
  ]);

  const ids = new Set<number>();
  for (const s of stuRows) {
    if (s.profileId) ids.add(s.profileId);
  }
  for (const g of guardRows) {
    if (g.profileId) ids.add(g.profileId);
  }
  return Array.from(ids);
}

export async function dispatchUserNotifications(
  input: NotificationDispatchInput
): Promise<NotificationDispatchResult> {
  const uniqueRecipients = Array.from(
    new Set(input.recipientProfileIds.filter((id) => Number.isInteger(id) && id > 0))
  );

  if (uniqueRecipients.length === 0) {
    return { inAppSent: 0, pushSent: 0, pushFailed: 0 };
  }

  try {
    const prefsRows = await db
      .select()
      .from(notificationPreferences)
      .where(inArray(notificationPreferences.profileId, uniqueRecipients));

    const prefsMap = new Map(prefsRows.map((p) => [p.profileId, p]));

    const inAppRecipients = uniqueRecipients.filter((pid) => {
      const pref = prefsMap.get(pid);
      return pref ? pref.inAppEnabled : true;
    });

    const pushRecipients = uniqueRecipients.filter((pid) => {
      const pref = prefsMap.get(pid);
      if (!pref) return true;
      if (!pref.pushEnabled) return false;
      if (input.category === 'schedule' && !pref.lessonReminders) return false;
      return true;
    });

    if (inAppRecipients.length > 0) {
      await db.insert(notifications).values(
        inAppRecipients.map((pid) => ({
          schoolId: input.schoolId,
          recipientProfileId: pid,
          title: input.title,
          message: input.message,
          category: input.category,
          actionUrl: input.actionUrl || '/',
        }))
      );
    }

    let pushSent = 0;
    let pushFailed = 0;
    let pushError: string | undefined;

    if (pushRecipients.length > 0) {
      const tokenRows = await db
        .select({ id: pushTokens.id, token: pushTokens.token })
        .from(pushTokens)
        .where(and(inArray(pushTokens.profileId, pushRecipients), eq(pushTokens.active, true)));

      if (tokenRows.length > 0) {
        const tokens = tokenRows.map((t) => t.token);
        try {
          const batchResponse = await adminMessaging.sendEachForMulticast({
            tokens,
            notification: {
              title: input.title,
              body: input.message,
            },
            data: {
              category: input.category,
              actionUrl: input.actionUrl || '/',
              title: input.title,
              body: input.message,
            },
            webpush: {
              fcmOptions: {
                link: input.actionUrl || '/',
              },
              notification: {
                icon: '/pwa-192x192.png',
                badge: '/pwa-192x192.png',
              },
            },
          });

          pushSent = batchResponse.successCount;
          pushFailed = batchResponse.failureCount;

          const staleTokens: string[] = [];
          let firstFailureCode: string | undefined;
          batchResponse.responses.forEach((resp, idx) => {
            if (!resp.success && resp.error) {
              if (!firstFailureCode) firstFailureCode = resp.error.code;
              if (STALE_TOKEN_CODES.has(resp.error.code)) {
                staleTokens.push(tokens[idx]);
              }
            }
          });

          if (pushSent === 0 && firstFailureCode === 'messaging/mismatched-credential') {
            pushError =
              'El servidor no tiene credenciales FCM válidas para este proyecto Firebase (configura FIREBASE_SERVICE_ACCOUNT_JSON).';
          } else if (pushSent === 0 && firstFailureCode) {
            pushError = `No se pudo entregar el push (${firstFailureCode}).`;
          }

          if (staleTokens.length > 0) {
            await db
              .update(pushTokens)
              .set({ active: false })
              .where(inArray(pushTokens.token, staleTokens));
          }
        } catch (fcmErr: unknown) {
          pushFailed = tokens.length;
          const code =
            typeof fcmErr === 'object' && fcmErr !== null && 'code' in fcmErr
              ? String((fcmErr as { code?: unknown }).code)
              : '';
          if (code === 'messaging/mismatched-credential') {
            pushError =
              'Falta configurar la cuenta de servicio de Firebase (FIREBASE_SERVICE_ACCOUNT_JSON) con permisos de Cloud Messaging.';
          } else {
            pushError = 'Error comunicando con Firebase Cloud Messaging desde el servidor.';
          }
          console.error('FCM multicast send error:', fcmErr);
        }
      }
    }

    return {
      inAppSent: inAppRecipients.length,
      pushSent,
      pushFailed,
      pushError,
    };
  } catch (error) {
    console.error('dispatchUserNotifications failed:', error);
    return { inAppSent: 0, pushSent: 0, pushFailed: 0 };
  }
}
