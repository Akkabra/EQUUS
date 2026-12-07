import { Router } from 'express';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bookings,
  horseActivity,
  horseDocuments,
  horseHealthRecords,
  horseRestrictions,
  horses,
  lessons,
  students,
} from '../../db/schema.ts';
import {
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  optionalSafeImageUrlSchema,
  optionalSafeUrlSchema,
  parseId,
  requiredSafeUrlSchema,
} from '../utils/validation.ts';

const router = Router();

const horseSchema = z.object({
  name: z.string().min(2).max(80),
  photoUrl: optionalSafeImageUrlSchema,
  breed: z.string().min(2).max(80),
  sex: z.enum(['Yegua', 'Caballo', 'Potro', 'Castrado']),
  birthDate: z.string().optional().nullable(),
  identificationCode: z.string().min(2).max(50),
  microchip: z.string().max(60).optional().nullable(),
  coatColor: z.string().max(60).optional().nullable(),
  status: z.enum(['available', 'resting', 'medical_leave', 'retired']).default('available'),
  maxDailyHours: z.coerce.number().min(0.5).max(8).default(3),
  observations: z.string().max(1000).optional().nullable(),
});

router.get('/horses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const search = String(req.query.q || '').trim();
    const statusFilter = String(req.query.status || '').trim();

    const rows = await db
      .select()
      .from(horses)
      .where(
        and(
          eq(horses.schoolId, auth.school.id),
          statusFilter ? eq(horses.status, statusFilter) : undefined,
          search
            ? sql`${horses.name} ILIKE ${'%' + search + '%'} OR ${horses.breed} ILIKE ${'%' + search + '%'} OR ${horses.identificationCode} ILIKE ${'%' + search + '%'}`
            : undefined
        )
      )
      .orderBy(horses.name);

    res.json({ horses: rows });
  } catch (error) {
    console.error('GET /api/horses failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el listado de caballos.' });
  }
});

router.get('/horses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de caballo inválido.' });
    }
    const auth = req.auth!;

    const [horse] = await db
      .select()
      .from(horses)
      .where(and(eq(horses.id, id), eq(horses.schoolId, auth.school.id)))
      .limit(1);

    if (!horse) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    const healthRecords = await db
      .select()
      .from(horseHealthRecords)
      .where(eq(horseHealthRecords.horseId, id))
      .orderBy(desc(horseHealthRecords.recordDate));

    const restrictions = await db
      .select()
      .from(horseRestrictions)
      .where(eq(horseRestrictions.horseId, id));

    const documents = await db
      .select()
      .from(horseDocuments)
      .where(eq(horseDocuments.horseId, id))
      .orderBy(desc(horseDocuments.createdAt));

    const activities = await db
      .select()
      .from(horseActivity)
      .where(eq(horseActivity.horseId, id))
      .orderBy(desc(horseActivity.activityDate))
      .limit(30);

    const upcomingBookings = await db
      .select({
        bookingId: bookings.id,
        lessonId: lessons.id,
        lessonTitle: lessons.title,
        startAt: lessons.startAt,
        endAt: lessons.endAt,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      })
      .from(bookings)
      .innerJoin(lessons, eq(bookings.lessonId, lessons.id))
      .innerJoin(students, eq(bookings.studentId, students.id))
      .where(
        and(
          eq(bookings.horseId, id),
          eq(bookings.status, 'confirmed'),
          gte(lessons.startAt, new Date(Date.now() - 24 * 3600 * 1000))
        )
      )
      .orderBy(lessons.startAt)
      .limit(20);

    res.json({
      horse,
      healthRecords,
      restrictions,
      documents,
      activities,
      upcomingBookings,
    });
  } catch (error) {
    console.error('GET /api/horses/:id failed:', error);
    res.status(500).json({ error: 'No se pudo cargar la ficha del caballo.' });
  }
});

router.post('/horses', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = horseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de caballo inválidos.', details: parsed.error.flatten() });
    }

    const data = parsed.data;
    const [created] = await db
      .insert(horses)
      .values({
        schoolId: req.auth!.school.id,
        name: data.name,
        photoUrl: data.photoUrl || null,
        breed: data.breed,
        sex: data.sex,
        birthDate: data.birthDate || null,
        identificationCode: data.identificationCode,
        microchip: data.microchip || null,
        coatColor: data.coatColor || null,
        status: data.status,
        maxDailyHours: String(data.maxDailyHours),
        observations: data.observations || null,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_HORSE', 'horses', created.id, { name: created.name });
    res.status(201).json({ horse: created });
  } catch (error) {
    console.error('POST /api/horses failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el caballo.' });
  }
});

router.patch('/horses/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de caballo inválido.' });
    }
    const parsed = horseSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos inválidos.' });
    }

    const d = parsed.data;
    const updatePayload: Record<string, unknown> = { ...d };
    if (d.maxDailyHours !== undefined) {
      updatePayload.maxDailyHours = String(d.maxDailyHours);
    }
    if (d.birthDate !== undefined) updatePayload.birthDate = d.birthDate || null;
    if (d.photoUrl !== undefined) updatePayload.photoUrl = d.photoUrl || null;
    if (d.microchip !== undefined) updatePayload.microchip = d.microchip || null;
    if (d.coatColor !== undefined) updatePayload.coatColor = d.coatColor || null;
    if (d.observations !== undefined) updatePayload.observations = d.observations || null;

    const [updated] = await db
      .update(horses)
      .set(updatePayload)
      .where(and(eq(horses.id, id), eq(horses.schoolId, req.auth!.school.id)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    await recordAuditLog(req, 'UPDATE_HORSE', 'horses', id, parsed.data);
    res.json({ horse: updated });
  } catch (error) {
    console.error('PATCH /api/horses/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el caballo.' });
  }
});

// Administrative Health Records (No veterinary diagnosis role)
router.post('/horses/:id/health', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const horseId = parseId(req.params.id);
    if (!horseId) {
      return res.status(400).json({ error: 'Identificador de caballo inválido.' });
    }
    const parsed = z
      .object({
        recordType: z.enum(['vaccination', 'deworming', 'treatment', 'consultation', 'farrier']),
        title: z.string().min(2).max(120),
        recordDate: z.string().min(8),
        nextDueDate: z.string().optional().nullable(),
        providerName: z.string().max(120).optional().nullable(),
        notes: z.string().max(1000).optional().nullable(),
        documentUrl: optionalSafeUrlSchema,
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Registro sanitario administrativo inválido.' });
    }

    const [horse] = await db
      .select({ id: horses.id })
      .from(horses)
      .where(and(eq(horses.id, horseId), eq(horses.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!horse) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    const [created] = await db
      .insert(horseHealthRecords)
      .values({
        horseId,
        recordType: parsed.data.recordType,
        title: parsed.data.title,
        recordDate: parsed.data.recordDate,
        nextDueDate: parsed.data.nextDueDate || null,
        providerName: parsed.data.providerName || null,
        notes: parsed.data.notes || null,
        documentUrl: parsed.data.documentUrl || null,
      })
      .returning();

    await recordAuditLog(req, 'ADD_HORSE_HEALTH_RECORD', 'horse_health_records', created.id, {
      horseId,
      recordType: parsed.data.recordType,
    });

    res.status(201).json({ healthRecord: created });
  } catch (error) {
    console.error('POST /api/horses/:id/health failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el antecedente sanitario.' });
  }
});

router.post('/horses/:id/restrictions', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const horseId = parseId(req.params.id);
    if (!horseId) {
      return res.status(400).json({ error: 'Identificador de caballo inválido.' });
    }
    const parsed = z
      .object({
        restrictionType: z.string().min(2).max(80),
        description: z.string().min(2).max(300),
        maxRiderWeightKg: z.coerce.number().int().positive().optional().nullable(),
        minRiderLevel: z.string().max(50).optional().nullable(),
        active: z.boolean().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Restricción inválida.' });
    }

    const [horse] = await db
      .select({ id: horses.id })
      .from(horses)
      .where(and(eq(horses.id, horseId), eq(horses.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!horse) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    const [created] = await db
      .insert(horseRestrictions)
      .values({
        horseId,
        restrictionType: parsed.data.restrictionType,
        description: parsed.data.description,
        maxRiderWeightKg: parsed.data.maxRiderWeightKg || null,
        minRiderLevel: parsed.data.minRiderLevel || null,
        active: parsed.data.active,
      })
      .returning();

    await recordAuditLog(req, 'ADD_HORSE_RESTRICTION', 'horse_restrictions', created.id, { horseId });
    res.status(201).json({ restriction: created });
  } catch (error) {
    console.error('POST /api/horses/:id/restrictions failed:', error);
    res.status(500).json({ error: 'No se pudo agregar la restricción.' });
  }
});

router.patch('/horses/:horseId/restrictions/:restrictionId', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const horseId = parseId(req.params.horseId);
    const restrictionId = parseId(req.params.restrictionId);
    if (!horseId || !restrictionId) {
      return res.status(400).json({ error: 'Identificador inválido.' });
    }
    const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Estado de restricción inválido.' });
    }
    const active = parsed.data.active;

    const [horse] = await db
      .select({ id: horses.id })
      .from(horses)
      .where(and(eq(horses.id, horseId), eq(horses.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!horse) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    const [updated] = await db
      .update(horseRestrictions)
      .set({ active })
      .where(and(eq(horseRestrictions.id, restrictionId), eq(horseRestrictions.horseId, horseId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Restricción no encontrada.' });
    }

    res.json({ restriction: updated });
  } catch (error) {
    console.error('PATCH restriction failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la restricción.' });
  }
});

router.post('/horses/:id/documents', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const horseId = parseId(req.params.id);
    if (!horseId) {
      return res.status(400).json({ error: 'Identificador de caballo inválido.' });
    }
    const parsed = z
      .object({
        title: z.string().min(2).max(120),
        docType: z.string().min(2).max(60),
        fileUrl: requiredSafeUrlSchema,
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Documento inválido. Verifica el título y la URL.' });
    }

    const [horse] = await db
      .select({ id: horses.id })
      .from(horses)
      .where(and(eq(horses.id, horseId), eq(horses.schoolId, req.auth!.school.id)))
      .limit(1);

    if (!horse) {
      return res.status(404).json({ error: 'Caballo no encontrado.' });
    }

    const [created] = await db
      .insert(horseDocuments)
      .values({
        horseId,
        title: parsed.data.title,
        docType: parsed.data.docType,
        fileUrl: parsed.data.fileUrl,
        uploadedByProfileId: req.auth!.profile.id,
      })
      .returning();

    res.status(201).json({ document: created });
  } catch (error) {
    console.error('POST /api/horses/:id/documents failed:', error);
    res.status(500).json({ error: 'No se pudo guardar el documento.' });
  }
});

export default router;
