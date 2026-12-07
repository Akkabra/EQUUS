import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  arenas,
  attendance,
  bookings,
  guardians,
  horseHealthRecords,
  horses,
  instructors,
  lessons,
  lessonTypes,
  notificationPreferences,
  notifications,
  payments,
  profiles,
  pushTokens,
  rolePermissions,
  schoolSettings,
  schools,
  studentPackages,
  students,
  subscriptions,
} from '../../db/schema.ts';
import {
  getScopedAccessIds,
  recordAuditLog,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { optionalSafeImageUrlSchema, parseId } from '../utils/validation.ts';
import { dispatchUserNotifications } from '../services/pushNotifications.ts';
import { hasCustomFcmServiceAccount } from '../../lib/firebase-admin.ts';

const router = Router();

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const [schoolRow] = await db
      .select()
      .from(schools)
      .where(eq(schools.id, auth.school.id))
      .limit(1);

    const [settingsRow] = await db
      .select()
      .from(schoolSettings)
      .where(eq(schoolSettings.schoolId, auth.school.id))
      .limit(1);

    const [subscriptionRow] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.schoolId, auth.school.id))
      .limit(1);

    const perms = await db
      .select()
      .from(rolePermissions)
      .where(
        and(
          eq(rolePermissions.schoolId, auth.school.id),
          eq(rolePermissions.role, auth.membership.role)
        )
      );

    const unreadRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientProfileId, auth.profile.id),
          eq(notifications.isRead, false)
        )
      );

    const scope = await getScopedAccessIds(auth);

    const [linkedInstructorRow] = scope.instructorId
      ? await db
          .select({
            id: instructors.id,
            firstName: instructors.firstName,
            lastName: instructors.lastName,
            specialties: instructors.specialties,
          })
          .from(instructors)
          .where(eq(instructors.id, scope.instructorId))
          .limit(1)
      : [null];

    const [linkedGuardianRow] = scope.guardianId
      ? await db
          .select({
            id: guardians.id,
            firstName: guardians.firstName,
            lastName: guardians.lastName,
            phone: guardians.phone,
          })
          .from(guardians)
          .where(eq(guardians.id, scope.guardianId))
          .limit(1)
      : [null];

    const linkedStudentRows =
      scope.studentIds && scope.studentIds.length > 0
        ? await db
            .select({
              id: students.id,
              firstName: students.firstName,
              lastName: students.lastName,
              level: students.level,
              status: students.status,
            })
            .from(students)
            .where(inArray(students.id, scope.studentIds))
        : [];

    res.json({
      profile: auth.profile,
      role: auth.membership.role,
      school: schoolRow,
      settings: settingsRow,
      subscription: subscriptionRow || null,
      permissions: perms,
      unreadNotifications: unreadRows[0]?.count ?? 0,
      scope,
      linkedEntities: {
        instructor: linkedInstructorRow || null,
        guardian: linkedGuardianRow || null,
        students: linkedStudentRows,
      },
    });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: 'No se pudo cargar la sesión del usuario.' });
  }
});

router.patch('/me/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        fullName: z.string().min(2).max(120),
        phone: z.string().max(40).optional().nullable(),
        avatarUrl: optionalSafeImageUrlSchema,
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de perfil inválidos.' });
    }

    const [updated] = await db
      .update(profiles)
      .set({
        fullName: parsed.data.fullName.trim(),
        phone: parsed.data.phone?.trim() || null,
        avatarUrl: parsed.data.avatarUrl || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.auth!.profile.id))
      .returning();

    await recordAuditLog(req, 'UPDATE_OWN_PROFILE', 'profiles', req.auth!.profile.id, {
      fullName: updated.fullName,
    });

    res.json({ profile: updated });
  } catch (error) {
    console.error('PATCH /api/me/profile failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu perfil.' });
  }
});

router.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const schoolId = auth.school.id;
    const scope = await getScopedAccessIds(auth);

    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const sevenDaysAhead = new Date(now);
    sevenDaysAhead.setDate(now.getDate() + 7);
    const fourteenDaysAhead = new Date(now);
    fourteenDaysAhead.setDate(now.getDate() + 14);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Filter student IDs if student or guardian
    const studentFilter =
      scope.studentIds !== null
        ? scope.studentIds.length > 0
          ? inArray(students.id, scope.studentIds)
          : sql`false`
        : undefined;

    const [activeStudentsRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(students)
      .where(
        and(
          eq(students.schoolId, schoolId),
          eq(students.status, 'active'),
          studentFilter
        )
      );

    const [horsesSummary] = await db
      .select({
        total: sql<number>`count(*)::int`,
        available: sql<number>`count(*) filter (where ${horses.status} = 'available')::int`,
        resting: sql<number>`count(*) filter (where ${horses.status} = 'resting')::int`,
        medicalLeave: sql<number>`count(*) filter (where ${horses.status} = 'medical_leave')::int`,
      })
      .from(horses)
      .where(eq(horses.schoolId, schoolId));

    const [instructorsSummary] = await db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(instructors)
      .where(and(eq(instructors.schoolId, schoolId), eq(instructors.status, 'active')));

    const lessonScopeCondition =
      scope.instructorId !== null
        ? eq(lessons.instructorId, scope.instructorId)
        : undefined;

    const todayLessonsRows = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        startAt: lessons.startAt,
        endAt: lessons.endAt,
        durationMin: lessons.durationMin,
        capacity: lessons.capacity,
        requiredLevel: lessons.requiredLevel,
        status: lessons.status,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
        arenaName: arenas.name,
        lessonTypeName: lessonTypes.name,
        colorHex: lessonTypes.colorHex,
      })
      .from(lessons)
      .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
      .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
      .innerJoin(lessonTypes, eq(lessons.lessonTypeId, lessonTypes.id))
      .where(
        and(
          eq(lessons.schoolId, schoolId),
          gte(lessons.startAt, startOfDay),
          lte(lessons.startAt, endOfDay),
          lessonScopeCondition
        )
      )
      .orderBy(asc(lessons.startAt));

    const upcomingLessonsRows = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        startAt: lessons.startAt,
        endAt: lessons.endAt,
        capacity: lessons.capacity,
        status: lessons.status,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
        arenaName: arenas.name,
      })
      .from(lessons)
      .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
      .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
      .where(
        and(
          eq(lessons.schoolId, schoolId),
          gte(lessons.startAt, now),
          lte(lessons.startAt, sevenDaysAhead),
          eq(lessons.status, 'scheduled'),
          lessonScopeCondition
        )
      )
      .orderBy(asc(lessons.startAt))
      .limit(8);

    const bookingFilter =
      scope.studentIds !== null
        ? scope.studentIds.length > 0
          ? inArray(bookings.studentId, scope.studentIds)
          : sql`false`
        : undefined;

    const [bookingsTodayRes] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookings)
      .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
      .where(
        and(
          eq(bookings.schoolId, schoolId),
          eq(bookings.status, 'confirmed'),
          gte(lessons.startAt, startOfDay),
          lte(lessons.startAt, endOfDay),
          bookingFilter
        )
      );

    // Financial metrics (scoped for student/guardian, full for owner/admin, hidden for instructor)
    let pendingPaymentsCount = 0;
    let pendingPaymentsTotalCents = 0;
    let overduePaymentsCount = 0;
    let overduePaymentsTotalCents = 0;
    let monthlyRevenueCents = 0;
    let revenueSeries: Array<{ month: string; revenue: number; pending: number }> = [];

    if (auth.membership.role !== 'instructor') {
      const payStudentFilter =
        scope.studentIds !== null
          ? scope.studentIds.length > 0
            ? inArray(payments.studentId, scope.studentIds)
            : sql`false`
          : undefined;

      const [pendingRes] = await db
        .select({
          count: sql<number>`count(*)::int`,
          total: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int`,
          overdueCount: sql<number>`count(*) filter (where ${payments.status} = 'overdue')::int`,
          overdueTotal: sql<number>`coalesce(sum(case when ${payments.status} = 'overdue' then ${payments.amountCents} else 0 end), 0)::int`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.schoolId, schoolId),
            inArray(payments.status, ['pending', 'overdue']),
            payStudentFilter
          )
        );

      const [paidMonthRes] = await db
        .select({
          total: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.schoolId, schoolId),
            eq(payments.status, 'paid'),
            gte(payments.paymentDate, startOfMonth.toISOString().slice(0, 10)),
            payStudentFilter
          )
        );

      pendingPaymentsCount = pendingRes?.count ?? 0;
      pendingPaymentsTotalCents = pendingRes?.total ?? 0;
      overduePaymentsCount = pendingRes?.overdueCount ?? 0;
      overduePaymentsTotalCents = pendingRes?.overdueTotal ?? 0;
      monthlyRevenueCents = paidMonthRes?.total ?? 0;

      // Last 6 months revenue series from real payments
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const rawSeries = await db
        .select({
          monthKey: sql<string>`to_char(${payments.paymentDate}::date, 'YYYY-MM')`,
          paid: sql<number>`coalesce(sum(case when ${payments.status} = 'paid' then ${payments.amountCents} else 0 end), 0)::int`,
          pending: sql<number>`coalesce(sum(case when ${payments.status} in ('pending', 'overdue') then ${payments.amountCents} else 0 end), 0)::int`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.schoolId, schoolId),
            gte(payments.paymentDate, sixMonthsAgo.toISOString().slice(0, 10)),
            payStudentFilter
          )
        )
        .groupBy(sql`to_char(${payments.paymentDate}::date, 'YYYY-MM')`)
        .orderBy(sql`to_char(${payments.paymentDate}::date, 'YYYY-MM')`);

      revenueSeries = rawSeries.map((r) => ({
        month: r.monthKey,
        revenue: Math.round(r.paid / 100),
        pending: Math.round(r.pending / 100),
      }));
    }

    // Operational alerts computed directly from PostgreSQL
    const alerts: Array<{ id: string; severity: 'high' | 'medium'; category: string; title: string; detail: string; href: string }> = [];

    if (scope.isAdmin) {
      const overduePays = await db
        .select({
          id: payments.id,
          amountCents: payments.amountCents,
          concept: payments.concept,
          studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        })
        .from(payments)
        .innerJoin(students, eq(payments.studentId, students.id))
        .where(and(eq(payments.schoolId, schoolId), eq(payments.status, 'overdue')))
        .limit(4);

      for (const p of overduePays) {
        alerts.push({
          id: `pay-${p.id}`,
          severity: 'high',
          category: 'Pago vencido',
          title: p.studentName,
          detail: `${p.concept} — $${(p.amountCents / 100).toLocaleString('es-CO')}`,
          href: '/pagos',
        });
      }
    }

    if (scope.isStaff) {
      const dueHealth = await db
        .select({
          id: horseHealthRecords.id,
          title: horseHealthRecords.title,
          nextDueDate: horseHealthRecords.nextDueDate,
          horseName: horses.name,
        })
        .from(horseHealthRecords)
        .innerJoin(horses, eq(horseHealthRecords.horseId, horses.id))
        .where(
          and(
            eq(horses.schoolId, schoolId),
            lte(horseHealthRecords.nextDueDate, fourteenDaysAhead.toISOString().slice(0, 10)),
            gte(horseHealthRecords.nextDueDate, startOfDay.toISOString().slice(0, 10))
          )
        )
        .limit(4);

      for (const h of dueHealth) {
        alerts.push({
          id: `health-${h.id}`,
          severity: 'medium',
          category: 'Control sanitario',
          title: `${h.horseName} · ${h.title}`,
          detail: `Próxima fecha: ${h.nextDueDate}`,
          href: '/caballos',
        });
      }
    }

    const pkgStudentFilter =
      scope.studentIds !== null
        ? scope.studentIds.length > 0
          ? inArray(studentPackages.studentId, scope.studentIds)
          : sql`false`
        : undefined;

    const expiringPkgs = await db
      .select({
        id: studentPackages.id,
        remaining: studentPackages.remainingSessions,
        expiresAt: studentPackages.expiresAt,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      })
      .from(studentPackages)
      .innerJoin(students, eq(studentPackages.studentId, students.id))
      .where(
        and(
          eq(studentPackages.schoolId, schoolId),
          eq(studentPackages.status, 'active'),
          lte(studentPackages.expiresAt, sevenDaysAhead.toISOString().slice(0, 10)),
          gte(studentPackages.expiresAt, startOfDay.toISOString().slice(0, 10)),
          pkgStudentFilter
        )
      )
      .limit(4);

    for (const pk of expiringPkgs) {
      alerts.push({
        id: `pkg-${pk.id}`,
        severity: 'medium',
        category: 'Paquete por vencer',
        title: pk.studentName,
        detail: `${pk.remaining} sesiones restantes · Vence ${pk.expiresAt}`,
        href: '/paquetes',
      });
    }

    const attendanceSummary = await db
      .select({
        status: attendance.status,
        count: sql<number>`count(*)::int`,
      })
      .from(attendance)
      .where(eq(attendance.schoolId, schoolId))
      .groupBy(attendance.status);

    const todayScheduledLessons = todayLessonsRows.filter(
      (l) => l.status === 'scheduled' || l.status === 'in_progress'
    ).length;
    const todayCompletedLessons = todayLessonsRows.filter((l) => l.status === 'completed').length;
    const todayCancelledLessons = todayLessonsRows.filter((l) => l.status === 'cancelled').length;

    res.json({
      kpis: {
        activeStudents: activeStudentsRes?.count ?? 0,
        totalHorses: horsesSummary?.total ?? 0,
        availableHorses: horsesSummary?.available ?? 0,
        restingHorses: horsesSummary?.resting ?? 0,
        medicalLeaveHorses: horsesSummary?.medicalLeave ?? 0,
        todayLessons: todayLessonsRows.length,
        todayScheduledLessons,
        todayCompletedLessons,
        todayCancelledLessons,
        activeInstructors: instructorsSummary?.total ?? 0,
        confirmedBookingsToday: bookingsTodayRes?.count ?? 0,
        pendingPaymentsCount,
        pendingPaymentsTotalCents,
        overduePaymentsCount,
        overduePaymentsTotalCents,
        monthlyRevenueCents,
        alertsCount: alerts.length,
      },
      todaySchedule: todayLessonsRows,
      upcomingLessons: upcomingLessonsRows,
      alerts,
      revenueSeries,
      attendanceSummary,
    });
  } catch (error) {
    console.error('GET /api/dashboard failed:', error);
    res.status(500).json({ error: 'No se pudieron calcular los indicadores del panel.' });
  }
});

router.get('/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ results: [] });
    }
    const auth = req.auth!;
    const schoolId = auth.school.id;
    const scope = await getScopedAccessIds(auth);
    const pattern = `%${q}%`;

    const results: Array<{ type: string; id: number; title: string; subtitle: string; href: string }> = [];

    const studentFilter =
      scope.studentIds !== null
        ? scope.studentIds.length > 0
          ? inArray(students.id, scope.studentIds)
          : sql`false`
        : undefined;

    const matchedStudents = await db
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        level: students.level,
      })
      .from(students)
      .where(
        and(
          eq(students.schoolId, schoolId),
          studentFilter,
          sql`(${students.firstName} || ' ' || ${students.lastName}) ILIKE ${pattern} OR coalesce(${students.email}, '') ILIKE ${pattern}`
        )
      )
      .limit(5);

    for (const s of matchedStudents) {
      results.push({
        type: 'Estudiante',
        id: s.id,
        title: `${s.firstName} ${s.lastName}`,
        subtitle: `Nivel ${s.level}`,
        href: `/estudiantes?id=${s.id}`,
      });
    }

    if (scope.isStaff) {
      const matchedHorses = await db
        .select({ id: horses.id, name: horses.name, breed: horses.breed, code: horses.identificationCode })
        .from(horses)
        .where(
          and(
            eq(horses.schoolId, schoolId),
            sql`${horses.name} ILIKE ${pattern} OR ${horses.breed} ILIKE ${pattern} OR ${horses.identificationCode} ILIKE ${pattern}`
          )
        )
        .limit(5);

      for (const h of matchedHorses) {
        results.push({
          type: 'Caballo',
          id: h.id,
          title: h.name,
          subtitle: `${h.breed} · ${h.code}`,
          href: `/caballos?id=${h.id}`,
        });
      }

      const matchedInstructors = await db
        .select({ id: instructors.id, firstName: instructors.firstName, lastName: instructors.lastName, specialties: instructors.specialties })
        .from(instructors)
        .where(
          and(
            eq(instructors.schoolId, schoolId),
            sql`(${instructors.firstName} || ' ' || ${instructors.lastName}) ILIKE ${pattern}`
          )
        )
        .limit(4);

      for (const i of matchedInstructors) {
        results.push({
          type: 'Instructor',
          id: i.id,
          title: `${i.firstName} ${i.lastName}`,
          subtitle: i.specialties || 'Instructor ecuestre',
          href: `/instructores?id=${i.id}`,
        });
      }
    }

    if (scope.isAdmin) {
      const matchedGuardians = await db
        .select({ id: guardians.id, firstName: guardians.firstName, lastName: guardians.lastName, phone: guardians.phone })
        .from(guardians)
        .where(
          and(
            eq(guardians.schoolId, schoolId),
            sql`(${guardians.firstName} || ' ' || ${guardians.lastName}) ILIKE ${pattern}`
          )
        )
        .limit(4);

      for (const g of matchedGuardians) {
        results.push({
          type: 'Acudiente',
          id: g.id,
          title: `${g.firstName} ${g.lastName}`,
          subtitle: g.phone,
          href: `/acudientes?id=${g.id}`,
        });
      }
    }

    res.json({ results });
  } catch (error) {
    console.error('GET /api/search failed:', error);
    res.status(500).json({ error: 'Error al ejecutar la búsqueda global.' });
  }
});

router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientProfileId, req.auth!.profile.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: items });
  } catch (error) {
    console.error('GET /api/notifications failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las notificaciones.' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.recipientProfileId, req.auth!.profile.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/notifications/:id/read failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la notificación.' });
  }
});

router.patch('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.recipientProfileId, req.auth!.profile.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/notifications/read-all failed:', error);
    res.status(500).json({ error: 'No se pudieron marcar las notificaciones.' });
  }
});

// FIREBASE CLOUD MESSAGING (FCM) PUSH TOKENS & DELIVERY
router.get('/push/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const [tokensRes, [prefsRow]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(pushTokens)
        .where(and(eq(pushTokens.profileId, auth.profile.id), eq(pushTokens.active, true))),
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.profileId, auth.profile.id))
        .limit(1),
    ]);

    const publicVapidKey = (
      process.env.VITE_FIREBASE_VAPID_KEY ||
      process.env.FIREBASE_VAPID_KEY ||
      ''
    ).trim();

    let fcmWebConfig: {
      apiKey: string;
      projectId: string;
      messagingSenderId: string;
      appId: string;
    } | null = null;
    const rawFcmWebConfig = (process.env.VITE_FIREBASE_FCM_CONFIG || '').trim();
    if (rawFcmWebConfig) {
      const jsonCandidates = [
        rawFcmWebConfig,
        !rawFcmWebConfig.startsWith('{') ? `{${rawFcmWebConfig.replace(/,\s*$/, '')}}` : '',
      ].filter(Boolean);

      for (const candidate of jsonCandidates) {
        try {
          const parsed = JSON.parse(candidate.replace(/,\s*\}$/, '}')) as Record<string, unknown>;
          if (
            typeof parsed.apiKey === 'string' &&
            typeof parsed.projectId === 'string' &&
            typeof parsed.messagingSenderId === 'string' &&
            typeof parsed.appId === 'string'
          ) {
            fcmWebConfig = {
              apiKey: parsed.apiKey.trim(),
              projectId: parsed.projectId.trim(),
              messagingSenderId: parsed.messagingSenderId.trim(),
              appId: parsed.appId.trim(),
            };
            break;
          }
        } catch {
          // Try regex fallback below
        }
      }

      if (!fcmWebConfig) {
        const pick = (key: string): string | null => {
          const m = rawFcmWebConfig.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
          return m?.[1]?.trim() || null;
        };
        const apiKey = pick('apiKey');
        const projectId = pick('projectId');
        const messagingSenderId = pick('messagingSenderId');
        const appId = pick('appId');
        if (apiKey && projectId && messagingSenderId && appId) {
          fcmWebConfig = { apiKey, projectId, messagingSenderId, appId };
        }
      }
    }

    res.json({
      vapidConfigured: publicVapidKey.length > 0,
      vapidPublicKey: publicVapidKey || null,
      fcmWebConfig,
      serviceAccountConfigured: hasCustomFcmServiceAccount,
      activeDevicesCount: tokensRes[0]?.count ?? 0,
      pushEnabled: prefsRow ? prefsRow.pushEnabled : true,
    });
  } catch (error) {
    console.error('GET /api/push/status failed:', error);
    res.status(500).json({ error: 'No se pudo consultar el estado de notificaciones push.' });
  }
});

router.post('/push/tokens', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        token: z.string().min(20).max(512),
        platform: z.enum(['web', 'android', 'ios']).default('web'),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Token de mensajería inválido.' });
    }

    const auth = req.auth!;
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 250) || null;

    await db
      .insert(pushTokens)
      .values({
        profileId: auth.profile.id,
        schoolId: auth.school.id,
        token: parsed.data.token.trim(),
        platform: parsed.data.platform,
        userAgent,
        active: true,
        lastUsedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: pushTokens.token,
        set: {
          profileId: auth.profile.id,
          schoolId: auth.school.id,
          platform: parsed.data.platform,
          userAgent,
          active: true,
          lastUsedAt: new Date(),
        },
      });

    await db
      .insert(notificationPreferences)
      .values({
        profileId: auth.profile.id,
        pushEnabled: true,
      })
      .onConflictDoUpdate({
        target: notificationPreferences.profileId,
        set: { pushEnabled: true },
      });

    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('POST /api/push/tokens failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el dispositivo para notificaciones push.' });
  }
});

router.delete('/push/tokens', requireAuth, async (req: AuthRequest, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : null;
    const auth = req.auth!;

    if (token) {
      await db
        .update(pushTokens)
        .set({ active: false })
        .where(and(eq(pushTokens.token, token), eq(pushTokens.profileId, auth.profile.id)));
    } else {
      await db
        .update(pushTokens)
        .set({ active: false })
        .where(eq(pushTokens.profileId, auth.profile.id));
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/push/tokens failed:', error);
    res.status(500).json({ error: 'No se pudo desactivar el dispositivo.' });
  }
});

router.post('/push/test', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const result = await dispatchUserNotifications({
      schoolId: auth.school.id,
      recipientProfileIds: [auth.profile.id],
      title: 'Prueba de notificaciones EQUUS',
      message: 'Las alertas de calendario y evaluaciones están activas en tu cuenta.',
      category: 'general',
      actionUrl: '/agenda',
    });

    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('POST /api/push/test failed:', error);
    res.status(500).json({ error: 'No se pudo enviar la notificación de prueba.' });
  }
});

export default router;
