import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  arenas,
  attendance,
  attendanceQrSessions,
  bookings,
  horseActivity,
  horses,
  instructors,
  lessons,
  lessonTypes,
  schoolSettings,
  students,
} from '../../db/schema.ts';
import {
  getScopedAccessIds,
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

function getDatePartsInTimezone(date: Date, timeZone: string): { dateStr: string; hour: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      hour: Number(get('hour')),
    };
  } catch {
    return {
      dateStr: date.toISOString().slice(0, 10),
      hour: date.getUTCHours(),
    };
  }
}

function getSchoolDayRange(dateStr: string, timeZone: string): { start: Date; end: Date } {
  // Parse YYYY-MM-DD and cover local timezone window reliably (-14h/+38h narrowed by local date match)
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcMidnight = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 0, 0, 0));
  // For America/Bogota (UTC-5) and any global TZ, search +/- 18h around UTC day then verify TZ date string
  const start = new Date(utcMidnight.getTime() - 18 * 3_600_000);
  const end = new Date(utcMidnight.getTime() + 42 * 3_600_000);

  void timeZone;
  return { start, end };
}

function computeEndOfLocalDay(timeZone: string): { sessionDate: string; expiresAt: Date } {
  const now = new Date();
  const { dateStr, hour } = getDatePartsInTimezone(now, timeZone);
  // Remaining hours until 23:59 local time (at least 4 hours if generated late at night)
  const remainingHours = Math.max(4, 24 - hour);
  const expiresAt = new Date(now.getTime() + remainingHours * 3_600_000);
  return { sessionDate: dateStr, expiresAt };
}

function generateUniqueQrToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

async function getSchoolTimezone(schoolId: number): Promise<string> {
  const [row] = await db
    .select({ timezone: schoolSettings.timezone })
    .from(schoolSettings)
    .where(eq(schoolSettings.schoolId, schoolId))
    .limit(1);
  return row?.timezone || 'America/Bogota';
}

async function loadQrLessonSummary(schoolId: number, lessonId: number | null) {
  if (!lessonId) return null;
  const [row] = await db
    .select({
      id: lessons.id,
      title: lessons.title,
      startAt: lessons.startAt,
      endAt: lessons.endAt,
      durationMin: lessons.durationMin,
      instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
      arenaName: arenas.name,
      lessonTypeName: lessonTypes.name,
    })
    .from(lessons)
    .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
    .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
    .innerJoin(lessonTypes, eq(lessons.lessonTypeId, lessonTypes.id))
    .where(and(eq(lessons.id, lessonId), eq(lessons.schoolId, schoolId)))
    .limit(1);
  return row || null;
}

async function loadRecentQrCheckins(schoolId: number, lessonId: number | null, sessionDate: string) {
  const rows = await db
    .select({
      id: attendance.id,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      lessonTitle: lessons.title,
      recordedAt: attendance.recordedAt,
    })
    .from(attendance)
    .innerJoin(students, eq(attendance.studentId, students.id))
    .innerJoin(lessons, eq(attendance.lessonId, lessons.id))
    .where(
      and(
        eq(attendance.schoolId, schoolId),
        sql`coalesce(${attendance.observations}, '') ILIKE 'Registro%QR%'`,
        lessonId ? eq(attendance.lessonId, lessonId) : undefined,
        gte(attendance.recordedAt, new Date(Date.now() - 24 * 3_600_000))
      )
    )
    .orderBy(desc(attendance.recordedAt))
    .limit(6);

  void sessionDate;
  return rows;
}

// GET active QR session (auto-creates one if none active for today & selected scope)
router.get(
  '/attendance/qr-session',
  requireAuth,
  requireRoles(['owner', 'admin', 'instructor']),
  async (req: AuthRequest, res) => {
    try {
      const auth = req.auth!;
      const scope = await getScopedAccessIds(auth);
      const rawLessonId = req.query.lessonId ? Number(req.query.lessonId) : null;
      const lessonId =
        rawLessonId && Number.isInteger(rawLessonId) && rawLessonId > 0 ? rawLessonId : null;

      if (lessonId) {
        const [lessonRow] = await db
          .select({ id: lessons.id, instructorId: lessons.instructorId })
          .from(lessons)
          .where(and(eq(lessons.id, lessonId), eq(lessons.schoolId, auth.school.id)))
          .limit(1);

        if (!lessonRow) {
          return res.status(404).json({ error: 'Clase no encontrada.' });
        }
        if (auth.membership.role === 'instructor' && scope.instructorId !== lessonRow.instructorId) {
          return res.status(403).json({ error: 'Solo puedes gestionar QR para tus clases asignadas.' });
        }
      }

      const tz = await getSchoolTimezone(auth.school.id);
      const { sessionDate, expiresAt } = computeEndOfLocalDay(tz);
      const now = new Date();

      const [existing] = await db
        .select()
        .from(attendanceQrSessions)
        .where(
          and(
            eq(attendanceQrSessions.schoolId, auth.school.id),
            eq(attendanceQrSessions.active, true),
            eq(attendanceQrSessions.sessionDate, sessionDate),
            gt(attendanceQrSessions.expiresAt, now),
            lessonId ? eq(attendanceQrSessions.lessonId, lessonId) : isNull(attendanceQrSessions.lessonId)
          )
        )
        .orderBy(desc(attendanceQrSessions.createdAt))
        .limit(1);

      let session = existing;
      if (!session) {
        const [created] = await db
          .insert(attendanceQrSessions)
          .values({
            schoolId: auth.school.id,
            lessonId,
            createdByProfileId: auth.profile.id,
            token: generateUniqueQrToken(),
            sessionDate,
            expiresAt,
            active: true,
          })
          .returning();
        session = created;
      }

      const [lesson, recentCheckins] = await Promise.all([
        loadQrLessonSummary(auth.school.id, session.lessonId),
        loadRecentQrCheckins(auth.school.id, session.lessonId, session.sessionDate),
      ]);

      res.json({ session, lesson, recentCheckins });
    } catch (error) {
      console.error('GET /api/attendance/qr-session failed:', error);
      res.status(500).json({ error: 'No se pudo obtener el código QR de asistencia.' });
    }
  }
);

// POST generate/rotate a brand-new unique QR token (invalidates prior active QR for same scope)
router.post(
  '/attendance/qr-session',
  requireAuth,
  requireRoles(['owner', 'admin', 'instructor']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          lessonId: z.coerce.number().int().positive().nullable().optional(),
        })
        .safeParse(req.body ?? {});

      if (!parsed.success) {
        return res.status(400).json({ error: 'Parámetros de generación de QR inválidos.' });
      }

      const auth = req.auth!;
      const scope = await getScopedAccessIds(auth);
      const lessonId = parsed.data.lessonId ?? null;

      if (lessonId) {
        const [lessonRow] = await db
          .select({ id: lessons.id, instructorId: lessons.instructorId })
          .from(lessons)
          .where(and(eq(lessons.id, lessonId), eq(lessons.schoolId, auth.school.id)))
          .limit(1);

        if (!lessonRow) {
          return res.status(404).json({ error: 'Clase no encontrada.' });
        }
        if (auth.membership.role === 'instructor' && scope.instructorId !== lessonRow.instructorId) {
          return res.status(403).json({ error: 'Solo puedes generar QR para tus clases asignadas.' });
        }
      }

      const tz = await getSchoolTimezone(auth.school.id);
      const { sessionDate, expiresAt } = computeEndOfLocalDay(tz);

      const session = await db.transaction(async (tx) => {
        await tx
          .update(attendanceQrSessions)
          .set({ active: false })
          .where(
            and(
              eq(attendanceQrSessions.schoolId, auth.school.id),
              eq(attendanceQrSessions.active, true),
              lessonId
                ? eq(attendanceQrSessions.lessonId, lessonId)
                : isNull(attendanceQrSessions.lessonId)
            )
          );

        const [created] = await tx
          .insert(attendanceQrSessions)
          .values({
            schoolId: auth.school.id,
            lessonId,
            createdByProfileId: auth.profile.id,
            token: generateUniqueQrToken(),
            sessionDate,
            expiresAt,
            active: true,
          })
          .returning();

        return created;
      });

      await recordAuditLog(req, 'ROTATE_QR_ATTENDANCE', 'attendance_qr_sessions', session.id, {
        lessonId,
        sessionDate,
      });

      const [lesson, recentCheckins] = await Promise.all([
        loadQrLessonSummary(auth.school.id, session.lessonId),
        loadRecentQrCheckins(auth.school.id, session.lessonId, session.sessionDate),
      ]);

      res.status(201).json({ session, lesson, recentCheckins });
    } catch (error) {
      console.error('POST /api/attendance/qr-session failed:', error);
      res.status(500).json({ error: 'No se pudo generar un nuevo código QR.' });
    }
  }
);

async function findMatchingBookingsForCheckIn(params: {
  schoolId: number;
  studentIds: number[];
  qrSession: typeof attendanceQrSessions.$inferSelect;
  timeZone: string;
}) {
  const { schoolId, studentIds, qrSession, timeZone } = params;
  if (studentIds.length === 0) return [];

  const { start, end } = getSchoolDayRange(qrSession.sessionDate, timeZone);

  const rows = await db
    .select({
      bookingId: bookings.id,
      lessonId: lessons.id,
      lessonTitle: lessons.title,
      lessonTypeName: lessonTypes.name,
      startAt: lessons.startAt,
      endAt: lessons.endAt,
      durationMin: lessons.durationMin,
      arenaName: arenas.name,
      instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
      studentId: students.id,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      horseId: bookings.horseId,
      horseName: horses.name,
      attendanceStatus: attendance.status,
      attendanceRecordedAt: attendance.recordedAt,
    })
    .from(bookings)
    .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
    .innerJoin(lessonTypes, eq(lessons.lessonTypeId, lessonTypes.id))
    .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
    .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
    .innerJoin(students, eq(bookings.studentId, students.id))
    .leftJoin(horses, eq(bookings.horseId, horses.id))
    .leftJoin(attendance, eq(attendance.bookingId, bookings.id))
    .where(
      and(
        eq(bookings.schoolId, schoolId),
        inArray(bookings.studentId, studentIds),
        eq(bookings.status, 'confirmed'),
        ne(lessons.status, 'cancelled'),
        qrSession.lessonId
          ? eq(bookings.lessonId, qrSession.lessonId)
          : and(gte(lessons.startAt, start), lte(lessons.startAt, end))
      )
    )
    .orderBy(asc(lessons.startAt));

  if (qrSession.lessonId) {
    return rows;
  }

  return rows.filter(
    (r) => getDatePartsInTimezone(new Date(r.startAt), timeZone).dateStr === qrSession.sessionDate
  );
}

// GET preview matching classes/bookings for an authenticated user scanning the QR URL
router.get('/attendance/qr-checkin/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = String(req.query.token || '').trim();
    if (token.length < 16) {
      return res.status(400).json({ error: 'Código QR inválido o incompleto.' });
    }

    const auth = req.auth!;
    const [qrSession] = await db
      .select()
      .from(attendanceQrSessions)
      .where(and(eq(attendanceQrSessions.token, token), eq(attendanceQrSessions.schoolId, auth.school.id)))
      .limit(1);

    if (!qrSession) {
      return res.status(404).json({ error: 'El código QR no corresponde a esta escuela o no es válido.' });
    }
    if (!qrSession.active || qrSession.expiresAt.getTime() <= Date.now()) {
      return res.status(410).json({
        error: 'Este código QR expiró o fue reemplazado. Solicita al instructor generar uno nuevo en el Panel.',
      });
    }

    const scope = await getScopedAccessIds(auth);
    const lesson = await loadQrLessonSummary(auth.school.id, qrSession.lessonId);

    if (scope.isStaff) {
      return res.json({
        valid: true,
        mode: 'staff_preview',
        session: qrSession,
        lesson,
        candidates: [],
      });
    }

    if (!scope.studentIds || scope.studentIds.length === 0) {
      return res.json({
        valid: true,
        mode: 'unlinked_profile',
        session: qrSession,
        lesson,
        candidates: [],
      });
    }

    const tz = await getSchoolTimezone(auth.school.id);
    const candidates = await findMatchingBookingsForCheckIn({
      schoolId: auth.school.id,
      studentIds: scope.studentIds,
      qrSession,
      timeZone: tz,
    });

    res.json({
      valid: true,
      mode: 'student_checkin',
      session: qrSession,
      lesson,
      candidates,
    });
  } catch (error) {
    console.error('GET /api/attendance/qr-checkin/preview failed:', error);
    res.status(500).json({ error: 'No se pudo validar el código QR.' });
  }
});

// POST confirm student mobile attendance check-in via QR token
router.post('/attendance/qr-checkin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        token: z.string().min(16).max(160),
        bookingId: z.coerce.number().int().positive().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Código QR inválido.' });
    }

    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    if (scope.isStaff) {
      return res.status(403).json({
        error: 'El registro automático por QR es exclusivo para estudiantes y acudientes.',
      });
    }

    if (!scope.studentIds || scope.studentIds.length === 0) {
      return res.status(403).json({
        error: 'Tu cuenta aún no está vinculada a un estudiante activo en la escuela.',
      });
    }

    const [qrSession] = await db
      .select()
      .from(attendanceQrSessions)
      .where(
        and(
          eq(attendanceQrSessions.token, parsed.data.token.trim()),
          eq(attendanceQrSessions.schoolId, auth.school.id)
        )
      )
      .limit(1);

    if (!qrSession) {
      return res.status(404).json({ error: 'El código QR no corresponde a esta escuela o no es válido.' });
    }
    if (!qrSession.active || qrSession.expiresAt.getTime() <= Date.now()) {
      return res.status(410).json({
        error: 'Este código QR expiró o fue reemplazado. Solicita al instructor generar uno nuevo.',
      });
    }

    const tz = await getSchoolTimezone(auth.school.id);
    const matches = await findMatchingBookingsForCheckIn({
      schoolId: auth.school.id,
      studentIds: scope.studentIds,
      qrSession,
      timeZone: tz,
    });

    const filtered = parsed.data.bookingId
      ? matches.filter((m) => m.bookingId === parsed.data.bookingId)
      : matches;

    if (filtered.length === 0) {
      return res.status(404).json({
        error: qrSession.lessonId
          ? 'No tienes una reserva confirmada para la clase asociada a este código QR.'
          : 'No tienes clases confirmadas para hoy que coincidan con este registro.',
      });
    }

    if (filtered.length > 1) {
      return res.status(409).json({
        error: 'Tienes más de una clase disponible hoy. Selecciona la clase a confirmar.',
        requiresSelection: true,
        candidates: filtered,
      });
    }

    const target = filtered[0];

    const outcome = await db.transaction(async (tx) => {
      const [existingAtt] = await tx
        .select()
        .from(attendance)
        .where(eq(attendance.bookingId, target.bookingId))
        .limit(1);

      if (existingAtt && (existingAtt.status === 'present' || existingAtt.status === 'late')) {
        return {
          alreadyRecorded: true,
          attendance: existingAtt,
        };
      }

      const [upserted] = await tx
        .insert(attendance)
        .values({
          schoolId: auth.school.id,
          bookingId: target.bookingId,
          lessonId: target.lessonId,
          studentId: target.studentId,
          status: 'present',
          recordedByProfileId: auth.profile.id,
          observations: 'Registro por código QR móvil',
        })
        .onConflictDoUpdate({
          target: attendance.bookingId,
          set: {
            status: 'present',
            recordedByProfileId: auth.profile.id,
            recordedAt: new Date(),
            observations: 'Registro por código QR móvil',
          },
        })
        .returning();

      if (!existingAtt && target.horseId) {
        await tx.insert(horseActivity).values({
          horseId: target.horseId,
          lessonId: target.lessonId,
          activityDate: qrSession.sessionDate,
          durationMinutes: target.durationMin,
          notes: `Clase (Check-in QR): ${target.lessonTitle}`,
        });
      }

      await tx
        .update(attendanceQrSessions)
        .set({
          scansCount: sql`${attendanceQrSessions.scansCount} + 1`,
        })
        .where(eq(attendanceQrSessions.id, qrSession.id));

      return {
        alreadyRecorded: false,
        attendance: upserted,
      };
    });

    if (!outcome.alreadyRecorded) {
      await recordAuditLog(req, 'QR_CHECKIN_ATTENDANCE', 'attendance', outcome.attendance.id, {
        bookingId: target.bookingId,
        lessonId: target.lessonId,
        studentId: target.studentId,
        qrSessionId: qrSession.id,
      });
    }

    res.json({
      alreadyRecorded: outcome.alreadyRecorded,
      attendance: outcome.attendance,
      booking: target,
    });
  } catch (error) {
    console.error('POST /api/attendance/qr-checkin failed:', error);
    res.status(500).json({ error: 'No se pudo registrar la asistencia mediante QR.' });
  }
});

export default router;
