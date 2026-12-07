import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  packageTransactions,
  paymentReceipts,
  payments,
  plans,
  schoolSettings,
  schoolUsers,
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
  getStudentAndGuardianProfileIds,
} from '../services/pushNotifications.ts';

const PAYMENT_METHOD_ENUM = z.enum([
  'nequi',
  'bancolombia',
  'breb',
  'transfer',
  'card',
  'pse',
  'cash',
  'other',
]);

const PAYMENT_METHOD_NAMES: Record<string, string> = {
  nequi: 'Nequi',
  bancolombia: 'Bancolombia',
  breb: 'Llave Bre-B',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  pse: 'PSE',
  cash: 'Efectivo',
  other: 'Otro',
};

const router = Router();

// PLANS
router.get('/plans', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(plans)
      .where(eq(plans.schoolId, req.auth!.school.id))
      .orderBy(plans.lessonCount);
    res.json({ plans: rows });
  } catch (error) {
    console.error('GET /api/plans failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los planes.' });
  }
});

router.post('/plans', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().min(2).max(100),
        description: z.string().max(400).optional().nullable(),
        priceCents: z.coerce.number().int().min(0),
        lessonCount: z.coerce.number().int().min(1).max(200),
        validityDays: z.coerce.number().int().min(7).max(365),
        modality: z.string().min(2).max(40).default('mixto'),
        conditions: z.string().max(500).optional().nullable(),
        colorTheme: z.enum(['ivory', 'forest', 'gold', 'terracotta']).optional().nullable(),
        highlightLabel: z.string().max(40).optional().nullable(),
        active: z.boolean().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de plan inválidos.' });
    }

    const [created] = await db
      .insert(plans)
      .values({
        schoolId: req.auth!.school.id,
        ...parsed.data,
      })
      .returning();

    await recordAuditLog(req, 'CREATE_PLAN', 'plans', created.id, { name: created.name });
    res.status(201).json({ plan: created });
  } catch (error) {
    console.error('POST /api/plans failed:', error);
    res.status(500).json({ error: 'No se pudo crear el plan.' });
  }
});

router.patch('/plans/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de plan inválido.' });
    }
    const parsed = z
      .object({
        name: z.string().min(2).max(100).optional(),
        description: z.string().max(400).optional().nullable(),
        priceCents: z.coerce.number().int().min(0).optional(),
        lessonCount: z.coerce.number().int().min(1).max(200).optional(),
        validityDays: z.coerce.number().int().min(7).max(365).optional(),
        modality: z.string().min(2).max(40).optional(),
        conditions: z.string().max(500).optional().nullable(),
        colorTheme: z.enum(['ivory', 'forest', 'gold', 'terracotta']).optional().nullable(),
        highlightLabel: z.string().max(40).optional().nullable(),
        active: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return res.status(400).json({ error: 'Datos de actualización inválidos.' });
    }

    const [updated] = await db
      .update(plans)
      .set(parsed.data)
      .where(and(eq(plans.id, id), eq(plans.schoolId, req.auth!.school.id)))
      .returning();
    if (!updated) {
      return res.status(404).json({ error: 'Plan no encontrado.' });
    }
    await recordAuditLog(req, 'UPDATE_PLAN', 'plans', id, parsed.data);
    res.json({ plan: updated });
  } catch (error) {
    console.error('PATCH /api/plans/:id failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el plan.' });
  }
});

// STUDENT PACKAGES & AUDITABLE MOVEMENTS
router.get('/packages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    if (scope.studentIds !== null && scope.studentIds.length === 0) {
      return res.json({ packages: [] });
    }

    const rows = await db
      .select({
        id: studentPackages.id,
        studentId: studentPackages.studentId,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        planId: studentPackages.planId,
        planName: plans.name,
        planPriceCents: plans.priceCents,
        planColorTheme: plans.colorTheme,
        totalSessions: studentPackages.totalSessions,
        usedSessions: studentPackages.usedSessions,
        remainingSessions: studentPackages.remainingSessions,
        purchasedAt: studentPackages.purchasedAt,
        expiresAt: studentPackages.expiresAt,
        status: studentPackages.status,
      })
      .from(studentPackages)
      .innerJoin(students, eq(studentPackages.studentId, students.id))
      .innerJoin(plans, eq(studentPackages.planId, plans.id))
      .where(
        and(
          eq(studentPackages.schoolId, auth.school.id),
          scope.studentIds !== null ? inArray(studentPackages.studentId, scope.studentIds) : undefined
        )
      )
      .orderBy(desc(studentPackages.createdAt));

    res.json({ packages: rows });
  } catch (error) {
    console.error('GET /api/packages failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los paquetes.' });
  }
});

router.post('/packages', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        studentId: z.coerce.number().int().positive(),
        planId: z.coerce.number().int().positive(),
        purchasedAt: z.string().optional(),
        idempotencyKey: z.string().min(6).max(120).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Asignación de paquete inválida.' });
    }

    const auth = req.auth!;
    const { studentId, planId, purchasedAt, idempotencyKey } = parsed.data;

    const created = await db.transaction(async (tx) => {
      const [[student], [plan]] = await Promise.all([
        tx
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.id, studentId), eq(students.schoolId, auth.school.id)))
          .limit(1),
        tx
          .select()
          .from(plans)
          .where(and(eq(plans.id, planId), eq(plans.schoolId, auth.school.id)))
          .limit(1),
      ]);

      if (!student) {
        throw Object.assign(new Error('Estudiante no encontrado.'), { statusCode: 404 });
      }
      if (!plan) {
        throw Object.assign(new Error('Plan no encontrado.'), { statusCode: 404 });
      }

      const startDate = purchasedAt ? new Date(purchasedAt) : new Date();
      const expiryDate = new Date(startDate);
      expiryDate.setDate(startDate.getDate() + plan.validityDays);

      const [pkg] = await tx
        .insert(studentPackages)
        .values({
          schoolId: auth.school.id,
          studentId,
          planId,
          totalSessions: plan.lessonCount,
          usedSessions: 0,
          remainingSessions: plan.lessonCount,
          purchasedAt: startDate.toISOString().slice(0, 10),
          expiresAt: expiryDate.toISOString().slice(0, 10),
          status: 'active',
        })
        .returning();

      await tx.insert(packageTransactions).values({
        schoolId: auth.school.id,
        studentPackageId: pkg.id,
        transactionType: 'purchase',
        sessionsDelta: plan.lessonCount,
        balanceAfter: plan.lessonCount,
        reason: `Asignación inicial del plan: ${plan.name}`,
        createdByProfileId: auth.profile.id,
        idempotencyKey: idempotencyKey || `pkg-init-${pkg.id}`,
      });

      return pkg;
    });

    await recordAuditLog(req, 'ASSIGN_PACKAGE', 'student_packages', created.id, {
      studentId,
      planId,
    });

    res.status(201).json({ package: created });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/packages failed:', error);
    res.status(500).json({ error: 'No se pudo asignar el paquete.' });
  }
});

router.post('/packages/purchase', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.membership.role === 'instructor') {
      return res.status(403).json({
        error: 'Los instructores no tienen acceso a compras de paquetes.',
      });
    }

    const parsed = z
      .object({
        studentId: z.coerce.number().int().positive(),
        planId: z.coerce.number().int().positive(),
        paymentMethod: PAYMENT_METHOD_ENUM.default('nequi'),
        paymentStatus: z.enum(['paid', 'pending']).optional(),
        referenceCode: z.string().max(100).optional().nullable(),
        proofUrl: optionalSafeImageUrlSchema,
        proofNotes: z.string().max(300).optional().nullable(),
        idempotencyKey: z.string().min(6).max(120).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de compra o comprobante inválidos.' });
    }

    const scope = await getScopedAccessIds(auth);
    const {
      studentId,
      planId,
      paymentMethod,
      paymentStatus,
      referenceCode,
      proofUrl,
      proofNotes,
      idempotencyKey,
    } = parsed.data;

    if (!scope.isAdmin) {
      if (!scope.studentIds || !scope.studentIds.includes(studentId)) {
        return res.status(403).json({
          error: 'No tienes permisos para comprar paquetes para este estudiante.',
        });
      }
      if (
        ['nequi', 'bancolombia', 'breb', 'transfer'].includes(paymentMethod) &&
        !referenceCode?.trim() &&
        !proofUrl?.trim()
      ) {
        return res.status(400).json({
          error: 'Adjunta el comprobante o ingresa el número de referencia de tu pago.',
        });
      }
    }

    // Only administrators can immediately mark a direct purchase as verified/paid
    const effectivePaymentStatus: 'paid' | 'pending' = scope.isAdmin
      ? paymentStatus || 'paid'
      : 'pending';
    const initialPackageStatus =
      effectivePaymentStatus === 'paid' ? 'active' : 'pending_payment';

    const result = await db.transaction(async (tx) => {
      if (idempotencyKey) {
        const [dupPayment] = await tx
          .select()
          .from(payments)
          .where(and(eq(payments.idempotencyKey, idempotencyKey), eq(payments.schoolId, auth.school.id)))
          .limit(1);
        if (dupPayment) {
          throw Object.assign(new Error('Esta compra ya fue procesada anteriormente.'), {
            statusCode: 409,
          });
        }
      }

      const [[student], [plan], [settingsRow]] = await Promise.all([
        tx
          .select({
            id: students.id,
            firstName: students.firstName,
            lastName: students.lastName,
          })
          .from(students)
          .where(and(eq(students.id, studentId), eq(students.schoolId, auth.school.id)))
          .limit(1),
        tx
          .select()
          .from(plans)
          .where(and(eq(plans.id, planId), eq(plans.schoolId, auth.school.id)))
          .limit(1),
        tx
          .select({ currency: schoolSettings.currency })
          .from(schoolSettings)
          .where(eq(schoolSettings.schoolId, auth.school.id))
          .limit(1),
      ]);

      if (!student) {
        throw Object.assign(new Error('Estudiante no encontrado.'), { statusCode: 404 });
      }
      if (!plan || !plan.active) {
        throw Object.assign(new Error('El plan seleccionado no está disponible.'), { statusCode: 404 });
      }

      const startDate = new Date();
      const expiryDate = new Date(startDate);
      expiryDate.setDate(startDate.getDate() + plan.validityDays);
      const todayIso = startDate.toISOString().slice(0, 10);
      const dueIso = new Date(startDate.getTime() + 3 * 86400000).toISOString().slice(0, 10);

      const [pkg] = await tx
        .insert(studentPackages)
        .values({
          schoolId: auth.school.id,
          studentId,
          planId,
          totalSessions: plan.lessonCount,
          usedSessions: 0,
          remainingSessions: plan.lessonCount,
          purchasedAt: todayIso,
          expiresAt: expiryDate.toISOString().slice(0, 10),
          status: initialPackageStatus,
        })
        .returning();

      await tx.insert(packageTransactions).values({
        schoolId: auth.school.id,
        studentPackageId: pkg.id,
        transactionType: 'purchase',
        sessionsDelta: plan.lessonCount,
        balanceAfter: plan.lessonCount,
        reason:
          effectivePaymentStatus === 'paid'
            ? `Compra directa del plan: ${plan.name}`
            : `Solicitud de compra (${PAYMENT_METHOD_NAMES[paymentMethod] || paymentMethod}) pendiente de verificación: ${plan.name}`,
        createdByProfileId: auth.profile.id,
        idempotencyKey: idempotencyKey ? `${idempotencyKey}-pkg` : `pkg-buy-${pkg.id}`,
      });

      const [payment] = await tx
        .insert(payments)
        .values({
          schoolId: auth.school.id,
          studentId,
          studentPackageId: pkg.id,
          amountCents: plan.priceCents,
          currency: settingsRow?.currency || 'COP',
          paymentDate: todayIso,
          dueDate: effectivePaymentStatus === 'pending' ? dueIso : null,
          paymentMethod,
          concept: `Compra de plan: ${plan.name} (${plan.lessonCount} sesiones)`,
          status: effectivePaymentStatus,
          referenceCode: referenceCode?.trim() || null,
          proofUrl: proofUrl?.trim() || null,
          proofNotes: proofNotes?.trim() || null,
          idempotencyKey: idempotencyKey || null,
          recordedByProfileId: auth.profile.id,
        })
        .returning();

      let receipt = null;
      if (effectivePaymentStatus === 'paid') {
        const year = startDate.getFullYear();
        const receiptNumber = `REC-${year}-${String(payment.id).padStart(5, '0')}`;
        const [rec] = await tx
          .insert(paymentReceipts)
          .values({
            paymentId: payment.id,
            receiptNumber,
            notes: `Compra directa de ${plan.name}`,
          })
          .returning();
        receipt = rec;
      }

      return {
        pkg,
        payment,
        receipt,
        plan,
        studentName: `${student.firstName} ${student.lastName}`,
      };
    });

    await recordAuditLog(req, 'DIRECT_PURCHASE_PACKAGE', 'student_packages', result.pkg.id, {
      studentId,
      planId,
      paymentId: result.payment.id,
      paymentMethod,
      paymentStatus: effectivePaymentStatus,
      amountCents: result.plan.priceCents,
      hasProof: Boolean(proofUrl?.trim()),
    });

    if (scope.isAdmin && effectivePaymentStatus === 'paid') {
      const targetProfiles = await getStudentAndGuardianProfileIds([studentId]);
      if (targetProfiles.length > 0) {
        await dispatchUserNotifications({
          schoolId: auth.school.id,
          recipientProfileIds: targetProfiles,
          title: 'Nuevo paquete activado',
          message: `${result.plan.name} (${result.plan.lessonCount} sesiones) activado para ${result.studentName}.`,
          category: 'payments',
          actionUrl: '/paquetes',
        });
      }
    } else if (!scope.isAdmin) {
      const adminRows = await db
        .select({ profileId: schoolUsers.profileId })
        .from(schoolUsers)
        .where(
          and(
            eq(schoolUsers.schoolId, auth.school.id),
            eq(schoolUsers.status, 'active'),
            inArray(schoolUsers.role, ['owner', 'admin'])
          )
        );
      const adminProfileIds = adminRows.map((a) => a.profileId);
      if (adminProfileIds.length > 0) {
        await dispatchUserNotifications({
          schoolId: auth.school.id,
          recipientProfileIds: adminProfileIds,
          title: 'Comprobante de pago recibido',
          message: `${result.studentName} envió pago por ${result.plan.name} (${PAYMENT_METHOD_NAMES[paymentMethod] || paymentMethod}). Verifícalo en Pagos para activar sus clases.`,
          category: 'payments',
          actionUrl: '/pagos',
        });
      }
    }

    res.status(201).json({
      package: result.pkg,
      payment: result.payment,
      receipt: result.receipt,
      paymentStatus: effectivePaymentStatus,
    });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/packages/purchase failed:', error);
    res.status(500).json({ error: 'No se pudo completar la compra directa del paquete.' });
  }
});

router.get('/packages/:id/transactions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const packageId = parseId(req.params.id);
    if (!packageId) {
      return res.status(400).json({ error: 'Identificador de paquete inválido.' });
    }
    const auth = req.auth!;
    const scope = await getScopedAccessIds(auth);

    const [pkg] = await db
      .select()
      .from(studentPackages)
      .where(and(eq(studentPackages.id, packageId), eq(studentPackages.schoolId, auth.school.id)))
      .limit(1);

    if (!pkg) {
      return res.status(404).json({ error: 'Paquete no encontrado.' });
    }
    if (scope.studentIds !== null && !scope.studentIds.includes(pkg.studentId)) {
      return res.status(403).json({ error: 'No autorizado.' });
    }

    const txs = await db
      .select()
      .from(packageTransactions)
      .where(eq(packageTransactions.studentPackageId, packageId))
      .orderBy(desc(packageTransactions.createdAt));

    res.json({ transactions: txs });
  } catch (error) {
    console.error('GET package transactions failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial de movimientos.' });
  }
});

router.post('/packages/:id/adjust', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const packageId = parseId(req.params.id);
    if (!packageId) {
      return res.status(400).json({ error: 'Identificador de paquete inválido.' });
    }
    const parsed = z
      .object({
        sessionsDelta: z.coerce.number().int().refine((n) => n !== 0, 'El ajuste debe ser distinto de cero'),
        reason: z.string().min(4).max(300),
        idempotencyKey: z.string().min(6).max(120).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Ajuste inválido.' });
    }

    const auth = req.auth!;
    const { sessionsDelta, reason, idempotencyKey } = parsed.data;

    const updated = await db.transaction(async (tx) => {
      if (idempotencyKey) {
        const [dup] = await tx
          .select()
          .from(packageTransactions)
          .where(eq(packageTransactions.idempotencyKey, idempotencyKey))
          .limit(1);
        if (dup) {
          throw Object.assign(new Error('Operación ya procesada anteriormente.'), { statusCode: 409 });
        }
      }

      const [pkg] = await tx
        .select()
        .from(studentPackages)
        .where(and(eq(studentPackages.id, packageId), eq(studentPackages.schoolId, auth.school.id)))
        .limit(1);

      if (!pkg) {
        throw Object.assign(new Error('Paquete no encontrado.'), { statusCode: 404 });
      }
      if (pkg.status === 'pending_payment') {
        throw Object.assign(
          new Error('El paquete aún está pendiente de verificación de pago.'),
          { statusCode: 409 }
        );
      }

      const nextRemaining = pkg.remainingSessions + sessionsDelta;
      if (nextRemaining < 0) {
        throw Object.assign(
          new Error('El ajuste produciría un saldo negativo inconsistente.'),
          { statusCode: 409 }
        );
      }

      const nextTotal =
        sessionsDelta > 0 ? pkg.totalSessions + sessionsDelta : pkg.totalSessions;
      const nextUsed =
        sessionsDelta < 0 ? pkg.usedSessions + Math.abs(sessionsDelta) : pkg.usedSessions;

      const [saved] = await tx
        .update(studentPackages)
        .set({
          totalSessions: nextTotal,
          usedSessions: nextUsed,
          remainingSessions: nextRemaining,
          status: nextRemaining === 0 ? 'exhausted' : 'active',
        })
        .where(eq(studentPackages.id, packageId))
        .returning();

      await tx.insert(packageTransactions).values({
        schoolId: auth.school.id,
        studentPackageId: packageId,
        transactionType: 'adjustment',
        sessionsDelta,
        balanceAfter: nextRemaining,
        reason,
        createdByProfileId: auth.profile.id,
        idempotencyKey: idempotencyKey || null,
      });

      return saved;
    });

    await recordAuditLog(req, 'ADJUST_PACKAGE', 'student_packages', packageId, {
      sessionsDelta,
      reason,
    });

    res.json({ package: updated });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/packages/:id/adjust failed:', error);
    res.status(500).json({ error: 'No se pudo ajustar el paquete.' });
  }
});

// PAYMENTS & RECEIPTS
router.get('/payments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.membership.role === 'instructor') {
      return res.status(403).json({ error: 'Los instructores no tienen acceso a la gestión financiera.' });
    }

    const scope = await getScopedAccessIds(auth);
    if (scope.studentIds !== null && scope.studentIds.length === 0) {
      return res.json({ payments: [] });
    }

    const rows = await db
      .select({
        id: payments.id,
        studentId: payments.studentId,
        studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
        studentPackageId: payments.studentPackageId,
        packageStatus: studentPackages.status,
        amountCents: payments.amountCents,
        currency: payments.currency,
        paymentDate: payments.paymentDate,
        dueDate: payments.dueDate,
        paymentMethod: payments.paymentMethod,
        concept: payments.concept,
        status: payments.status,
        referenceCode: payments.referenceCode,
        proofUrl: payments.proofUrl,
        proofNotes: payments.proofNotes,
        receiptNumber: paymentReceipts.receiptNumber,
        issuedAt: paymentReceipts.issuedAt,
      })
      .from(payments)
      .innerJoin(students, eq(payments.studentId, students.id))
      .leftJoin(studentPackages, eq(payments.studentPackageId, studentPackages.id))
      .leftJoin(paymentReceipts, eq(paymentReceipts.paymentId, payments.id))
      .where(
        and(
          eq(payments.schoolId, auth.school.id),
          scope.studentIds !== null ? inArray(payments.studentId, scope.studentIds) : undefined
        )
      )
      .orderBy(desc(payments.createdAt));

    res.json({ payments: rows });
  } catch (error) {
    console.error('GET /api/payments failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los pagos.' });
  }
});

router.post('/payments', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        studentId: z.coerce.number().int().positive(),
        studentPackageId: z.coerce.number().int().positive().optional().nullable(),
        amountCents: z.coerce.number().int().positive(),
        paymentDate: z.string().min(8),
        dueDate: z.string().optional().nullable(),
        paymentMethod: PAYMENT_METHOD_ENUM,
        concept: z.string().min(3).max(200),
        status: z.enum(['paid', 'pending', 'overdue']).default('paid'),
        referenceCode: z.string().max(100).optional().nullable(),
        proofUrl: optionalSafeImageUrlSchema,
        proofNotes: z.string().max(300).optional().nullable(),
        idempotencyKey: z.string().min(6).max(120).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de pago inválidos.' });
    }

    const auth = req.auth!;
    const data = parsed.data;

    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.idempotencyKey, data.idempotencyKey), eq(payments.schoolId, auth.school.id)))
        .limit(1);
      if (existing) {
        return res.status(200).json({ payment: existing, deduplicated: true });
      }
    }

    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, data.studentId), eq(students.schoolId, auth.school.id)))
      .limit(1);

    if (!student) {
      return res.status(404).json({ error: 'Estudiante no encontrado.' });
    }

    if (data.studentPackageId) {
      const [pkg] = await db
        .select({ id: studentPackages.id })
        .from(studentPackages)
        .where(
          and(
            eq(studentPackages.id, data.studentPackageId),
            eq(studentPackages.studentId, data.studentId),
            eq(studentPackages.schoolId, auth.school.id)
          )
        )
        .limit(1);
      if (!pkg) {
        return res.status(404).json({ error: 'Paquete no válido para este estudiante.' });
      }
    }

    const created = await db.transaction(async (tx) => {
      const [payment] = await tx
        .insert(payments)
        .values({
          schoolId: auth.school.id,
          studentId: data.studentId,
          studentPackageId: data.studentPackageId || null,
          amountCents: data.amountCents,
          currency: 'COP',
          paymentDate: data.paymentDate,
          dueDate: data.dueDate || null,
          paymentMethod: data.paymentMethod,
          concept: data.concept,
          status: data.status,
          referenceCode: data.referenceCode || null,
          proofUrl: data.proofUrl?.trim() || null,
          proofNotes: data.proofNotes?.trim() || null,
          idempotencyKey: data.idempotencyKey || null,
          recordedByProfileId: auth.profile.id,
        })
        .returning();

      let receipt = null;
      if (data.status === 'paid') {
        const year = new Date().getFullYear();
        const receiptNumber = `REC-${year}-${String(payment.id).padStart(5, '0')}`;
        const [rec] = await tx
          .insert(paymentReceipts)
          .values({
            paymentId: payment.id,
            receiptNumber,
            notes: data.concept,
          })
          .returning();
        receipt = rec;
      }

      return { payment, receipt };
    });

    await recordAuditLog(req, 'RECORD_PAYMENT', 'payments', created.payment.id, {
      amountCents: data.amountCents,
      status: data.status,
      concept: data.concept,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('POST /api/payments failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el pago.' });
  }
});

router.patch('/payments/:id/status', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de pago inválido.' });
    }
    const parsed = z
      .object({
        status: z.enum(['paid', 'pending', 'overdue', 'void']),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Estado inválido.' });
    }

    const updated = await db.transaction(async (tx) => {
      const [payment] = await tx
        .update(payments)
        .set({ status: parsed.data.status })
        .where(and(eq(payments.id, id), eq(payments.schoolId, req.auth!.school.id)))
        .returning();

      if (!payment) return null;

      let activatedPackage = false;

      if (parsed.data.status === 'paid') {
        const [existingRec] = await tx
          .select()
          .from(paymentReceipts)
          .where(eq(paymentReceipts.paymentId, id))
          .limit(1);

        if (!existingRec) {
          const year = new Date().getFullYear();
          await tx.insert(paymentReceipts).values({
            paymentId: id,
            receiptNumber: `REC-${year}-${String(id).padStart(5, '0')}`,
            notes: payment.concept,
          });
        }

        if (payment.studentPackageId) {
          const [pkg] = await tx
            .select()
            .from(studentPackages)
            .where(
              and(
                eq(studentPackages.id, payment.studentPackageId),
                eq(studentPackages.schoolId, req.auth!.school.id)
              )
            )
            .limit(1);

          if (pkg && pkg.status === 'pending_payment') {
            const [planRow] = await tx
              .select({ validityDays: plans.validityDays })
              .from(plans)
              .where(eq(plans.id, pkg.planId))
              .limit(1);
            const now = new Date();
            const expiryDate = new Date(now);
            expiryDate.setDate(now.getDate() + (planRow?.validityDays ?? 30));

            await tx
              .update(studentPackages)
              .set({
                status: 'active',
                purchasedAt: now.toISOString().slice(0, 10),
                expiresAt: expiryDate.toISOString().slice(0, 10),
              })
              .where(eq(studentPackages.id, pkg.id));
            activatedPackage = true;
          }
        }
      } else if (parsed.data.status === 'void' && payment.studentPackageId) {
        await tx
          .update(studentPackages)
          .set({ status: 'cancelled' })
          .where(
            and(
              eq(studentPackages.id, payment.studentPackageId),
              eq(studentPackages.schoolId, req.auth!.school.id),
              eq(studentPackages.status, 'pending_payment')
            )
          );
      }

      return { payment, activatedPackage };
    });

    if (!updated) {
      return res.status(404).json({ error: 'Pago no encontrado.' });
    }

    if (updated.activatedPackage) {
      const targetProfiles = await getStudentAndGuardianProfileIds([updated.payment.studentId]);
      if (targetProfiles.length > 0) {
        await dispatchUserNotifications({
          schoolId: req.auth!.school.id,
          recipientProfileIds: targetProfiles,
          title: 'Pago verificado · Paquete activado',
          message: `Tu pago por ${updated.payment.concept} fue verificado. Ya puedes agendar tus clases.`,
          category: 'payments',
          actionUrl: '/paquetes',
        });
      }
    } else if (parsed.data.status === 'void' && updated.payment.studentPackageId) {
      const targetProfiles = await getStudentAndGuardianProfileIds([updated.payment.studentId]);
      if (targetProfiles.length > 0) {
        await dispatchUserNotifications({
          schoolId: req.auth!.school.id,
          recipientProfileIds: targetProfiles,
          title: 'Comprobante de pago rechazado',
          message: `No se pudo confirmar el pago de ${updated.payment.concept}. Verifica el comprobante o contacta a la escuela.`,
          category: 'payments',
          actionUrl: '/pagos',
        });
      }
    }

    await recordAuditLog(req, 'UPDATE_PAYMENT_STATUS', 'payments', id, {
      status: parsed.data.status,
      activatedPackage: updated.activatedPackage,
    });
    res.json({ payment: updated.payment, activatedPackage: updated.activatedPackage });
  } catch (error) {
    console.error('PATCH /api/payments/:id/status failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el estado del pago.' });
  }
});

export default router;
