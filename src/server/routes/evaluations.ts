import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  attendance,
  bookings,
  evaluationCriteria,
  evaluationResults,
  evaluations,
  evaluationTemplates,
  horseActivity,
  horses,
  instructors,
  lessons,
  payments,
  plans,
  studentLevelHistory,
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
import { isValidDateStr, parseId } from '../utils/validation.ts';
import {
  dispatchUserNotifications,
  getStudentAndGuardianProfileIds,
} from '../services/pushNotifications.ts';

const router = Router();

router.get('/evaluation-templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const templates = await db
      .select()
      .from(evaluationTemplates)
      .where(eq(evaluationTemplates.schoolId, req.auth!.school.id));

    const templateIds = templates.map((t) => t.id);
    const criteria =
      templateIds.length > 0
        ? await db
            .select()
            .from(evaluationCriteria)
            .where(inArray(evaluationCriteria.templateId, templateIds))
            .orderBy(asc(evaluationCriteria.sortOrder))
        : [];

    const enriched = templates.map((t) => ({
      ...t,
      criteria: criteria.filter((c) => c.templateId === t.id),
    }));

    res.json({ templates: enriched });
  } catch (error) {
    console.error('GET /api/evaluation-templates failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las plantillas de evaluación.' });
  }
});

router.post('/evaluation-templates', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().min(2).max(120),
        level: z.string().min(2).max(40),
        description: z.string().max(400).optional().nullable(),
        criteria: z
          .array(
            z.object({
              name: z.string().min(2).max(100),
              category: z.string().min(2).max(60),
              maxScore: z.coerce.number().int().min(5).max(100).default(10),
              weight: z.coerce.number().min(0.1).max(5).default(1),
            })
          )
          .min(1),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Plantilla de evaluación inválida.' });
    }

    const created = await db.transaction(async (tx) => {
      const [tpl] = await tx
        .insert(evaluationTemplates)
        .values({
          schoolId: req.auth!.school.id,
          name: parsed.data.name,
          level: parsed.data.level,
          description: parsed.data.description || null,
          active: true,
        })
        .returning();

      await tx.insert(evaluationCriteria).values(
        parsed.data.criteria.map((c, idx) => ({
          templateId: tpl.id,
          name: c.name,
          category: c.category,
          maxScore: c.maxScore,
          weight: String(c.weight),
          sortOrder: idx + 1,
        }))
      );

      return tpl;
    });

    res.status(201).json({ template: created });
  } catch (error) {
    console.error('POST /api/evaluation-templates failed:', error);
    res.status(500).json({ error: 'No se pudo crear la plantilla de evaluación.' });
  }
});

router.patch('/evaluation-templates/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de plantilla inválido.' });
    }
    const parsed = z
      .object({
        name: z.string().min(2).max(120).optional(),
        description: z.string().max(400).optional().nullable(),
        active: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ error: 'Datos inválidos.' });
    }

    const [updated] = await db
      .update(evaluationTemplates)
      .set(parsed.data)
      .where(and(eq(evaluationTemplates.id, id), eq(evaluationTemplates.schoolId, req.auth!.school.id)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Plantilla no encontrada.' });
    }

    res.json({ template: updated });
  } catch (error) {
    console.error('PATCH /api/evaluation-templates/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la plantilla.' });
  }
});

router.get('/evaluations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    if (scope.studentIds !== null && scope.studentIds.length === 0) {
      return res.json({ evaluations: [] });
    }

    const rows = await db
      .select({
        id: evaluations.id,
        studentId: evaluations.studentId,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        studentLevel: students.level,
        instructorId: evaluations.instructorId,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
        templateId: evaluations.templateId,
        templateName: evaluationTemplates.name,
        evaluatedAt: evaluations.evaluatedAt,
        overallScore: evaluations.overallScore,
        recommendedLevel: evaluations.recommendedLevel,
        observations: evaluations.observations,
      })
      .from(evaluations)
      .innerJoin(students, eq(evaluations.studentId, students.id))
      .innerJoin(instructors, eq(evaluations.instructorId, instructors.id))
      .innerJoin(evaluationTemplates, eq(evaluations.templateId, evaluationTemplates.id))
      .where(
        and(
          eq(evaluations.schoolId, auth.school.id),
          scope.studentIds !== null ? inArray(evaluations.studentId, scope.studentIds) : undefined
        )
      )
      .orderBy(desc(evaluations.evaluatedAt), desc(evaluations.id));

    const evalIds = rows.map((r) => r.id);
    const results =
      evalIds.length > 0
        ? await db
            .select({
              id: evaluationResults.id,
              evaluationId: evaluationResults.evaluationId,
              criterionId: evaluationResults.criterionId,
              criterionName: evaluationCriteria.name,
              category: evaluationCriteria.category,
              maxScore: evaluationCriteria.maxScore,
              score: evaluationResults.score,
              comment: evaluationResults.comment,
            })
            .from(evaluationResults)
            .innerJoin(evaluationCriteria, eq(evaluationResults.criterionId, evaluationCriteria.id))
            .where(inArray(evaluationResults.evaluationId, evalIds))
        : [];

    const enriched = rows.map((ev) => ({
      ...ev,
      results: results.filter((r) => r.evaluationId === ev.id),
    }));

    res.json({ evaluations: enriched });
  } catch (error) {
    console.error('GET /api/evaluations failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las evaluaciones.' });
  }
});

router.post('/evaluations', requireAuth, requireRoles(['owner', 'admin', 'instructor']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        studentId: z.coerce.number().int().positive(),
        instructorId: z.coerce.number().int().positive(),
        templateId: z.coerce.number().int().positive(),
        evaluatedAt: z.string().min(8),
        recommendedLevel: z.string().max(40).optional().nullable(),
        promoteStudentLevel: z.boolean().default(false),
        observations: z.string().max(1500).optional().nullable(),
        scores: z
          .array(
            z.object({
              criterionId: z.coerce.number().int().positive(),
              score: z.coerce.number().int().min(0).max(100),
              comment: z.string().max(300).optional().nullable(),
            })
          )
          .min(1),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Evaluación inválida.' });
    }

    const auth = req.auth!;
    const data = parsed.data;

    const created = await db.transaction(async (tx) => {
      const [[student], [instructor], [template]] = await Promise.all([
        tx
          .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
          .from(students)
          .where(and(eq(students.id, data.studentId), eq(students.schoolId, auth.school.id)))
          .limit(1),
        tx
          .select({ id: instructors.id, profileId: instructors.profileId })
          .from(instructors)
          .where(and(eq(instructors.id, data.instructorId), eq(instructors.schoolId, auth.school.id)))
          .limit(1),
        tx
          .select({ id: evaluationTemplates.id, name: evaluationTemplates.name })
          .from(evaluationTemplates)
          .where(and(eq(evaluationTemplates.id, data.templateId), eq(evaluationTemplates.schoolId, auth.school.id)))
          .limit(1),
      ]);

      if (!student || !instructor || !template) {
        throw Object.assign(new Error('Estudiante, instructor o plantilla no válidos para esta escuela.'), { statusCode: 404 });
      }

      if (auth.membership.role === 'instructor' && instructor.profileId !== auth.profile.id) {
        throw Object.assign(new Error('Solo puedes registrar evaluaciones bajo tu propio perfil de instructor.'), { statusCode: 403 });
      }

      const criteriaRows = await tx
        .select()
        .from(evaluationCriteria)
        .where(eq(evaluationCriteria.templateId, data.templateId));

      let weightedSum = 0;
      let totalWeight = 0;
      for (const s of data.scores) {
        const crit = criteriaRows.find((c) => c.id === s.criterionId);
        if (!crit) {
          throw Object.assign(new Error('Uno de los criterios no corresponde a la plantilla seleccionada.'), { statusCode: 400 });
        }
        const w = crit ? Number(crit.weight) : 1;
        const max = crit ? crit.maxScore : 10;
        const normalizedTo10 = (s.score / max) * 10;
        weightedSum += normalizedTo10 * w;
        totalWeight += w;
      }

      const overallScore = totalWeight > 0 ? (weightedSum / totalWeight).toFixed(2) : '0.00';

      const [ev] = await tx
        .insert(evaluations)
        .values({
          schoolId: auth.school.id,
          studentId: data.studentId,
          instructorId: data.instructorId,
          templateId: data.templateId,
          evaluatedAt: data.evaluatedAt,
          overallScore,
          recommendedLevel: data.recommendedLevel || null,
          observations: data.observations || null,
        })
        .returning();

      await tx.insert(evaluationResults).values(
        data.scores.map((s) => ({
          evaluationId: ev.id,
          criterionId: s.criterionId,
          score: s.score,
          comment: s.comment || null,
        }))
      );

      if (data.promoteStudentLevel && data.recommendedLevel) {
        const [studentFull] = await tx
          .select()
          .from(students)
          .where(eq(students.id, data.studentId))
          .limit(1);

        if (studentFull && studentFull.level !== data.recommendedLevel) {
          await tx
            .update(students)
            .set({ level: data.recommendedLevel })
            .where(eq(students.id, studentFull.id));

          await tx.insert(studentLevelHistory).values({
            studentId: studentFull.id,
            previousLevel: studentFull.level,
            newLevel: data.recommendedLevel,
            changedByProfileId: auth.profile.id,
            reason: `Promoción tras evaluación (${overallScore}/10)`,
          });
        }
      }

      return {
        evaluation: ev,
        templateName: template.name,
        studentFullName: `${student.firstName} ${student.lastName}`,
        instructorProfileId: instructor.profileId,
      };
    });

    await recordAuditLog(req, 'CREATE_EVALUATION', 'evaluations', created.evaluation.id, {
      studentId: data.studentId,
      overallScore: created.evaluation.overallScore,
    });

    const studentRecipients = await getStudentAndGuardianProfileIds([data.studentId]);
    if (studentRecipients.length > 0) {
      const promoNote =
        data.promoteStudentLevel && data.recommendedLevel
          ? ` · Nivel actualizado a ${data.recommendedLevel}`
          : '';
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: studentRecipients,
        title: 'Nueva evaluación registrada',
        message: `${created.templateName}: nota ${created.evaluation.overallScore}/10${promoNote}.`,
        category: 'evaluations',
        actionUrl: '/evaluaciones',
      });
    }

    if (created.instructorProfileId && created.instructorProfileId !== auth.profile.id) {
      await dispatchUserNotifications({
        schoolId: auth.school.id,
        recipientProfileIds: [created.instructorProfileId],
        title: 'Evaluación registrada bajo tu perfil',
        message: `Se registró la evaluación ${created.templateName} para ${created.studentFullName} (${created.evaluation.overallScore}/10).`,
        category: 'evaluations',
        actionUrl: '/evaluaciones',
      });
    }

    res.status(201).json({ evaluation: created.evaluation });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/evaluations failed:', error);
    res.status(500).json({ error: 'No se pudo registrar la evaluación.' });
  }
});

// REPORTS
router.get('/reports/summary', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const schoolId = auth.school.id;
    const fromStr = String(req.query.from || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
    const toStr = String(req.query.to || new Date().toISOString().slice(0, 10));
    if (!isValidDateStr(fromStr) || !isValidDateStr(toStr)) {
      return res.status(400).json({ error: 'Formato de fecha inválido. Usa YYYY-MM-DD.' });
    }
    const fromDate = new Date(`${fromStr}T00:00:00`);
    const toDate = new Date(`${toStr}T23:59:59`);

    const studentsReport = await db
      .select({
        id: students.id,
        name: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        level: students.level,
        status: students.status,
        enrolledAt: students.enrolledAt,
      })
      .from(students)
      .where(eq(students.schoolId, schoolId))
      .orderBy(students.firstName);

    const lessonsInRange = await db
      .select({
        id: lessons.id,
        title: lessons.title,
        startAt: lessons.startAt,
        capacity: lessons.capacity,
        status: lessons.status,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
      })
      .from(lessons)
      .innerJoin(instructors, eq(lessons.instructorId, instructors.id))
      .where(and(eq(lessons.schoolId, schoolId), gte(lessons.startAt, fromDate), lte(lessons.startAt, toDate)));

    const bookingsInRange = await db
      .select({
        lessonId: bookings.lessonId,
        status: bookings.status,
      })
      .from(bookings)
      .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
      .where(and(eq(lessons.schoolId, schoolId), gte(lessons.startAt, fromDate), lte(lessons.startAt, toDate)));

    const instructorLoad = await db
      .select({
        instructorId: instructors.id,
        instructorName: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
        lessonsCount: sql<number>`count(${lessons.id})::int`,
        totalMinutes: sql<number>`coalesce(sum(${lessons.durationMin}), 0)::int`,
      })
      .from(instructors)
      .leftJoin(
        lessons,
        and(
          eq(lessons.instructorId, instructors.id),
          gte(lessons.startAt, fromDate),
          lte(lessons.startAt, toDate),
          sql`${lessons.status} != 'cancelled'`
        )
      )
      .where(eq(instructors.schoolId, schoolId))
      .groupBy(instructors.id, instructors.firstName, instructors.lastName);

    const horseUtilization = await db
      .select({
        horseId: horses.id,
        horseName: horses.name,
        breed: horses.breed,
        status: horses.status,
        totalMinutes: sql<number>`coalesce(sum(${horseActivity.durationMinutes}), 0)::int`,
        sessionsCount: sql<number>`count(${horseActivity.id})::int`,
      })
      .from(horses)
      .leftJoin(
        horseActivity,
        and(
          eq(horseActivity.horseId, horses.id),
          gte(horseActivity.activityDate, fromStr),
          lte(horseActivity.activityDate, toStr)
        )
      )
      .where(eq(horses.schoolId, schoolId))
      .groupBy(horses.id, horses.name, horses.breed, horses.status);

    const paymentsReport = await db
      .select({
        id: payments.id,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        concept: payments.concept,
        paymentDate: payments.paymentDate,
        paymentMethod: payments.paymentMethod,
        amountCents: payments.amountCents,
        status: payments.status,
      })
      .from(payments)
      .innerJoin(students, eq(payments.studentId, students.id))
      .where(
        and(
          eq(payments.schoolId, schoolId),
          gte(payments.paymentDate, fromStr),
          lte(payments.paymentDate, toStr)
        )
      )
      .orderBy(desc(payments.paymentDate));

    const packagesReport = await db
      .select({
        id: studentPackages.id,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        planName: plans.name,
        totalSessions: studentPackages.totalSessions,
        usedSessions: studentPackages.usedSessions,
        remainingSessions: studentPackages.remainingSessions,
        expiresAt: studentPackages.expiresAt,
        status: studentPackages.status,
      })
      .from(studentPackages)
      .innerJoin(students, eq(studentPackages.studentId, students.id))
      .innerJoin(plans, eq(studentPackages.planId, plans.id))
      .where(eq(studentPackages.schoolId, schoolId))
      .orderBy(studentPackages.expiresAt);

    const attendanceCounts = await db
      .select({
        status: attendance.status,
        count: sql<number>`count(*)::int`,
      })
      .from(attendance)
      .where(eq(attendance.schoolId, schoolId))
      .groupBy(attendance.status);

    const totalCapacity = lessonsInRange.reduce((acc, l) => acc + l.capacity, 0);
    const confirmedBookings = bookingsInRange.filter((b) => b.status === 'confirmed').length;
    const occupancyRate = totalCapacity > 0 ? Math.round((confirmedBookings / totalCapacity) * 100) : 0;

    res.json({
      range: { from: fromStr, to: toStr },
      summary: {
        totalStudents: studentsReport.length,
        totalLessons: lessonsInRange.length,
        occupancyRate,
        paidRevenueCents: paymentsReport
          .filter((p) => p.status === 'paid')
          .reduce((acc, p) => acc + p.amountCents, 0),
        pendingCents: paymentsReport
          .filter((p) => p.status === 'pending' || p.status === 'overdue')
          .reduce((acc, p) => acc + p.amountCents, 0),
      },
      studentsReport,
      instructorLoad,
      horseUtilization,
      paymentsReport,
      packagesReport,
      attendanceCounts,
    });
  } catch (error) {
    console.error('GET /api/reports/summary failed:', error);
    res.status(500).json({ error: 'No se pudo generar el informe.' });
  }
});

export default router;
