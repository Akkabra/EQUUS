import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  attendance,
  bookings,
  evaluations,
  guardians,
  instructors,
  lessons,
  payments,
  studentDocuments,
  studentGuardians,
  studentLevelHistory,
  studentNotes,
  studentPackages,
  students,
  plans,
} from '../../db/schema.ts';
import {
  getScopedAccessIds,
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { optionalSafeImageUrlSchema, parseId, requiredSafeUrlSchema } from '../utils/validation.ts';

const router = Router();

const studentSchema = z.object({
  firstName: z.string().min(2).max(80),
  lastName: z.string().min(2).max(80),
  documentId: z.string().max(40).optional().nullable(),
  birthDate: z.string().optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  phone: z.string().max(40).optional().nullable(),
  photoUrl: optionalSafeImageUrlSchema,
  level: z.string().min(2).max(40).default('Iniciación'),
  status: z.enum(['active', 'inactive', 'suspended']).default('active'),
  isMinor: z.boolean().default(false),
  emergencyContactName: z.string().max(120).optional().nullable(),
  emergencyContactPhone: z.string().max(40).optional().nullable(),
  primaryInstructorId: z.number().int().positive().optional().nullable(),
  medicalNotes: z.string().max(1000).optional().nullable(),
});

const guardianSchema = z.object({
  firstName: z.string().min(2).max(80),
  lastName: z.string().min(2).max(80),
  documentId: z.string().max(40).optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  phone: z.string().min(5).max(40),
  address: z.string().max(250).optional().nullable(),
});

router.get('/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);
    const search = String(req.query.q || '').trim();
    const levelFilter = String(req.query.level || '').trim();
    const statusFilter = String(req.query.status || '').trim();

    if (scope.studentIds !== null && scope.studentIds.length === 0) {
      return res.json({ students: [] });
    }

    const rows = await db
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        documentId: students.documentId,
        birthDate: students.birthDate,
        email: students.email,
        phone: students.phone,
        photoUrl: students.photoUrl,
        level: students.level,
        status: students.status,
        isMinor: students.isMinor,
        emergencyContactName: students.emergencyContactName,
        emergencyContactPhone: students.emergencyContactPhone,
        primaryInstructorId: students.primaryInstructorId,
        enrolledAt: students.enrolledAt,
        instructorName: sql<string | null>`case when ${instructors.id} is not null then ${instructors.firstName} || ' ' || ${instructors.lastName} else null end`,
      })
      .from(students)
      .leftJoin(instructors, eq(students.primaryInstructorId, instructors.id))
      .where(
        and(
          eq(students.schoolId, auth.school.id),
          scope.studentIds !== null ? inArray(students.id, scope.studentIds) : undefined,
          levelFilter ? eq(students.level, levelFilter) : undefined,
          statusFilter ? eq(students.status, statusFilter) : undefined,
          search
            ? sql`(${students.firstName} || ' ' || ${students.lastName}) ILIKE ${'%' + search + '%'} OR coalesce(${students.email}, '') ILIKE ${'%' + search + '%'}`
            : undefined
        )
      )
      .orderBy(desc(students.createdAt));

    res.json({ students: rows });
  } catch (error) {
    console.error('GET /api/students failed:', error);
    res.status(500).json({ error: 'No se pudo obtener el listado de estudiantes.' });
  }
});

router.get('/students/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de estudiante inválido.' });
    }
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    if (scope.studentIds !== null && !scope.studentIds.includes(id)) {
      return res.status(403).json({ error: 'No tienes autorización para consultar este perfil.' });
    }

    const [student] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, auth.school.id)))
      .limit(1);

    if (!student) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    // Strict minor-protection rule: instructors do not see confidential administrative notes or raw medical notes unless staff admin
    const safeStudent =
      auth.membership.role === 'instructor'
        ? { ...student, medicalNotes: student.medicalNotes ? 'Registradas (consultar administración)' : null }
        : student;

    const guardianLinks = await db
      .select({
        linkId: studentGuardians.id,
        guardianId: guardians.id,
        firstName: guardians.firstName,
        lastName: guardians.lastName,
        phone: guardians.phone,
        email: guardians.email,
        relationship: studentGuardians.relationship,
        isPrimary: studentGuardians.isPrimary,
        canPickUp: studentGuardians.canPickUp,
        canManageBilling: studentGuardians.canManageBilling,
      })
      .from(studentGuardians)
      .innerJoin(guardians, eq(studentGuardians.guardianId, guardians.id))
      .where(eq(studentGuardians.studentId, id));

    const docs =
      auth.membership.role === 'instructor'
        ? []
        : await db
            .select()
            .from(studentDocuments)
            .where(eq(studentDocuments.studentId, id))
            .orderBy(desc(studentDocuments.createdAt));

    const notes = await db
      .select()
      .from(studentNotes)
      .where(
        and(
          eq(studentNotes.studentId, id),
          scope.isAdmin ? undefined : eq(studentNotes.isConfidential, false)
        )
      )
      .orderBy(desc(studentNotes.createdAt));

    const pkgRows = await db
      .select({
        id: studentPackages.id,
        planName: plans.name,
        totalSessions: studentPackages.totalSessions,
        usedSessions: studentPackages.usedSessions,
        remainingSessions: studentPackages.remainingSessions,
        purchasedAt: studentPackages.purchasedAt,
        expiresAt: studentPackages.expiresAt,
        status: studentPackages.status,
      })
      .from(studentPackages)
      .innerJoin(plans, eq(studentPackages.planId, plans.id))
      .where(eq(studentPackages.studentId, id))
      .orderBy(desc(studentPackages.createdAt));

    const paymentRows =
      auth.membership.role === 'instructor'
        ? []
        : await db
            .select()
            .from(payments)
            .where(eq(payments.studentId, id))
            .orderBy(desc(payments.paymentDate))
            .limit(20);

    const evalRows = await db
      .select()
      .from(evaluations)
      .where(eq(evaluations.studentId, id))
      .orderBy(desc(evaluations.evaluatedAt))
      .limit(15);

    const historyRows = await db
      .select({
        bookingId: bookings.id,
        bookingStatus: bookings.status,
        lessonId: lessons.id,
        lessonTitle: lessons.title,
        startAt: lessons.startAt,
        attendanceStatus: attendance.status,
      })
      .from(bookings)
      .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
      .leftJoin(attendance, eq(attendance.bookingId, bookings.id))
      .where(eq(bookings.studentId, id))
      .orderBy(desc(lessons.startAt))
      .limit(25);

    const levelHistory = await db
      .select()
      .from(studentLevelHistory)
      .where(eq(studentLevelHistory.studentId, id))
      .orderBy(desc(studentLevelHistory.changedAt));

    res.json({
      student: safeStudent,
      guardians: guardianLinks,
      documents: docs,
      notes,
      packages: pkgRows,
      payments: paymentRows,
      evaluations: evalRows,
      lessonHistory: historyRows,
      levelHistory,
    });
  } catch (error) {
    console.error('GET /api/students/:id failed:', error);
    res.status(500).json({ error: 'No se pudo cargar la ficha del estudiante.' });
  }
});

router.post('/students', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de estudiante inválidos.', details: parsed.error.flatten() });
    }
    const auth = req.auth!;
    const data = parsed.data;

    if (data.primaryInstructorId) {
      const [inst] = await db
        .select({ id: instructors.id })
        .from(instructors)
        .where(and(eq(instructors.id, data.primaryInstructorId), eq(instructors.schoolId, auth.school.id)))
        .limit(1);
      if (!inst) {
        return res.status(400).json({ error: 'Instructor asignado no pertenece a esta escuela.' });
      }
    }

    const [created] = await db
      .insert(students)
      .values({
        schoolId: auth.school.id,
        firstName: data.firstName,
        lastName: data.lastName,
        documentId: data.documentId || null,
        birthDate: data.birthDate || null,
        email: data.email || null,
        phone: data.phone || null,
        photoUrl: data.photoUrl || null,
        level: data.level,
        status: data.status,
        isMinor: data.isMinor,
        emergencyContactName: data.emergencyContactName || null,
        emergencyContactPhone: data.emergencyContactPhone || null,
        primaryInstructorId: data.primaryInstructorId || null,
        medicalNotes: data.medicalNotes || null,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_STUDENT', 'students', created.id, {
      name: `${created.firstName} ${created.lastName}`,
    });

    res.status(201).json({ student: created });
  } catch (error) {
    console.error('POST /api/students failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el estudiante.' });
  }
});

router.patch('/students/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de estudiante inválido.' });
    }
    const parsed = studentSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos.', details: parsed.error.flatten() });
    }
    const auth = req.auth!;
    const [existing] = await db
      .select()
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, auth.school.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    if (parsed.data.primaryInstructorId) {
      const [inst] = await db
        .select({ id: instructors.id })
        .from(instructors)
        .where(and(eq(instructors.id, parsed.data.primaryInstructorId), eq(instructors.schoolId, auth.school.id)))
        .limit(1);
      if (!inst) {
        return res.status(400).json({ error: 'Instructor asignado no pertenece a esta escuela.' });
      }
    }

    const d = parsed.data;
    const updateValues: Record<string, unknown> = { ...d };
    if (d.email !== undefined) updateValues.email = d.email || null;
    if (d.birthDate !== undefined) updateValues.birthDate = d.birthDate || null;
    if (d.documentId !== undefined) updateValues.documentId = d.documentId || null;
    if (d.phone !== undefined) updateValues.phone = d.phone || null;
    if (d.photoUrl !== undefined) updateValues.photoUrl = d.photoUrl || null;
    if (d.emergencyContactName !== undefined) updateValues.emergencyContactName = d.emergencyContactName || null;
    if (d.emergencyContactPhone !== undefined) updateValues.emergencyContactPhone = d.emergencyContactPhone || null;
    if (d.medicalNotes !== undefined) updateValues.medicalNotes = d.medicalNotes || null;

    const [updated] = await db
      .update(students)
      .set(updateValues)
      .where(eq(students.id, id))
      .returning();

    if (parsed.data.level && parsed.data.level !== existing.level) {
      await db.insert(studentLevelHistory).values({
        studentId: id,
        previousLevel: existing.level,
        newLevel: parsed.data.level,
        changedByProfileId: auth.profile.id,
        reason: 'Actualización administrativa de perfil',
      });
    }

    await recordAuditLog(req, 'UPDATE_STUDENT', 'students', id, parsed.data);
    res.json({ student: updated });
  } catch (error) {
    console.error('PATCH /api/students/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el estudiante.' });
  }
});

router.post('/students/:id/notes', requireAuth, requireRoles(['owner', 'admin', 'instructor']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de estudiante inválido.' });
    }
    const body = z
      .object({
        note: z.string().min(2).max(1500),
        isConfidential: z.boolean().default(false),
      })
      .safeParse(req.body);

    if (!body.success) {
      return res.status(400).json({ error: 'Nota inválida.' });
    }
    const auth = req.auth!;
    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, auth.school.id)))
      .limit(1);

    if (!student) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    const [created] = await db
      .insert(studentNotes)
      .values({
        studentId: id,
        authorProfileId: auth.profile.id,
        note: body.data.note,
        isConfidential: auth.membership.role === 'instructor' ? false : body.data.isConfidential,
      })
      .returning();

    res.status(201).json({ note: created });
  } catch (error) {
    console.error('POST /api/students/:id/notes failed:', error);
    res.status(500).json({ error: 'No se pudo guardar la nota.' });
  }
});

router.post('/students/:id/documents', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de estudiante inválido.' });
    }
    const body = z
      .object({
        title: z.string().min(2).max(120),
        docType: z.string().min(2).max(60),
        fileUrl: requiredSafeUrlSchema,
      })
      .safeParse(req.body);

    if (!body.success) {
      return res.status(400).json({ error: 'Documento inválido. Verifica el título y que la URL sea válida.' });
    }

    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, id), eq(students.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!student) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    const [created] = await db
      .insert(studentDocuments)
      .values({
        studentId: id,
        title: body.data.title,
        docType: body.data.docType,
        fileUrl: body.data.fileUrl,
        uploadedByProfileId: req.auth!.profile.id,
      })
      .returning();

    await recordAuditLog(req, 'ADD_STUDENT_DOCUMENT', 'student_documents', created.id, { studentId: id });
    res.status(201).json({ document: created });
  } catch (error) {
    console.error('POST /api/students/:id/documents failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el documento.' });
  }
});

// GUARDIANS & LINKING
router.get('/guardians', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);
    const search = String(req.query.q || '').trim();

    if (!scope.isAdmin && scope.guardianId === null) {
      return res.status(403).json({ error: 'No autorizado para consultar acudientes.' });
    }

    const rows = await db
      .select()
      .from(guardians)
      .where(
        and(
          eq(guardians.schoolId, auth.school.id),
          scope.guardianId !== null ? eq(guardians.id, scope.guardianId) : undefined,
          search
            ? sql`(${guardians.firstName} || ' ' || ${guardians.lastName}) ILIKE ${'%' + search + '%'} OR coalesce(${guardians.email}, '') ILIKE ${'%' + search + '%'} OR ${guardians.phone} ILIKE ${'%' + search + '%'}`
            : undefined
        )
      )
      .orderBy(desc(guardians.createdAt));

    const links = await db
      .select({
        linkId: studentGuardians.id,
        guardianId: studentGuardians.guardianId,
        studentId: students.id,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        level: students.level,
        relationship: studentGuardians.relationship,
        isPrimary: studentGuardians.isPrimary,
        canPickUp: studentGuardians.canPickUp,
        canManageBilling: studentGuardians.canManageBilling,
      })
      .from(studentGuardians)
      .innerJoin(students, eq(studentGuardians.studentId, students.id))
      .where(eq(students.schoolId, auth.school.id));

    const enriched = rows.map((g) => ({
      ...g,
      students: links.filter((l) => l.guardianId === g.id),
    }));

    res.json({ guardians: enriched });
  } catch (error) {
    console.error('GET /api/guardians failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los acudientes.' });
  }
});

router.post('/guardians', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = guardianSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de acudiente inválidos.' });
    }
    const auth = req.auth!;
    const [created] = await db
      .insert(guardians)
      .values({
        schoolId: auth.school.id,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        documentId: parsed.data.documentId || null,
        email: parsed.data.email || null,
        phone: parsed.data.phone,
        address: parsed.data.address || null,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_GUARDIAN', 'guardians', created.id, {
      name: `${created.firstName} ${created.lastName}`,
    });

    res.status(201).json({ guardian: created });
  } catch (error) {
    console.error('POST /api/guardians failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el acudiente.' });
  }
});

router.patch('/guardians/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de acudiente inválido.' });
    }
    const parsed = guardianSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de acudiente inválidos.' });
    }

    const d = parsed.data;
    const updateValues: Record<string, unknown> = { ...d };
    if (d.email !== undefined) updateValues.email = d.email || null;
    if (d.documentId !== undefined) updateValues.documentId = d.documentId || null;
    if (d.address !== undefined) updateValues.address = d.address || null;

    const [updated] = await db
      .update(guardians)
      .set(updateValues)
      .where(and(eq(guardians.id, id), eq(guardians.schoolId, req.auth!.school.id)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Acudiente no encontrado.' });
    }

    await recordAuditLog(req, 'UPDATE_GUARDIAN', 'guardians', id, parsed.data);
    res.json({ guardian: updated });
  } catch (error) {
    console.error('PATCH /api/guardians/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el acudiente.' });
  }
});

router.post('/students/:id/guardians', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const studentId = parseId(req.params.id);
    if (!studentId) {
      return res.status(400).json({ error: 'Identificador de estudiante inválido.' });
    }
    const parsed = z
      .object({
        guardianId: z.number().int().positive(),
        relationship: z.string().min(2).max(50).default('Padre / Madre'),
        isPrimary: z.boolean().default(true),
        canPickUp: z.boolean().default(true),
        canManageBilling: z.boolean().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Vínculo de acudiente inválido.' });
    }

    const schoolId = req.auth!.school.id;
    const [[student], [guardian]] = await Promise.all([
      db
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.id, studentId), eq(students.schoolId, schoolId)))
        .limit(1),
      db
        .select({ id: guardians.id })
        .from(guardians)
        .where(and(eq(guardians.id, parsed.data.guardianId), eq(guardians.schoolId, schoolId)))
        .limit(1),
    ]);

    if (!student || !guardian) {
      return res.status(404).json({ error: 'Estudiante o acudiente no encontrado.' });
    }

    const [link] = await db
      .insert(studentGuardians)
      .values({
        studentId,
        guardianId: parsed.data.guardianId,
        relationship: parsed.data.relationship,
        isPrimary: parsed.data.isPrimary,
        canPickUp: parsed.data.canPickUp,
        canManageBilling: parsed.data.canManageBilling,
      })
      .onConflictDoUpdate({
        target: [studentGuardians.studentId, studentGuardians.guardianId],
        set: {
          relationship: parsed.data.relationship,
          isPrimary: parsed.data.isPrimary,
          canPickUp: parsed.data.canPickUp,
          canManageBilling: parsed.data.canManageBilling,
        },
      })
      .returning();

    await recordAuditLog(req, 'LINK_GUARDIAN', 'student_guardians', link.id, {
      studentId,
      guardianId: parsed.data.guardianId,
    });

    res.status(201).json({ link });
  } catch (error) {
    console.error('POST /api/students/:id/guardians failed:', error);
    res.status(500).json({ error: 'No se pudo asociar el acudiente.' });
  }
});

router.delete('/students/:studentId/guardians/:guardianId', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const studentId = parseId(req.params.studentId);
    const guardianId = parseId(req.params.guardianId);
    if (!studentId || !guardianId) {
      return res.status(400).json({ error: 'Identificadores inválidos.' });
    }
    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!student) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    await db
      .delete(studentGuardians)
      .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.guardianId, guardianId)));

    await recordAuditLog(req, 'UNLINK_GUARDIAN', 'student_guardians', `${studentId}-${guardianId}`);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE guardian link failed:', error);
    res.status(500).json({ error: 'No se pudo desvincular el acudiente.' });
  }
});

export default router;
