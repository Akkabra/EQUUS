import { Router } from 'express';
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  arenas,
  attendance,
  bookings,
  horseActivity,
  horseRestrictions,
  horses,
  instructorAvailability,
  instructorCertifications,
  instructors,
  lessonNotes,
  lessons,
  lessonTypes,
  packageTransactions,
  schoolSettings,
  schools,
  studentPackages,
  students,
} from '../../db/schema.ts';
import {
  getScopedAccessIds,
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { optionalSafeImageUrlSchema, parseId } from '../utils/validation.ts';
import {
  dispatchUserNotifications,
  formatEsDateTime,
  getInstructorProfileId,
  getStudentAndGuardianProfileIds,
} from '../services/pushNotifications.ts';

const router = Router();

const instructorSchema = z.object({
  firstName: z.string().min(2).max(80),
  lastName: z.string().min(2).max(80),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  phone: z.string().max(40).optional().nullable(),
  photoUrl: optionalSafeImageUrlSchema,
  bio: z.string().max(1000).optional().nullable(),
  yearsExperience: z.coerce.number().int().min(0).max(60).default(2),
  specialties: z.string().max(200).optional().nullable(),
  status: z.enum(['active', 'inactive']).default('active'),
});

// INSTRUCTORS
router.get('/instructors', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const rows = await db
      .select()
      .from(instructors)
      .where(eq(instructors.schoolId, auth.school.id))
      .orderBy(instructors.firstName);

    const instructorIds = rows.map((r) => r.id);
    const certs =
      instructorIds.length > 0
        ? await db
            .select()
            .from(instructorCertifications)
            .where(inArray(instructorCertifications.instructorId, instructorIds))
        : [];
    const avail =
      instructorIds.length > 0
        ? await db
            .select()
            .from(instructorAvailability)
            .where(inArray(instructorAvailability.instructorId, instructorIds))
        : [];

    const enriched = rows.map((inst) => ({
      ...inst,
      certifications: certs.filter((c) => c.instructorId === inst.id),
      availability: avail.filter((a) => a.instructorId === inst.id),
    }));

    res.json({ instructors: enriched });
  } catch (error) {
    console.error('GET /api/instructors failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los instructores.' });
  }
});

router.post('/instructors', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = instructorSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de instructor inválidos.' });
    }

    const [created] = await db
      .insert(instructors)
      .values({
        schoolId: req.auth!.school.id,
        ...parsed.data,
        email: parsed.data.email || null,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_INSTRUCTOR', 'instructors', created.id, {
      name: `${created.firstName} ${created.lastName}`,
    });
    res.status(201).json({ instructor: created });
  } catch (error) {
    console.error('POST /api/instructors failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el instructor.' });
  }
});

router.patch('/instructors/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de instructor inválido.' });
    }
    const parsed = instructorSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos.' });
    }
    const d = parsed.data;
    const updateValues: Record<string, unknown> = { ...d };
    if (d.email !== undefined) updateValues.email = d.email || null;
    if (d.phone !== undefined) updateValues.phone = d.phone || null;
    if (d.photoUrl !== undefined) updateValues.photoUrl = d.photoUrl || null;
    if (d.bio !== undefined) updateValues.bio = d.bio || null;
    if (d.specialties !== undefined) updateValues.specialties = d.specialties || null;

    const [updated] = await db
      .update(instructors)
      .set(updateValues)
      .where(and(eq(instructors.id, id), eq(instructors.schoolId, req.auth!.school.id)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Instructor no encontrado.' });
    }

    await recordAuditLog(req, 'UPDATE_INSTRUCTOR', 'instructors', id, parsed.data);
    res.json({ instructor: updated });
  } catch (error) {
    console.error('PATCH /api/instructors/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el instructor.' });
  }
});

router.post('/instructors/:id/certifications', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const instructorId = parseId(req.params.id);
    if (!instructorId) {
      return res.status(400).json({ error: 'Identificador de instructor inválido.' });
    }
    const parsed = z
      .object({
        title: z.string().min(2).max(120),
        issuer: z.string().min(2).max(120),
        issuedDate: z.string().optional().nullable(),
        expiresDate: z.string().optional().nullable(),
        credentialCode: z.string().max(80).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Certificación inválida.' });
    }

    const [inst] = await db
      .select({ id: instructors.id })
      .from(instructors)
      .where(and(eq(instructors.id, instructorId), eq(instructors.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!inst) {
      return res.status(404).json({ error: 'Instructor no encontrado.' });
    }

    const [created] = await db
      .insert(instructorCertifications)
      .values({
        instructorId,
        title: parsed.data.title,
        issuer: parsed.data.issuer,
        issuedDate: parsed.data.issuedDate || null,
        expiresDate: parsed.data.expiresDate || null,
        credentialCode: parsed.data.credentialCode || null,
      })
      .returning();

    res.status(201).json({ certification: created });
  } catch (error) {
    console.error('POST certification failed:', error);
    res.status(500).json({ error: 'No se pudo guardar la certificación.' });
  }
});

router.put('/instructors/:id/availability', requireAuth, requireRoles(['owner', 'admin', 'instructor']), async (req: AuthRequest, res) => {
  try {
    const instructorId = parseId(req.params.id);
    if (!instructorId) {
      return res.status(400).json({ error: 'Identificador de instructor inválido.' });
    }
    const parsed = z
      .object({
        slots: z.array(
          z.object({
            dayOfWeek: z.number().int().min(0).max(6),
            startTime: z.string(),
            endTime: z.string(),
            isAvailable: z.boolean(),
          })
        ),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Disponibilidad inválida.' });
    }

    const auth = req.auth!;
    const [inst] = await db
      .select({ id: instructors.id, profileId: instructors.profileId })
      .from(instructors)
      .where(and(eq(instructors.id, instructorId), eq(instructors.schoolId, auth.school.id)))
      .limit(1);

    if (!inst) {
      return res.status(404).json({ error: 'Instructor no encontrado.' });
    }
    if (auth.membership.role === 'instructor' && inst.profileId !== auth.profile.id) {
      return res.status(403).json({ error: 'Solo puedes modificar tu propia disponibilidad.' });
    }

    await db.transaction(async (tx) => {
      await tx.delete(instructorAvailability).where(eq(instructorAvailability.instructorId, instructorId));
      if (parsed.data.slots.length > 0) {
        await tx.insert(instructorAvailability).values(
          parsed.data.slots.map((s) => ({
            instructorId,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            isAvailable: s.isAvailable,
          }))
        );
      }
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('PUT availability failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la disponibilidad.' });
  }
});

// ARENAS & LESSON TYPES
router.get('/arenas', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(arenas)
      .where(eq(arenas.schoolId, req.auth!.school.id))
      .orderBy(arenas.name);
    res.json({ arenas: rows });
  } catch (error) {
    console.error('GET /api/arenas failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las pistas.' });
  }
});

router.post('/arenas', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().min(2).max(100),
        surfaceType: z.string().min(2).max(80),
        dimensions: z.string().max(60).optional().nullable(),
        isCovered: z.boolean().default(false),
        capacityHorses: z.coerce.number().int().min(1).max(30).default(6),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de pista inválidos.' });
    }

    const [created] = await db
      .insert(arenas)
      .values({
        schoolId: req.auth!.school.id,
        ...parsed.data,
      })
      .returning();

    res.status(201).json({ arena: created });
  } catch (error) {
    console.error('POST /api/arenas failed:', error);
    res.status(500).json({ error: 'No se pudo crear la pista.' });
  }
});

router.get('/lesson-types', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(lessonTypes)
      .where(eq(lessonTypes.schoolId, req.auth!.school.id))
      .orderBy(lessonTypes.name);
    res.json({ lessonTypes: rows });
  } catch (error) {
    console.error('GET /api/lesson-types failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los tipos de clase.' });
  }
});

router.post('/lesson-types', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().min(2).max(80),
        modality: z.enum(['individual', 'group']),
        defaultDurationMin: z.coerce.number().int().min(15).max(180).default(60),
        defaultCapacity: z.coerce.number().int().min(1).max(20).default(1),
        colorHex: z.string().default('#173C32'),
        description: z.string().max(300).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Tipo de clase inválido.' });
    }

    const [created] = await db
      .insert(lessonTypes)
      .values({
        schoolId: req.auth!.school.id,
        ...parsed.data,
      })
      .returning();

    res.status(201).json({ lessonType: created });
  } catch (error) {
    console.error('POST /api/lesson-types failed:', error);
    res.status(500).json({ error: 'No se pudo crear el tipo de clase.' });
  }
});

// LESSONS & BOOKINGS WITH CONFLICT PREVENTION
router.get('/lessons', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);
    const fromParam = req.query.from ? new Date(String(req.query.from)) : null;
    const toParam = req.query.to ? new Date(String(req.query.to)) : null;

    const lessonRows = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        lessonTypeId: lessons.lessonTypeId,
        lessonTypeName: lessonTypes.name,
        modality: lessonTypes.modality,
        colorHex: lessonTypes.colorHex,
        instructorId: lessons.instructorId,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
        arenaId: lessons.arenaId,
        arenaName: arenas.name,
        startAt: lessons.startAt,
        endAt: lessons.endAt,
        durationMin: lessons.durationMin,
        capacity: lessons.capacity,
        requiredLevel: lessons.requiredLevel,
        status: lessons.status,
        notes: lessons.notes,
      })
      .from(lessons)
      .innerJoin(lessonTypes, eq(lessons.lessonTypeId, lessonTypes.id))
      .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
      .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
      .where(
        and(
          eq(lessons.schoolId, auth.school.id),
          auth.membership.role === 'instructor'
            ? scope.instructorId !== null
              ? eq(lessons.instructorId, scope.instructorId)
              : sql`false`
            : undefined,
          fromParam && !isNaN(fromParam.getTime()) ? gt(lessons.endAt, fromParam) : undefined,
          toParam && !isNaN(toParam.getTime()) ? lt(lessons.startAt, toParam) : undefined
        )
      )
      .orderBy(asc(lessons.startAt));

    const lessonIds = lessonRows.map((l) => l.id);
    let bookingRows: Array<{
      id: number;
      lessonId: number;
      studentId: number;
      studentName: string;
      horseId: number | null;
      horseName: string | null;
      studentPackageId: number | null;
      status: string;
      attendanceStatus: string | null;
      attendanceObservations: string | null;
    }> = [];

    if (lessonIds.length > 0) {
      bookingRows = await db
        .select({
          id: bookings.id,
          lessonId: bookings.lessonId,
          studentId: bookings.studentId,
          studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
          horseId: bookings.horseId,
          horseName: horses.name,
          studentPackageId: bookings.studentPackageId,
          status: bookings.status,
          attendanceStatus: attendance.status,
          attendanceObservations: attendance.observations,
        })
        .from(bookings)
        .innerJoin(students, eq(bookings.studentId, students.id))
        .leftJoin(horses, eq(bookings.horseId, horses.id))
        .leftJoin(attendance, eq(attendance.bookingId, bookings.id))
        .where(
          and(
            inArray(bookings.lessonId, lessonIds),
            scope.studentIds !== null
              ? scope.studentIds.length > 0
                ? inArray(bookings.studentId, scope.studentIds)
                : sql`false`
              : undefined
          )
        )
        .orderBy(asc(bookings.createdAt));
    }

    const noteRows =
      lessonIds.length > 0
        ? await db.select().from(lessonNotes).where(inArray(lessonNotes.lessonId, lessonIds))
        : [];

    const enriched = lessonRows.map((l) => {
      const lBookings = bookingRows.filter((b) => b.lessonId === l.id);
      const confirmedCount = lBookings.filter((b) => b.status === 'confirmed').length;
      const waitlistCount = lBookings.filter((b) => b.status === 'waitlist').length;
      return {
        ...l,
        bookings: lBookings,
        confirmedCount,
        waitlistCount,
        lessonNotes: noteRows.filter((n) => n.lessonId === l.id),
      };
    });

    res.json({ lessons: enriched });
  } catch (error) {
    console.error('GET /api/lessons failed:', error);
    res.status(500).json({ error: 'No se pudo cargar la agenda de clases.' });
  }
});

router.post('/lessons', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        title: z.string().max(120).optional().nullable(),
        lessonTypeId: z.coerce.number().int().positive(),
        instructorId: z.coerce.number().int().positive(),
        arenaId: z.coerce.number().int().positive().optional().nullable(),
        startAt: z.string().min(10),
        durationMin: z.coerce.number().int().min(15).max(240),
        capacity: z.coerce.number().int().min(1).max(20),
        requiredLevel: z.string().min(2).max(40).default('Todos'),
        notes: z.string().max(1000).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de clase inválidos.' });
    }

    const auth = req.auth!;
    const startAt = new Date(parsed.data.startAt);
    if (isNaN(startAt.getTime())) {
      return res.status(400).json({ error: 'Fecha y hora inválidas.' });
    }
    const endAt = new Date(startAt.getTime() + parsed.data.durationMin * 60_000);

    const [[lessonType], [inst], explicitArena] = await Promise.all([
      db
        .select({ id: lessonTypes.id, name: lessonTypes.name })
        .from(lessonTypes)
        .where(and(eq(lessonTypes.id, parsed.data.lessonTypeId), eq(lessonTypes.schoolId, auth.school.id)))
        .limit(1),
      db
        .select({ id: instructors.id })
        .from(instructors)
        .where(and(eq(instructors.id, parsed.data.instructorId), eq(instructors.schoolId, auth.school.id)))
        .limit(1),
      parsed.data.arenaId
        ? db
            .select({ id: arenas.id })
            .from(arenas)
            .where(and(eq(arenas.id, parsed.data.arenaId), eq(arenas.schoolId, auth.school.id)))
            .limit(1)
            .then((rows) => rows[0] ?? null)
        : Promise.resolve(null),
    ]);

    if (!lessonType || !inst || (parsed.data.arenaId && !explicitArena)) {
      return res.status(400).json({ error: 'Tipo de clase o instructor no pertenecen a esta escuela.' });
    }

    let resolvedArenaId = explicitArena?.id ?? null;
    if (!resolvedArenaId) {
      const [defaultArena] = await db
        .select({ id: arenas.id })
        .from(arenas)
        .where(eq(arenas.schoolId, auth.school.id))
        .orderBy(asc(arenas.id))
        .limit(1);

      if (defaultArena) {
        resolvedArenaId = defaultArena.id;
      } else {
        const [createdArena] = await db
          .insert(arenas)
          .values({
            schoolId: auth.school.id,
            name: 'Área Principal',
            surfaceType: 'Estándar',
            isCovered: false,
            capacityHorses: 10,
          })
          .returning({ id: arenas.id });
        resolvedArenaId = createdArena.id;
      }
    }

    const resolvedTitle = parsed.data.title?.trim() || lessonType.name;

    // Conflict Check 1: Instructor overlap
    const instructorConflict = await db
      .select({ id: lessons.id, title: lessons.title })
      .from(lessons)
      .where(
        and(
          eq(lessons.schoolId, auth.school.id),
          eq(lessons.instructorId, parsed.data.instructorId),
          ne(lessons.status, 'cancelled'),
          lt(lessons.startAt, endAt),
          gt(lessons.endAt, startAt)
        )
      )
      .limit(1);

    if (instructorConflict.length > 0) {
      return res.status(409).json({
        error: `Conflicto de horario: el instructor ya tiene asignada la clase "${instructorConflict[0].title}" en ese rango.`,
      });
    }

    // Conflict Check 2: Arena overlap only when arenaId was explicitly selected
    if (parsed.data.arenaId) {
      const arenaConflict = await db
        .select({ id: lessons.id, title: lessons.title })
        .from(lessons)
        .where(
          and(
            eq(lessons.schoolId, auth.school.id),
            eq(lessons.arenaId, resolvedArenaId),
            ne(lessons.status, 'cancelled'),
            lt(lessons.startAt, endAt),
            gt(lessons.endAt, startAt)
          )
        )
        .limit(1);

      if (arenaConflict.length > 0) {
        return res.status(409).json({
          error: `Conflicto de horario: el espacio ya está reservado para "${arenaConflict[0].title}" en ese horario.`,
        });
      }
    }

    const [created] = await db
      .insert(lessons)
      .values({
        schoolId: auth.school.id,
        title: resolvedTitle,
        lessonTypeId: parsed.data.lessonTypeId,
        instructorId: parsed.data.instructorId,
        arenaId: resolvedArenaId,
        startAt,
        endAt,
        durationMin: parsed.data.durationMin,
        capacity: parsed.data.capacity,
        requiredLevel: parsed.data.requiredLevel,
        notes: parsed.data.notes || null,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_LESSON', 'lessons', created.id, {
      title: created.title,
      startAt: startAt.toISOString(),
    });

    const instructorProfileId = await getInstructorProfileId(parsed.data.instructorId);
    if (instructorProfileId) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: [instructorProfileId],
        title: 'Nueva clase asignada',
        message: `${lessonType.name} el ${formatEsDateTime(startAt)} · Nivel ${parsed.data.requiredLevel}.`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }

    res.status(201).json({ lesson: created });
  } catch (error) {
    console.error('POST /api/lessons failed:', error);
    res.status(500).json({ error: 'No se pudo programar la clase.' });
  }
});

router.patch('/lessons/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de clase inválido.' });
    }
    const parsed = z
      .object({
        title: z.string().max(120).optional().nullable(),
        lessonTypeId: z.coerce.number().int().positive().optional(),
        instructorId: z.coerce.number().int().positive().optional(),
        arenaId: z.coerce.number().int().positive().optional().nullable(),
        startAt: z.string().min(10).optional(),
        durationMin: z.coerce.number().int().min(15).max(240).optional(),
        capacity: z.coerce.number().int().min(1).max(20).optional(),
        requiredLevel: z.string().min(2).max(40).optional(),
        notes: z.string().max(1000).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de edición de clase inválidos.' });
    }

    const auth = req.auth!;
    const [existing] = await db
      .select()
      .from(lessons)
      .where(and(eq(lessons.id, id), eq(lessons.schoolId, auth.school.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Clase no encontrada.' });
    }

    const nextLessonTypeId = parsed.data.lessonTypeId ?? existing.lessonTypeId;
    const nextInstructorId = parsed.data.instructorId ?? existing.instructorId;
    const nextArenaId = parsed.data.arenaId ?? existing.arenaId;
    const nextDuration = parsed.data.durationMin ?? existing.durationMin;
    const nextStartAt = parsed.data.startAt ? new Date(parsed.data.startAt) : existing.startAt;
    if (isNaN(nextStartAt.getTime())) {
      return res.status(400).json({ error: 'Fecha y hora inválidas.' });
    }
    const nextEndAt = new Date(nextStartAt.getTime() + nextDuration * 60_000);

    const [[lessonType], [inst], [arena]] = await Promise.all([
      db
        .select({ id: lessonTypes.id, name: lessonTypes.name })
        .from(lessonTypes)
        .where(and(eq(lessonTypes.id, nextLessonTypeId), eq(lessonTypes.schoolId, auth.school.id)))
        .limit(1),
      db
        .select({ id: instructors.id })
        .from(instructors)
        .where(and(eq(instructors.id, nextInstructorId), eq(instructors.schoolId, auth.school.id)))
        .limit(1),
      db
        .select({ id: arenas.id })
        .from(arenas)
        .where(and(eq(arenas.id, nextArenaId), eq(arenas.schoolId, auth.school.id)))
        .limit(1),
    ]);
    if (!lessonType || !inst || !arena) {
      return res.status(400).json({ error: 'Tipo de clase o instructor no pertenecen a esta escuela.' });
    }

    const [instructorConflict] = await db
      .select({ id: lessons.id, title: lessons.title })
      .from(lessons)
      .where(
        and(
          eq(lessons.schoolId, auth.school.id),
          eq(lessons.instructorId, nextInstructorId),
          ne(lessons.id, id),
          ne(lessons.status, 'cancelled'),
          lt(lessons.startAt, nextEndAt),
          gt(lessons.endAt, nextStartAt)
        )
      )
      .limit(1);
    if (instructorConflict) {
      return res.status(409).json({
        error: `Conflicto de horario: el instructor ya tiene asignada la clase "${instructorConflict.title}" en ese rango.`,
      });
    }

    if (parsed.data.arenaId) {
      const [arenaConflict] = await db
        .select({ id: lessons.id, title: lessons.title })
        .from(lessons)
        .where(
          and(
            eq(lessons.schoolId, auth.school.id),
            eq(lessons.arenaId, nextArenaId),
            ne(lessons.id, id),
            ne(lessons.status, 'cancelled'),
            lt(lessons.startAt, nextEndAt),
            gt(lessons.endAt, nextStartAt)
          )
        )
        .limit(1);
      if (arenaConflict) {
        return res.status(409).json({
          error: `Conflicto de horario: el espacio ya está reservado para "${arenaConflict.title}" en ese horario.`,
        });
      }
    }

    const nextTitle =
      parsed.data.title?.trim() ||
      (parsed.data.lessonTypeId ? lessonType.name : existing.title);

    const [updated] = await db
      .update(lessons)
      .set({
        title: nextTitle,
        lessonTypeId: nextLessonTypeId,
        instructorId: nextInstructorId,
        arenaId: nextArenaId,
        startAt: nextStartAt,
        endAt: nextEndAt,
        durationMin: nextDuration,
        capacity: parsed.data.capacity ?? existing.capacity,
        requiredLevel: parsed.data.requiredLevel ?? existing.requiredLevel,
        notes: parsed.data.notes !== undefined ? parsed.data.notes || null : existing.notes,
      })
      .where(eq(lessons.id, id))
      .returning();

    await recordAuditLog(req, 'UPDATE_LESSON', 'lessons', id, {
      title: updated.title,
      startAt: nextStartAt.toISOString(),
    });

    const [bookedStudents, newInstProfileId, prevInstProfileId] = await Promise.all([
      db
        .select({ studentId: bookings.studentId })
        .from(bookings)
        .where(and(eq(bookings.lessonId, id), ne(bookings.status, 'cancelled'))),
      getInstructorProfileId(nextInstructorId),
      nextInstructorId !== existing.instructorId
        ? getInstructorProfileId(existing.instructorId)
        : Promise.resolve(null),
    ]);

    const studentProfileIds = await getStudentAndGuardianProfileIds(
      bookedStudents.map((b) => b.studentId)
    );
    const scheduleChangeRecipients = [
      ...studentProfileIds,
      ...(newInstProfileId ? [newInstProfileId] : []),
    ];

    if (scheduleChangeRecipients.length > 0) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: scheduleChangeRecipients,
        title: 'Cambio en tu calendario de clase',
        message: `${updated.title} quedó programada para el ${formatEsDateTime(nextStartAt)} (${nextDuration} min).`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }
    if (prevInstProfileId && prevInstProfileId !== newInstProfileId) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: [prevInstProfileId],
        title: 'Clase reasignada',
        message: `La sesión de ${updated.title} (${formatEsDateTime(existing.startAt)}) fue reasignada a otro instructor.`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }

    res.json({ lesson: updated });
  } catch (error) {
    console.error('PATCH /api/lessons/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la clase.' });
  }
});

router.patch('/lessons/:id/cancel', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de clase inválido.' });
    }
    const [updated] = await db
      .update(lessons)
      .set({ status: 'cancelled' })
      .where(and(eq(lessons.id, id), eq(lessons.schoolId, req.auth!.school.id)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Clase no encontrada.' });
    }

    await recordAuditLog(req, 'CANCEL_LESSON', 'lessons', id);

    const [bookedStudents, instProfileId] = await Promise.all([
      db
        .select({ studentId: bookings.studentId })
        .from(bookings)
        .where(and(eq(bookings.lessonId, id), ne(bookings.status, 'cancelled'))),
      getInstructorProfileId(updated.instructorId),
    ]);
    const studentProfileIds = await getStudentAndGuardianProfileIds(
      bookedStudents.map((b) => b.studentId)
    );
    const recipients = [
      ...studentProfileIds,
      ...(instProfileId ? [instProfileId] : []),
    ];
    if (recipients.length > 0) {
      await dispatchUserNotifications({
        schoolId: req.auth!.school.id,
        recipientProfileIds: recipients,
        title: 'Clase cancelada',
        message: `Se canceló la sesión de ${updated.title} programada para el ${formatEsDateTime(updated.startAt)}.`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }

    res.json({ lesson: updated });
  } catch (error) {
    console.error('PATCH /api/lessons/:id/cancel failed:', error);
    res.status(500).json({ error: 'No se pudo cancelar la clase.' });
  }
});

router.post('/lessons/:id/notes', requireAuth, requireRoles(['owner', 'admin', 'instructor']), async (req: AuthRequest, res) => {
  try {
    const lessonId = parseId(req.params.id);
    if (!lessonId) {
      return res.status(400).json({ error: 'Identificador de clase inválido.' });
    }
    const parsed = z
      .object({
        summary: z.string().min(2).max(1500),
        horseNotes: z.string().max(1000).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Notas de clase inválidas.' });
    }

    const auth = req.auth!;
    const [lesson] = await db
      .select({ id: lessons.id, instructorId: lessons.instructorId })
      .from(lessons)
      .where(and(eq(lessons.id, lessonId), eq(lessons.schoolId, auth.school.id)))
      .limit(1);

    if (!lesson) {
      return res.status(404).json({ error: 'Clase no encontrada.' });
    }

    if (auth.membership.role === 'instructor') {
      const scope = await getScopedAccessIds(auth);
      if (scope.instructorId !== lesson.instructorId) {
        return res.status(403).json({ error: 'Solo puedes registrar notas en tus clases asignadas.' });
      }
    }

    const [created] = await db
      .insert(lessonNotes)
      .values({
        lessonId,
        authorProfileId: req.auth!.profile.id,
        summary: parsed.data.summary,
        horseNotes: parsed.data.horseNotes || null,
      })
      .returning();

    res.status(201).json({ note: created });
  } catch (error) {
    console.error('POST lesson note failed:', error);
    res.status(500).json({ error: 'No se pudieron guardar las notas de la clase.' });
  }
});

// BOOKINGS (Conflict-free + Atomic Package Consumption + Waitlist + Idempotency)
router.post('/bookings', requireAuth, requireRoles(['owner', 'admin', 'student', 'guardian']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        lessonId: z.coerce.number().int().positive(),
        studentId: z.coerce.number().int().positive(),
        horseId: z.coerce.number().int().positive().optional().nullable(),
        studentPackageId: z.coerce.number().int().positive().optional().nullable(),
        idempotencyKey: z.string().min(8).max(120).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de reserva inválidos.' });
    }

    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);
    const { lessonId, studentId, horseId, studentPackageId, idempotencyKey } = parsed.data;

    // Authorization check for students & guardians
    if (scope.studentIds !== null && !scope.studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'No puedes crear reservas para este estudiante.' });
    }

    // Idempotency check
    if (idempotencyKey) {
      const [existingIdem] = await db
        .select()
        .from(bookings)
        .where(eq(bookings.idempotencyKey, idempotencyKey))
        .limit(1);
      if (existingIdem) {
        return res.status(200).json({ booking: existingIdem, deduplicated: true });
      }
    }

    const result = await db.transaction(async (tx) => {
      const [lesson] = await tx
        .select()
        .from(lessons)
        .where(and(eq(lessons.id, lessonId), eq(lessons.schoolId, auth.school.id)))
        .limit(1);

      if (!lesson) {
        throw Object.assign(new Error('Clase no encontrada.'), { statusCode: 404 });
      }
      if (lesson.status === 'cancelled') {
        throw Object.assign(new Error('No es posible reservar en una clase cancelada.'), { statusCode: 409 });
      }

      // Check student overlap across lessons
      const studentOverlap = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
        .where(
          and(
            eq(bookings.studentId, studentId),
            ne(bookings.status, 'cancelled'),
            lt(lessons.startAt, lesson.endAt),
            gt(lessons.endAt, lesson.startAt)
          )
        )
        .limit(1);

      if (studentOverlap.length > 0) {
        throw Object.assign(
          new Error('El estudiante ya tiene una reserva activa en ese horario.'),
          { statusCode: 409 }
        );
      }

      // Check horse availability & conflicts if horseId is assigned
      if (horseId) {
        const [horse] = await tx
          .select()
          .from(horses)
          .where(and(eq(horses.id, horseId), eq(horses.schoolId, auth.school.id)))
          .limit(1);

        if (!horse) {
          throw Object.assign(new Error('Caballo no encontrado.'), { statusCode: 404 });
        }
        if (horse.status !== 'available') {
          throw Object.assign(
            new Error(`El caballo ${horse.name} no está disponible (estado actual: ${horse.status}).`),
            { statusCode: 409 }
          );
        }

        const horseOverlap = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
          .where(
            and(
              eq(bookings.horseId, horseId),
              eq(bookings.status, 'confirmed'),
              lt(lessons.startAt, lesson.endAt),
              gt(lessons.endAt, lesson.startAt)
            )
          )
          .limit(1);

        if (horseOverlap.length > 0) {
          throw Object.assign(
            new Error(`El caballo ${horse.name} ya está asignado a otra clase en ese horario.`),
            { statusCode: 409 }
          );
        }

        // Daily load check
        const dayStart = new Date(lesson.startAt);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(lesson.startAt);
        dayEnd.setHours(23, 59, 59, 999);

        const [dailyMinutesRow] = await tx
          .select({
            totalMinutes: sql<number>`coalesce(sum(${lessons.durationMin}), 0)::int`,
          })
          .from(bookings)
          .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
          .where(
            and(
              eq(bookings.horseId, horseId),
              eq(bookings.status, 'confirmed'),
              gt(lessons.startAt, dayStart),
              lt(lessons.startAt, dayEnd)
            )
          );

        const projectedHours = ((dailyMinutesRow?.totalMinutes ?? 0) + lesson.durationMin) / 60;
        if (projectedHours > Number(horse.maxDailyHours)) {
          throw Object.assign(
            new Error(
              `${horse.name} excedería su límite diario de ${horse.maxDailyHours}h de actividad.`
            ),
            { statusCode: 409 }
          );
        }
      }

      // Capacity vs Waitlist
      const [confirmedRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(bookings)
        .where(and(eq(bookings.lessonId, lessonId), eq(bookings.status, 'confirmed')));

      const [settingsRow] = await tx
        .select()
        .from(schoolSettings)
        .where(eq(schoolSettings.schoolId, auth.school.id))
        .limit(1);

      let bookingStatus: 'confirmed' | 'waitlist' = 'confirmed';
      if ((confirmedRow?.count ?? 0) >= lesson.capacity) {
        if (settingsRow?.allowWaitlist) {
          bookingStatus = 'waitlist';
        } else {
          throw Object.assign(new Error('La clase alcanzó su capacidad máxima.'), { statusCode: 409 });
        }
      }

      // Package consumption only if confirmed and studentPackageId provided
      let verifiedPackageId: number | null = null;
      if (bookingStatus === 'confirmed' && studentPackageId) {
        const [pkg] = await tx
          .select()
          .from(studentPackages)
          .where(
            and(
              eq(studentPackages.id, studentPackageId),
              eq(studentPackages.studentId, studentId),
              eq(studentPackages.schoolId, auth.school.id)
            )
          )
          .limit(1);

        if (!pkg) {
          throw Object.assign(new Error('Paquete no encontrado para el estudiante.'), { statusCode: 404 });
        }
        if (pkg.status !== 'active' || pkg.remainingSessions <= 0) {
          throw Object.assign(new Error('El paquete seleccionado no tiene sesiones disponibles.'), { statusCode: 409 });
        }
        const todayStr = new Date().toISOString().slice(0, 10);
        if (pkg.expiresAt < todayStr) {
          throw Object.assign(new Error('El paquete seleccionado se encuentra vencido.'), { statusCode: 409 });
        }

        verifiedPackageId = pkg.id;
      }

      const [createdBooking] = await tx
        .insert(bookings)
        .values({
          schoolId: auth.school.id,
          lessonId,
          studentId,
          horseId: horseId || null,
          studentPackageId: verifiedPackageId,
          status: bookingStatus,
          bookedByProfileId: auth.profile.id,
          idempotencyKey: idempotencyKey || null,
        })
        .returning();

      if (verifiedPackageId && bookingStatus === 'confirmed') {
        const [pkg] = await tx
          .select()
          .from(studentPackages)
          .where(eq(studentPackages.id, verifiedPackageId))
          .limit(1);

        const nextRemaining = pkg.remainingSessions - 1;
        const nextUsed = pkg.usedSessions + 1;
        await tx
          .update(studentPackages)
          .set({
            usedSessions: nextUsed,
            remainingSessions: nextRemaining,
            status: nextRemaining === 0 ? 'exhausted' : 'active',
          })
          .where(eq(studentPackages.id, verifiedPackageId));

        await tx.insert(packageTransactions).values({
          schoolId: auth.school.id,
          studentPackageId: verifiedPackageId,
          bookingId: createdBooking.id,
          transactionType: 'consumption',
          sessionsDelta: -1,
          balanceAfter: nextRemaining,
          reason: `Reserva en clase: ${lesson.title}`,
          createdByProfileId: auth.profile.id,
          idempotencyKey: idempotencyKey ? `pkg-${idempotencyKey}` : `booking-${createdBooking.id}`,
        });
      }

      return { booking: createdBooking, lesson };
    });

    await recordAuditLog(req, 'CREATE_BOOKING', 'bookings', result.booking.id, {
      lessonId,
      studentId,
      status: result.booking.status,
    });

    const [studentProfileIds, instProfileId, [studentRow]] = await Promise.all([
      getStudentAndGuardianProfileIds([studentId]),
      getInstructorProfileId(result.lesson.instructorId),
      db
        .select({ name: sql<string>`${students.firstName} || ' ' || ${students.lastName}` })
        .from(students)
        .where(eq(students.id, studentId))
        .limit(1),
    ]);

    const whenText = formatEsDateTime(result.lesson.startAt);
    if (studentProfileIds.length > 0) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: studentProfileIds,
        title:
          result.booking.status === 'waitlist'
            ? 'Reserva en lista de espera'
            : 'Reserva de clase confirmada',
        message: `${result.lesson.title} el ${whenText}.`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }
    if (instProfileId) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: [instProfileId],
        title: 'Nuevo alumno en tu clase',
        message: `${studentRow?.name || 'Estudiante'} quedó ${
          result.booking.status === 'waitlist' ? 'en lista de espera' : 'confirmado'
        } para ${result.lesson.title} (${whenText}).`,
        category: 'schedule',
        actionUrl: '/agenda',
      });
    }

    res.status(201).json({ booking: result.booking });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/bookings failed:', error);
    res.status(500).json({ error: 'No se pudo procesar la reserva.' });
  }
});

router.post('/bookings/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = parseId(req.params.id);
    if (!bookingId) {
      return res.status(400).json({ error: 'Identificador de reserva inválido.' });
    }
    const reason = String(req.body.reason || 'Cancelación solicitada').slice(0, 300);
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    const outcome = await db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.schoolId, auth.school.id)))
        .limit(1);

      if (!booking) {
        throw Object.assign(new Error('Reserva no encontrada.'), { statusCode: 404 });
      }
      if (booking.status === 'cancelled') {
        return { booking, refunded: false };
      }
      if (scope.studentIds !== null && !scope.studentIds.includes(booking.studentId)) {
        throw Object.assign(new Error('No autorizado para cancelar esta reserva.'), { statusCode: 403 });
      }

      const [lesson] = await tx
        .select()
        .from(lessons)
        .where(eq(lessons.id, booking.lessonId))
        .limit(1);

      const [settingsRow] = await tx
        .select()
        .from(schoolSettings)
        .where(eq(schoolSettings.schoolId, auth.school.id))
        .limit(1);

      const noticeHours = settingsRow?.cancellationHoursNotice ?? 12;
      const hoursUntilLesson = (lesson.startAt.getTime() - Date.now()) / 3_600_000;
      const withinPolicy = hoursUntilLesson >= noticeHours || scope.isAdmin;

      if (!withinPolicy && !scope.isAdmin && !req.body.acknowledgePenalty) {
        throw Object.assign(
          new Error(
            `Faltan menos de ${noticeHours}h para la clase. La cancelación tardía no reembolsa la sesión.`
          ),
          { statusCode: 409 }
        );
      }

      const wasConfirmed = booking.status === 'confirmed';

      const [updated] = await tx
        .update(bookings)
        .set({
          status: 'cancelled',
          cancelledAt: new Date(),
          cancellationReason: reason,
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      let refunded = false;
      if (wasConfirmed && booking.studentPackageId && withinPolicy) {
        const [pkg] = await tx
          .select()
          .from(studentPackages)
          .where(eq(studentPackages.id, booking.studentPackageId))
          .limit(1);

        if (pkg) {
          const nextRemaining = pkg.remainingSessions + 1;
          const nextUsed = Math.max(0, pkg.usedSessions - 1);
          await tx
            .update(studentPackages)
            .set({
              usedSessions: nextUsed,
              remainingSessions: nextRemaining,
              status: 'active',
            })
            .where(eq(studentPackages.id, pkg.id));

          await tx.insert(packageTransactions).values({
            schoolId: auth.school.id,
            studentPackageId: pkg.id,
            bookingId: booking.id,
            transactionType: 'refund',
            sessionsDelta: 1,
            balanceAfter: nextRemaining,
            reason: `Devolución por cancelación oportuna (${lesson.title})`,
            createdByProfileId: auth.profile.id,
            idempotencyKey: `refund-booking-${booking.id}`,
          });
          refunded = true;
        }
      }

      // Promote first waitlist booking if a confirmed slot opened
      let promotedStudentId: number | null = null;
      if (wasConfirmed) {
        const [waitlisted] = await tx
          .select()
          .from(bookings)
          .where(and(eq(bookings.lessonId, booking.lessonId), eq(bookings.status, 'waitlist')))
          .orderBy(asc(bookings.createdAt))
          .limit(1);

        if (waitlisted) {
          await tx
            .update(bookings)
            .set({ status: 'confirmed' })
            .where(eq(bookings.id, waitlisted.id));
          promotedStudentId = waitlisted.studentId;
        }
      }

      return { booking: updated, refunded, lesson, promotedStudentId };
    });

    await recordAuditLog(req, 'CANCEL_BOOKING', 'bookings', bookingId, {
      refunded: outcome.refunded,
      reason,
    });

    if (outcome.lesson) {
      const whenText = formatEsDateTime(outcome.lesson.startAt);
      const [instProfileId, cancelledStudentProfiles, [cancelledStudent]] = await Promise.all([
        getInstructorProfileId(outcome.lesson.instructorId),
        getStudentAndGuardianProfileIds([outcome.booking.studentId]),
        db
          .select({ name: sql<string>`${students.firstName} || ' ' || ${students.lastName}` })
          .from(students)
          .where(eq(students.id, outcome.booking.studentId))
          .limit(1),
      ]);

      if (instProfileId) {
        await dispatchUserNotifications({
          schoolId: auth.school.id,
          recipientProfileIds: [instProfileId],
          title: 'Reserva cancelada en tu clase',
          message: `${cancelledStudent?.name || 'Estudiante'} canceló su cupo en ${outcome.lesson.title} (${whenText}).`,
          category: 'schedule',
          actionUrl: '/agenda',
        });
      }

      const externalCancelRecipients = cancelledStudentProfiles.filter(
        (pid) => pid !== auth.profile.id
      );
      if (externalCancelRecipients.length > 0) {
        await dispatchUserNotifications({
          schoolId: auth.school.id,
          recipientProfileIds: externalCancelRecipients,
          title: 'Reserva cancelada',
          message: `Tu reserva en ${outcome.lesson.title} (${whenText}) fue cancelada.`,
          category: 'schedule',
          actionUrl: '/agenda',
        });
      }

      if (outcome.promotedStudentId) {
        const promotedProfiles = await getStudentAndGuardianProfileIds([outcome.promotedStudentId]);
        if (promotedProfiles.length > 0) {
          await dispatchUserNotifications({
            schoolId: auth.school.id,
            recipientProfileIds: promotedProfiles,
            title: 'Cupo confirmado desde lista de espera',
            message: `Se liberó un lugar y tu reserva quedó confirmada para ${outcome.lesson.title} (${whenText}).`,
            category: 'schedule',
            actionUrl: '/agenda',
          });
        }
      }
    }

    res.json({ booking: outcome.booking, refunded: outcome.refunded });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/bookings/:id/cancel failed:', error);
    res.status(500).json({ error: 'No se pudo cancelar la reserva.' });
  }
});

// ATTENDANCE (Mobile-first instructor flow + horse activity tracking)
router.post('/attendance', requireAuth, requireRoles(['owner', 'admin', 'instructor']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        bookingId: z.coerce.number().int().positive(),
        status: z.enum(['present', 'absent', 'excused', 'late']),
        observations: z.string().max(500).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Registro de asistencia inválido.' });
    }

    const auth = req.auth!;
    const { bookingId, status, observations } = parsed.data;

    const record = await db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.schoolId, auth.school.id)))
        .limit(1);

      if (!booking) {
        throw Object.assign(new Error('Reserva no encontrada.'), { statusCode: 404 });
      }
      if (booking.status !== 'confirmed') {
        throw Object.assign(new Error('Solo se puede registrar asistencia en reservas confirmadas.'), { statusCode: 409 });
      }

      const [lesson] = await tx
        .select()
        .from(lessons)
        .where(and(eq(lessons.id, booking.lessonId), eq(lessons.schoolId, auth.school.id)))
        .limit(1);

      if (!lesson) {
        throw Object.assign(new Error('Clase no encontrada.'), { statusCode: 404 });
      }

      if (auth.membership.role === 'instructor') {
        const [inst] = await tx
          .select({ id: instructors.id })
          .from(instructors)
          .where(and(eq(instructors.schoolId, auth.school.id), eq(instructors.profileId, auth.profile.id)))
          .limit(1);
        if (!inst || inst.id !== lesson.instructorId) {
          throw Object.assign(new Error('Solo puedes registrar asistencia en tus clases asignadas.'), { statusCode: 403 });
        }
      }

      const [existingAtt] = await tx
        .select()
        .from(attendance)
        .where(eq(attendance.bookingId, bookingId))
        .limit(1);

      const [upserted] = await tx
        .insert(attendance)
        .values({
          schoolId: auth.school.id,
          bookingId,
          lessonId: booking.lessonId,
          studentId: booking.studentId,
          status,
          recordedByProfileId: auth.profile.id,
          observations: observations || null,
        })
        .onConflictDoUpdate({
          target: attendance.bookingId,
          set: {
            status,
            recordedByProfileId: auth.profile.id,
            recordedAt: new Date(),
            observations: observations || null,
          },
        })
        .returning();

      // Log horse activity once if present/late and horse assigned
      if (!existingAtt && (status === 'present' || status === 'late') && booking.horseId && lesson) {
        await tx.insert(horseActivity).values({
          horseId: booking.horseId,
          lessonId: lesson.id,
          activityDate: lesson.startAt.toISOString().slice(0, 10),
          durationMinutes: lesson.durationMin,
          notes: `Clase: ${lesson.title}`,
        });
      }

      return upserted;
    });

    await recordAuditLog(req, 'RECORD_ATTENDANCE', 'attendance', record.id, {
      bookingId,
      status,
    });

    res.json({ attendance: record });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/attendance failed:', error);
    res.status(500).json({ error: 'No se pudo registrar la asistencia.' });
  }
});

// INSTRUCTOR ASSIGNED CALENDAR EXPORT (Complete JSON & RFC 5545 .ics)
function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  const maxLen = 74;
  if (line.length <= maxLen) return line;
  const parts: string[] = [];
  let remaining = line;
  parts.push(remaining.slice(0, maxLen));
  remaining = remaining.slice(maxLen);
  while (remaining.length > 0) {
    parts.push(' ' + remaining.slice(0, maxLen - 1));
    remaining = remaining.slice(maxLen - 1);
  }
  return parts.join('\r\n');
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function sanitizeFilenameSlug(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'instructor'
  );
}

async function loadInstructorScheduleExport(
  auth: NonNullable<AuthRequest['auth']>,
  instructorId: number,
  options: { from?: string; to?: string; includeCancelled: boolean }
) {
  if (auth.membership.role === 'instructor') {
    const scope = await getScopedAccessIds(auth);
    if (!scope.instructorId) {
      throw Object.assign(
        new Error('Tu cuenta aún no está vinculada a un perfil de instructor en la escuela.'),
        { statusCode: 403 }
      );
    }
    if (scope.instructorId !== instructorId) {
      throw Object.assign(
        new Error('Solo puedes descargar tu propio calendario de clases asignadas.'),
        { statusCode: 403 }
      );
    }
  }

  const [inst] = await db
    .select()
    .from(instructors)
    .where(and(eq(instructors.id, instructorId), eq(instructors.schoolId, auth.school.id)))
    .limit(1);

  if (!inst) {
    throw Object.assign(new Error('Instructor no encontrado.'), { statusCode: 404 });
  }

  const [[schoolRow], [settingsRow], availabilityRows] = await Promise.all([
    db.select().from(schools).where(eq(schools.id, auth.school.id)).limit(1),
    db
      .select({ timezone: schoolSettings.timezone })
      .from(schoolSettings)
      .where(eq(schoolSettings.schoolId, auth.school.id))
      .limit(1),
    db
      .select()
      .from(instructorAvailability)
      .where(eq(instructorAvailability.instructorId, instructorId))
      .orderBy(asc(instructorAvailability.dayOfWeek)),
  ]);

  let fromDate: Date | null = null;
  let toDate: Date | null = null;
  if (options.from) {
    const d = new Date(options.from.includes('T') ? options.from : `${options.from}T00:00:00`);
    if (!isNaN(d.getTime())) fromDate = d;
  }
  if (options.to) {
    const d = new Date(options.to.includes('T') ? options.to : `${options.to}T23:59:59.999`);
    if (!isNaN(d.getTime())) toDate = d;
  }

  const lessonRows = await db
    .select({
      id: lessons.id,
      title: lessons.title,
      lessonTypeId: lessons.lessonTypeId,
      lessonTypeName: lessonTypes.name,
      modality: lessonTypes.modality,
      arenaName: arenas.name,
      startAt: lessons.startAt,
      endAt: lessons.endAt,
      durationMin: lessons.durationMin,
      capacity: lessons.capacity,
      requiredLevel: lessons.requiredLevel,
      status: lessons.status,
      notes: lessons.notes,
    })
    .from(lessons)
    .innerJoin(lessonTypes, eq(lessons.lessonTypeId, lessonTypes.id))
    .innerJoin(arenas, eq(lessons.arenaId, arenas.id))
    .where(
      and(
        eq(lessons.schoolId, auth.school.id),
        eq(lessons.instructorId, instructorId),
        options.includeCancelled ? undefined : ne(lessons.status, 'cancelled'),
        fromDate ? gte(lessons.endAt, fromDate) : undefined,
        toDate ? lte(lessons.startAt, toDate) : undefined
      )
    )
    .orderBy(asc(lessons.startAt));

  const lessonIds = lessonRows.map((l) => l.id);

  const bookingRows =
    lessonIds.length > 0
      ? await db
          .select({
            id: bookings.id,
            lessonId: bookings.lessonId,
            status: bookings.status,
            studentId: students.id,
            studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
            studentLevel: students.level,
            studentPhone: students.phone,
            isMinor: students.isMinor,
            emergencyContactName: students.emergencyContactName,
            emergencyContactPhone: students.emergencyContactPhone,
            medicalNotes: students.medicalNotes,
            horseId: horses.id,
            horseName: horses.name,
            horseBreed: horses.breed,
            horseCoatColor: horses.coatColor,
            horseObservations: horses.observations,
            attendanceStatus: attendance.status,
            attendanceObservations: attendance.observations,
          })
          .from(bookings)
          .innerJoin(students, eq(bookings.studentId, students.id))
          .leftJoin(horses, eq(bookings.horseId, horses.id))
          .leftJoin(attendance, eq(attendance.bookingId, bookings.id))
          .where(and(inArray(bookings.lessonId, lessonIds), ne(bookings.status, 'cancelled')))
          .orderBy(asc(bookings.createdAt))
      : [];

  const assignedHorseIds = Array.from(
    new Set(bookingRows.map((b) => b.horseId).filter((id): id is number => id !== null))
  );

  const [restrictionRows, noteRows] = await Promise.all([
    assignedHorseIds.length > 0
      ? db
          .select()
          .from(horseRestrictions)
          .where(and(inArray(horseRestrictions.horseId, assignedHorseIds), eq(horseRestrictions.active, true)))
      : Promise.resolve([]),
    lessonIds.length > 0
      ? db
          .select()
          .from(lessonNotes)
          .where(inArray(lessonNotes.lessonId, lessonIds))
          .orderBy(desc(lessonNotes.createdAt))
      : Promise.resolve([]),
  ]);

  const enrichedLessons = lessonRows.map((l) => {
    const lBookings = bookingRows
      .filter((b) => b.lessonId === l.id)
      .map((b) => ({
        ...b,
        horseRestrictions: b.horseId
          ? restrictionRows
              .filter((r) => r.horseId === b.horseId)
              .map((r) => `${r.restrictionType}: ${r.description}`)
          : [],
      }));
    const confirmedCount = lBookings.filter((b) => b.status === 'confirmed').length;
    const waitlistCount = lBookings.filter((b) => b.status === 'waitlist').length;
    return {
      ...l,
      startAt: l.startAt.toISOString(),
      endAt: l.endAt.toISOString(),
      confirmedCount,
      waitlistCount,
      bookings: lBookings,
      lessonNotes: noteRows
        .filter((n) => n.lessonId === l.id)
        .map((n) => ({
          id: n.id,
          summary: n.summary,
          horseNotes: n.horseNotes,
          createdAt: n.createdAt.toISOString(),
        })),
    };
  });

  const activeLessons = enrichedLessons.filter((l) => l.status !== 'cancelled');
  const summary = {
    totalLessons: enrichedLessons.length,
    activeLessons: activeLessons.length,
    totalMinutes: activeLessons.reduce((acc, l) => acc + l.durationMin, 0),
    totalConfirmedRiders: activeLessons.reduce((acc, l) => acc + l.confirmedCount, 0),
    totalWaitlistRiders: activeLessons.reduce((acc, l) => acc + l.waitlistCount, 0),
  };

  return {
    instructor: {
      id: inst.id,
      fullName: `${inst.firstName} ${inst.lastName}`,
      email: inst.email,
      phone: inst.phone,
      specialties: inst.specialties,
    },
    school: {
      name: schoolRow?.name || auth.school.name,
      address: schoolRow?.address || null,
      city: schoolRow?.city || null,
      phone: schoolRow?.phone || null,
    },
    timezone: settingsRow?.timezone || 'America/Bogota',
    availability: availabilityRows,
    lessons: enrichedLessons,
    summary,
  };
}

const exportQuerySchema = z.object({
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  includeCancelled: z.enum(['true', 'false']).optional(),
});

router.get(
  '/instructors/:id/schedule',
  requireAuth,
  requireRoles(['owner', 'admin', 'instructor']),
  async (req: AuthRequest, res) => {
    try {
      const instructorId = parseId(req.params.id);
      if (!instructorId) {
        return res.status(400).json({ error: 'Identificador de instructor inválido.' });
      }
      const queryParsed = exportQuerySchema.safeParse(req.query);
      if (!queryParsed.success) {
        return res.status(400).json({ error: 'Parámetros de rango inválidos.' });
      }
      const payload = await loadInstructorScheduleExport(req.auth!, instructorId, {
        from: queryParsed.data.from,
        to: queryParsed.data.to,
        includeCancelled: queryParsed.data.includeCancelled === 'true',
      });
      res.json(payload);
    } catch (error: unknown) {
      const err = error as { statusCode?: number; message?: string };
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('GET /api/instructors/:id/schedule failed:', error);
      res.status(500).json({ error: 'No se pudo cargar el calendario del instructor.' });
    }
  }
);

router.get(
  '/instructors/:id/schedule.ics',
  requireAuth,
  requireRoles(['owner', 'admin', 'instructor']),
  async (req: AuthRequest, res) => {
    try {
      const instructorId = parseId(req.params.id);
      if (!instructorId) {
        return res.status(400).json({ error: 'Identificador de instructor inválido.' });
      }
      const queryParsed = exportQuerySchema.safeParse(req.query);
      if (!queryParsed.success) {
        return res.status(400).json({ error: 'Parámetros de rango inválidos.' });
      }

      const payload = await loadInstructorScheduleExport(req.auth!, instructorId, {
        from: queryParsed.data.from,
        to: queryParsed.data.to,
        includeCancelled: queryParsed.data.includeCancelled === 'true',
      });

      const dtStamp = formatIcsUtc(new Date());
      const calName = `EQUUS - Clases de ${payload.instructor.fullName}`;
      const lines: string[] = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//EQUUS//Gestion Ecuestre Inteligente//ES',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calName)}`),
        foldIcsLine(`X-WR-TIMEZONE:${escapeIcsText(payload.timezone)}`),
      ];

      for (const l of payload.lessons) {
        const modalityLabel = l.modality === 'group' ? 'Grupal' : 'Individual';
        const statusMap: Record<string, string> = {
          scheduled: 'Programada',
          in_progress: 'En curso',
          completed: 'Completada',
          cancelled: 'Cancelada',
        };
        const descParts: string[] = [
          `Escuela: ${payload.school.name}`,
          `Instructor: ${payload.instructor.fullName}`,
          `Modalidad: ${modalityLabel} | Nivel: ${l.requiredLevel}`,
          `Estado: ${statusMap[l.status] || l.status} | Cupos: ${l.confirmedCount}/${l.capacity}${
            l.waitlistCount > 0 ? ` (${l.waitlistCount} en espera)` : ''
          }`,
        ];

        if (l.bookings.length > 0) {
          descParts.push('');
          descParts.push('ALUMNOS Y CABALLOS ASIGNADOS:');
          for (const b of l.bookings) {
            const horseLabel = b.horseName
              ? `${b.horseName}${b.horseBreed ? ` (${b.horseBreed})` : ''}`
              : 'Caballo por asignar';
            const waitTag = b.status === 'waitlist' ? ' [LISTA DE ESPERA]' : '';
            const phoneTag = b.studentPhone ? ` | Tel: ${b.studentPhone}` : '';
            descParts.push(
              `- ${b.studentName} (${b.studentLevel})${waitTag} -> ${horseLabel}${phoneTag}`
            );
            if (b.medicalNotes) {
              descParts.push(`  Alerta médica alumno: ${b.medicalNotes}`);
            }
            if (b.isMinor && (b.emergencyContactName || b.emergencyContactPhone)) {
              descParts.push(
                `  Emergencia: ${b.emergencyContactName || 'Acudiente'} ${
                  b.emergencyContactPhone || ''
                }`.trim()
              );
            }
            if (b.horseRestrictions.length > 0) {
              descParts.push(`  Restricciones caballo: ${b.horseRestrictions.join('; ')}`);
            }
          }
        } else {
          descParts.push('');
          descParts.push('Sin alumnos inscritos todavía.');
        }

        if (l.notes) {
          descParts.push('');
          descParts.push(`Nota operativa: ${l.notes}`);
        }
        if (l.lessonNotes.length > 0) {
          descParts.push('');
          descParts.push('Bitácora técnica:');
          for (const n of l.lessonNotes) {
            descParts.push(
              `- ${n.summary}${n.horseNotes ? ` (Caballos: ${n.horseNotes})` : ''}`
            );
          }
        }

        const summaryTitle = `${l.status === 'cancelled' ? '[Cancelada] ' : ''}${
          l.lessonTypeName || l.title
        } (${l.confirmedCount}/${l.capacity}) · ${l.requiredLevel}`;

        const locationText = [payload.school.name, payload.school.address, payload.school.city]
          .filter(Boolean)
          .join(', ');

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:equus-lesson-${l.id}@equus.local`);
        lines.push(`DTSTAMP:${dtStamp}`);
        lines.push(`DTSTART:${formatIcsUtc(new Date(l.startAt))}`);
        lines.push(`DTEND:${formatIcsUtc(new Date(l.endAt))}`);
        lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(summaryTitle)}`));
        if (locationText) {
          lines.push(foldIcsLine(`LOCATION:${escapeIcsText(locationText)}`));
        }
        lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`));
        lines.push(`STATUS:${l.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`);
        lines.push('END:VEVENT');
      }

      lines.push('END:VCALENDAR');
      const icsBody = lines.join('\r\n') + '\r\n';
      const slug = sanitizeFilenameSlug(payload.instructor.fullName);

      await recordAuditLog(req, 'EXPORT_INSTRUCTOR_SCHEDULE', 'instructors', instructorId, {
        format: 'ics',
        lessonsCount: payload.lessons.length,
      });

      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="calendario-${slug}.ics"`
      );
      res.send(icsBody);
    } catch (error: unknown) {
      const err = error as { statusCode?: number; message?: string };
      if (err.statusCode) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('GET /api/instructors/:id/schedule.ics failed:', error);
      res.status(500).json({ error: 'No se pudo generar el archivo de calendario (.ics).' });
    }
  }
);

export default router;
