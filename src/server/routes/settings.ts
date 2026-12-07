import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  guardians,
  instructors,
  notificationPreferences,
  profiles,
  rolePermissions,
  schoolSettings,
  schools,
  schoolUsers,
  students,
  subscriptions,
  userInvitations,
} from '../../db/schema.ts';
import {
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { optionalSafeImageUrlSchema, parseId } from '../utils/validation.ts';
import { seedDemoDataForSchool } from '../seedDemo.ts';

const router = Router();

router.get('/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const [school] = await db
      .select()
      .from(schools)
      .where(eq(schools.id, auth.school.id))
      .limit(1);

    const [settings] = await db
      .select()
      .from(schoolSettings)
      .where(eq(schoolSettings.schoolId, auth.school.id))
      .limit(1);

    const [subscription] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.schoolId, auth.school.id))
      .limit(1);

    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.profileId, auth.profile.id))
      .limit(1);

    res.json({ school, settings, subscription, notificationPreferences: prefs });
  } catch (error) {
    console.error('GET /api/settings failed:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración.' });
  }
});

router.patch('/settings/school', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().min(2).max(120).optional(),
        legalName: z.string().max(150).optional().nullable(),
        email: z.string().email().optional().or(z.literal('')).nullable(),
        phone: z.string().max(50).optional().nullable(),
        address: z.string().max(250).optional().nullable(),
        city: z.string().max(100).optional().nullable(),
        logoUrl: optionalSafeImageUrlSchema,
        timezone: z.string().max(80).optional(),
        currency: z.string().max(10).optional(),
        defaultLessonDurationMin: z.coerce.number().int().min(15).max(180).optional(),
        cancellationHoursNotice: z.coerce.number().int().min(0).max(168).optional(),
        allowWaitlist: z.boolean().optional(),
        cancellationPolicyText: z.string().max(1000).optional().nullable(),
        paymentMethodsJson: z.array(z.string()).optional(),
        directPaymentConfigJson: z
          .object({
            nequiNumber: z.string().max(40).optional().nullable(),
            bancolombiaAccount: z.string().max(60).optional().nullable(),
            bancolombiaAccountType: z.string().max(30).optional().nullable(),
            brebKey: z.string().max(80).optional().nullable(),
            accountHolderName: z.string().max(120).optional().nullable(),
            accountHolderDocument: z.string().max(40).optional().nullable(),
            qrImageUrl: optionalSafeImageUrlSchema,
            instructions: z.string().max(500).optional().nullable(),
          })
          .optional()
          .nullable(),
        equestrianLevelsJson: z.array(z.string()).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Configuración inválida.' });
    }

    const schoolId = req.auth!.school.id;
    const d = parsed.data;

    await db.transaction(async (tx) => {
      const schoolUpdate: Record<string, unknown> = { updatedAt: new Date() };
      if (d.name !== undefined) schoolUpdate.name = d.name;
      if (d.legalName !== undefined) schoolUpdate.legalName = d.legalName || null;
      if (d.email !== undefined) schoolUpdate.email = d.email || null;
      if (d.phone !== undefined) schoolUpdate.phone = d.phone || null;
      if (d.address !== undefined) schoolUpdate.address = d.address || null;
      if (d.city !== undefined) schoolUpdate.city = d.city || null;
      if (d.logoUrl !== undefined) schoolUpdate.logoUrl = d.logoUrl || null;

      await tx.update(schools).set(schoolUpdate).where(eq(schools.id, schoolId));

      const settingsUpdate: Record<string, unknown> = { updatedAt: new Date() };
      if (d.timezone !== undefined) settingsUpdate.timezone = d.timezone;
      if (d.currency !== undefined) settingsUpdate.currency = d.currency;
      if (d.defaultLessonDurationMin !== undefined)
        settingsUpdate.defaultLessonDurationMin = d.defaultLessonDurationMin;
      if (d.cancellationHoursNotice !== undefined)
        settingsUpdate.cancellationHoursNotice = d.cancellationHoursNotice;
      if (d.allowWaitlist !== undefined) settingsUpdate.allowWaitlist = d.allowWaitlist;
      if (d.cancellationPolicyText !== undefined)
        settingsUpdate.cancellationPolicyText = d.cancellationPolicyText;
      if (d.paymentMethodsJson !== undefined)
        settingsUpdate.paymentMethodsJson = d.paymentMethodsJson;
      if (d.directPaymentConfigJson !== undefined) {
        const cfg = d.directPaymentConfigJson;
        settingsUpdate.directPaymentConfigJson = cfg
          ? {
              nequiNumber: cfg.nequiNumber?.trim() || null,
              bancolombiaAccount: cfg.bancolombiaAccount?.trim() || null,
              bancolombiaAccountType: cfg.bancolombiaAccountType?.trim() || null,
              brebKey: cfg.brebKey?.trim() || null,
              accountHolderName: cfg.accountHolderName?.trim() || null,
              accountHolderDocument: cfg.accountHolderDocument?.trim() || null,
              qrImageUrl: cfg.qrImageUrl?.trim() || null,
              instructions: cfg.instructions?.trim() || null,
            }
          : null;
      }
      if (d.equestrianLevelsJson !== undefined)
        settingsUpdate.equestrianLevelsJson = d.equestrianLevelsJson;

      await tx
        .update(schoolSettings)
        .set(settingsUpdate)
        .where(eq(schoolSettings.schoolId, schoolId));
    });

    await recordAuditLog(req, 'UPDATE_SCHOOL_SETTINGS', 'school_settings', schoolId, {
      updatedFields: Object.keys(d),
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/settings/school failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la configuración.' });
  }
});

router.patch('/settings/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        emailEnabled: z.boolean().optional(),
        inAppEnabled: z.boolean().optional(),
        pushEnabled: z.boolean().optional(),
        lessonReminders: z.boolean().optional(),
        paymentAlerts: z.boolean().optional(),
        healthAlerts: z.boolean().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Preferencias inválidas.' });
    }

    const [updated] = await db
      .insert(notificationPreferences)
      .values({
        profileId: req.auth!.profile.id,
        ...parsed.data,
      })
      .onConflictDoUpdate({
        target: notificationPreferences.profileId,
        set: parsed.data,
      })
      .returning();

    res.json({ notificationPreferences: updated });
  } catch (error) {
    console.error('PATCH /api/settings/preferences failed:', error);
    res.status(500).json({ error: 'No se pudieron actualizar las preferencias.' });
  }
});

router.get('/settings/users', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.auth!.school.id;

    const [rawUsers, permissions, invitations, instRows, stuRows, guardRows] = await Promise.all([
      db
        .select({
          membershipId: schoolUsers.id,
          profileId: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          phone: profiles.phone,
          avatarUrl: profiles.avatarUrl,
          role: schoolUsers.role,
          status: schoolUsers.status,
          createdAt: schoolUsers.createdAt,
        })
        .from(schoolUsers)
        .innerJoin(profiles, eq(schoolUsers.profileId, profiles.id))
        .where(eq(schoolUsers.schoolId, schoolId))
        .orderBy(desc(schoolUsers.createdAt)),
      db.select().from(rolePermissions).where(eq(rolePermissions.schoolId, schoolId)),
      db
        .select()
        .from(userInvitations)
        .where(eq(userInvitations.schoolId, schoolId))
        .orderBy(desc(userInvitations.createdAt)),
      db
        .select({
          id: instructors.id,
          name: sql<string>`${instructors.firstName} || ' ' || ${instructors.lastName}`,
          email: instructors.email,
          profileId: instructors.profileId,
        })
        .from(instructors)
        .where(eq(instructors.schoolId, schoolId))
        .orderBy(instructors.firstName),
      db
        .select({
          id: students.id,
          name: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
          email: students.email,
          level: students.level,
          profileId: students.profileId,
        })
        .from(students)
        .where(eq(students.schoolId, schoolId))
        .orderBy(students.firstName),
      db
        .select({
          id: guardians.id,
          name: sql<string>`${guardians.firstName} || ' ' || ${guardians.lastName}`,
          email: guardians.email,
          profileId: guardians.profileId,
        })
        .from(guardians)
        .where(eq(guardians.schoolId, schoolId))
        .orderBy(guardians.firstName),
    ]);

    const users = rawUsers.map((u) => {
      const linkedInst = instRows.find((i) => i.profileId === u.profileId) || null;
      const linkedGuard = guardRows.find((g) => g.profileId === u.profileId) || null;
      const linkedStus = stuRows.filter((s) => s.profileId === u.profileId);
      return {
        ...u,
        linkedInstructor: linkedInst ? { id: linkedInst.id, name: linkedInst.name } : null,
        linkedGuardian: linkedGuard ? { id: linkedGuard.id, name: linkedGuard.name } : null,
        linkedStudents: linkedStus.map((s) => ({ id: s.id, name: s.name, level: s.level })),
      };
    });

    res.json({
      users,
      permissions,
      invitations,
      linkableEntities: {
        instructors: instRows,
        students: stuRows,
        guardians: guardRows,
      },
    });
  } catch (error) {
    console.error('GET /api/settings/users failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los usuarios.' });
  }
});

router.post('/settings/users', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        fullName: z.string().min(2).max(120),
        email: z.string().email(),
        phone: z.string().max(40).optional().nullable(),
        role: z.enum(['admin', 'instructor', 'student', 'guardian']),
        avatarUrl: optionalSafeImageUrlSchema,
        linkedEntityType: z.enum(['instructor', 'student', 'guardian']).optional().nullable(),
        linkedEntityId: z.coerce.number().int().positive().optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de usuario inválidos. Verifica nombre, correo e imagen.' });
    }

    const auth = req.auth!;
    const schoolId = auth.school.id;
    const normalizedEmail = parsed.data.email.trim().toLowerCase();

    if (parsed.data.role === 'admin' && auth.membership.role !== 'owner') {
      return res.status(403).json({ error: 'Solo el propietario puede registrar cuentas de administrador.' });
    }

    const entityType = parsed.data.linkedEntityType || null;
    const entityId = parsed.data.linkedEntityId || null;

    if (entityType && entityId) {
      if (entityType === 'instructor') {
        const [inst] = await db
          .select({ id: instructors.id })
          .from(instructors)
          .where(and(eq(instructors.id, entityId), eq(instructors.schoolId, schoolId)))
          .limit(1);
        if (!inst) return res.status(404).json({ error: 'Instructor no encontrado en esta escuela.' });
      } else if (entityType === 'student') {
        const [stu] = await db
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.id, entityId), eq(students.schoolId, schoolId)))
          .limit(1);
        if (!stu) return res.status(404).json({ error: 'Estudiante no encontrado en esta escuela.' });
      } else if (entityType === 'guardian') {
        const [guard] = await db
          .select({ id: guardians.id })
          .from(guardians)
          .where(and(eq(guardians.id, entityId), eq(guardians.schoolId, schoolId)))
          .limit(1);
        if (!guard) return res.status(404).json({ error: 'Acudiente no encontrado en esta escuela.' });
      }
    }

    const result = await db.transaction(async (tx) => {
      const [existingMember] = await tx
        .select({ id: schoolUsers.id })
        .from(schoolUsers)
        .innerJoin(profiles, eq(schoolUsers.profileId, profiles.id))
        .where(and(eq(schoolUsers.schoolId, schoolId), eq(profiles.email, normalizedEmail)))
        .limit(1);

      if (existingMember) {
        throw Object.assign(
          new Error('Ya existe un usuario con este correo en la escuela. Puedes editar su perfil o foto desde el directorio.'),
          { statusCode: 409 }
        );
      }

      const [existingProfile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);

      let profile: typeof profiles.$inferSelect;
      if (existingProfile) {
        const [updatedProf] = await tx
          .update(profiles)
          .set({
            fullName: parsed.data.fullName.trim(),
            phone: parsed.data.phone?.trim() || existingProfile.phone,
            avatarUrl: parsed.data.avatarUrl !== undefined ? parsed.data.avatarUrl || null : existingProfile.avatarUrl,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, existingProfile.id))
          .returning();
        profile = updatedProf;
      } else {
        const [insertedProf] = await tx
          .insert(profiles)
          .values({
            uid: `pending:${crypto.randomUUID()}`,
            email: normalizedEmail,
            fullName: parsed.data.fullName.trim(),
            phone: parsed.data.phone?.trim() || null,
            avatarUrl: parsed.data.avatarUrl || null,
          })
          .returning();
        profile = insertedProf;
      }

      await tx
        .insert(notificationPreferences)
        .values({ profileId: profile.id })
        .onConflictDoNothing();

      const [membership] = await tx
        .insert(schoolUsers)
        .values({
          schoolId,
          profileId: profile.id,
          role: parsed.data.role,
          status: 'active',
          invitedByProfileId: auth.profile.id,
        })
        .returning();

      await tx
        .update(userInvitations)
        .set({
          status: 'accepted',
          acceptedProfileId: profile.id,
          acceptedAt: new Date(),
        })
        .where(
          and(
            eq(userInvitations.schoolId, schoolId),
            eq(userInvitations.email, normalizedEmail),
            eq(userInvitations.status, 'pending')
          )
        );

      if (entityType && entityId) {
        if (entityType === 'instructor') {
          await tx
            .update(instructors)
            .set({ profileId: profile.id })
            .where(and(eq(instructors.id, entityId), eq(instructors.schoolId, schoolId)));
        } else if (entityType === 'student') {
          await tx
            .update(students)
            .set({ profileId: profile.id })
            .where(and(eq(students.id, entityId), eq(students.schoolId, schoolId)));
        } else if (entityType === 'guardian') {
          await tx
            .update(guardians)
            .set({ profileId: profile.id })
            .where(and(eq(guardians.id, entityId), eq(guardians.schoolId, schoolId)));
        }
      }

      return { profile, membership };
    });

    await recordAuditLog(req, 'CREATE_USER_ACCOUNT', 'school_users', result.membership.id, {
      email: normalizedEmail,
      role: parsed.data.role,
      linkedEntityType: entityType,
      linkedEntityId: entityId,
    });

    res.status(201).json(result);
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('POST /api/settings/users failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el usuario.' });
  }
});

router.post('/settings/users/invite', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        email: z.string().email(),
        fullName: z.string().max(120).optional().nullable(),
        role: z.enum(['admin', 'instructor', 'student', 'guardian']),
        linkedEntityType: z.enum(['instructor', 'student', 'guardian']).optional().nullable(),
        linkedEntityId: z.coerce.number().int().positive().optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de invitación inválidos. Verifica el correo electrónico.' });
    }

    const auth = req.auth!;
    const schoolId = auth.school.id;
    const normalizedEmail = parsed.data.email.trim().toLowerCase();

    if (parsed.data.role === 'admin' && auth.membership.role !== 'owner') {
      return res.status(403).json({ error: 'Solo el propietario puede invitar usuarios administradores.' });
    }

    const [existingMember] = await db
      .select({ membershipId: schoolUsers.id })
      .from(schoolUsers)
      .innerJoin(profiles, eq(schoolUsers.profileId, profiles.id))
      .where(and(eq(schoolUsers.schoolId, schoolId), eq(profiles.email, normalizedEmail)))
      .limit(1);

    if (existingMember) {
      return res.status(409).json({
        error: 'Este correo ya tiene una cuenta registrada en la escuela. Edita su rol o vinculación desde el directorio.',
      });
    }

    const entityType = parsed.data.linkedEntityType || null;
    const entityId = parsed.data.linkedEntityId || null;

    if (entityType && entityId) {
      if (entityType === 'instructor') {
        const [inst] = await db
          .select({ id: instructors.id })
          .from(instructors)
          .where(and(eq(instructors.id, entityId), eq(instructors.schoolId, schoolId)))
          .limit(1);
        if (!inst) return res.status(404).json({ error: 'Instructor no encontrado en esta escuela.' });
      } else if (entityType === 'student') {
        const [stu] = await db
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.id, entityId), eq(students.schoolId, schoolId)))
          .limit(1);
        if (!stu) return res.status(404).json({ error: 'Estudiante no encontrado en esta escuela.' });
      } else if (entityType === 'guardian') {
        const [guard] = await db
          .select({ id: guardians.id })
          .from(guardians)
          .where(and(eq(guardians.id, entityId), eq(guardians.schoolId, schoolId)))
          .limit(1);
        if (!guard) return res.status(404).json({ error: 'Acudiente no encontrado en esta escuela.' });
      }
    }

    const invitation = await db.transaction(async (tx) => {
      await tx
        .update(userInvitations)
        .set({ status: 'revoked' })
        .where(
          and(
            eq(userInvitations.schoolId, schoolId),
            eq(userInvitations.email, normalizedEmail),
            eq(userInvitations.status, 'pending')
          )
        );

      const [created] = await tx
        .insert(userInvitations)
        .values({
          schoolId,
          email: normalizedEmail,
          fullName: parsed.data.fullName?.trim() || null,
          role: parsed.data.role,
          linkedEntityType: entityType && entityId ? entityType : null,
          linkedEntityId: entityType && entityId ? entityId : null,
          status: 'pending',
          invitedByProfileId: auth.profile.id,
        })
        .returning();

      return created;
    });

    await recordAuditLog(req, 'INVITE_USER', 'user_invitations', invitation.id, {
      email: normalizedEmail,
      role: parsed.data.role,
      linkedEntityType: entityType,
      linkedEntityId: entityId,
    });

    res.status(201).json({ invitation });
  } catch (error) {
    console.error('POST /api/settings/users/invite failed:', error);
    res.status(500).json({ error: 'No se pudo registrar la invitación.' });
  }
});

router.delete('/settings/invitations/:id', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Identificador de invitación inválido.' });
    }
    const auth = req.auth!;
    const [existing] = await db
      .select()
      .from(userInvitations)
      .where(and(eq(userInvitations.id, id), eq(userInvitations.schoolId, auth.school.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Invitación no encontrada.' });
    }
    if (existing.role === 'admin' && auth.membership.role !== 'owner') {
      return res.status(403).json({ error: 'Solo el propietario puede revocar invitaciones de administrador.' });
    }

    await db
      .update(userInvitations)
      .set({ status: 'revoked' })
      .where(eq(userInvitations.id, id));

    await recordAuditLog(req, 'REVOKE_USER_INVITATION', 'user_invitations', id, {
      email: existing.email,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/settings/invitations/:id failed:', error);
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

router.patch('/settings/users/:membershipId/role', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const membershipId = parseId(req.params.membershipId);
    if (!membershipId) {
      return res.status(400).json({ error: 'Identificador de membresía inválido.' });
    }
    const parsed = z
      .object({
        role: z.enum(['owner', 'admin', 'instructor', 'student', 'guardian']),
        status: z.enum(['active', 'suspended']).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Rol o estado inválido.' });
    }

    const auth = req.auth!;
    const schoolId = auth.school.id;

    const [target] = await db
      .select()
      .from(schoolUsers)
      .where(and(eq(schoolUsers.id, membershipId), eq(schoolUsers.schoolId, schoolId)))
      .limit(1);

    if (!target) {
      return res.status(404).json({ error: 'Usuario no encontrado en esta escuela.' });
    }

    if (
      membershipId === auth.membership.id &&
      (parsed.data.role !== auth.membership.role || parsed.data.status === 'suspended')
    ) {
      return res.status(400).json({
        error: 'Por seguridad no puedes degradar tu propio rol ni suspender tu acceso actual.',
      });
    }

    if (auth.membership.role !== 'owner') {
      if (target.role === 'owner' || target.role === 'admin') {
        return res.status(403).json({
          error: 'Solo el propietario puede modificar cuentas de propietario o administrador.',
        });
      }
      if (parsed.data.role === 'owner' || parsed.data.role === 'admin') {
        return res.status(403).json({
          error: 'Solo el propietario puede asignar roles de propietario o administrador.',
        });
      }
    }

    if (
      target.role === 'owner' &&
      target.status === 'active' &&
      (parsed.data.role !== 'owner' || parsed.data.status === 'suspended')
    ) {
      const otherOwners = await db
        .select({ id: schoolUsers.id })
        .from(schoolUsers)
        .where(
          and(
            eq(schoolUsers.schoolId, schoolId),
            eq(schoolUsers.role, 'owner'),
            eq(schoolUsers.status, 'active'),
            ne(schoolUsers.id, membershipId)
          )
        )
        .limit(1);
      if (otherOwners.length === 0) {
        return res.status(400).json({
          error: 'Debe permanecer al menos un propietario activo en la escuela.',
        });
      }
    }

    const [updated] = await db
      .update(schoolUsers)
      .set({
        role: parsed.data.role,
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
      })
      .where(eq(schoolUsers.id, membershipId))
      .returning();

    await recordAuditLog(req, 'UPDATE_USER_ROLE', 'school_users', membershipId, parsed.data);
    res.json({ membership: updated });
  } catch (error) {
    console.error('PATCH user role failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el rol del usuario.' });
  }
});

router.patch('/settings/users/:membershipId/link', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const membershipId = parseId(req.params.membershipId);
    if (!membershipId) {
      return res.status(400).json({ error: 'Identificador de membresía inválido.' });
    }
    const parsed = z
      .object({
        instructorId: z.coerce.number().int().positive().nullable().optional(),
        guardianId: z.coerce.number().int().positive().nullable().optional(),
        studentIds: z.array(z.coerce.number().int().positive()).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Parámetros de vinculación inválidos.' });
    }

    const schoolId = req.auth!.school.id;
    const [target] = await db
      .select()
      .from(schoolUsers)
      .where(and(eq(schoolUsers.id, membershipId), eq(schoolUsers.schoolId, schoolId)))
      .limit(1);

    if (!target) {
      return res.status(404).json({ error: 'Usuario no encontrado en esta escuela.' });
    }

    await db.transaction(async (tx) => {
      if (parsed.data.instructorId !== undefined) {
        await tx
          .update(instructors)
          .set({ profileId: null })
          .where(and(eq(instructors.schoolId, schoolId), eq(instructors.profileId, target.profileId)));

        if (parsed.data.instructorId !== null) {
          const [inst] = await tx
            .select({ id: instructors.id })
            .from(instructors)
            .where(and(eq(instructors.id, parsed.data.instructorId), eq(instructors.schoolId, schoolId)))
            .limit(1);
          if (!inst) {
            throw Object.assign(new Error('Instructor no encontrado en esta escuela.'), { statusCode: 404 });
          }
          await tx
            .update(instructors)
            .set({ profileId: target.profileId })
            .where(eq(instructors.id, parsed.data.instructorId));
        }
      }

      if (parsed.data.guardianId !== undefined) {
        await tx
          .update(guardians)
          .set({ profileId: null })
          .where(and(eq(guardians.schoolId, schoolId), eq(guardians.profileId, target.profileId)));

        if (parsed.data.guardianId !== null) {
          const [guard] = await tx
            .select({ id: guardians.id })
            .from(guardians)
            .where(and(eq(guardians.id, parsed.data.guardianId), eq(guardians.schoolId, schoolId)))
            .limit(1);
          if (!guard) {
            throw Object.assign(new Error('Acudiente no encontrado en esta escuela.'), { statusCode: 404 });
          }
          await tx
            .update(guardians)
            .set({ profileId: target.profileId })
            .where(eq(guardians.id, parsed.data.guardianId));
        }
      }

      if (parsed.data.studentIds !== undefined) {
        await tx
          .update(students)
          .set({ profileId: null })
          .where(and(eq(students.schoolId, schoolId), eq(students.profileId, target.profileId)));

        if (parsed.data.studentIds.length > 0) {
          const matching = await tx
            .select({ id: students.id })
            .from(students)
            .where(and(eq(students.schoolId, schoolId), inArray(students.id, parsed.data.studentIds)));

          if (matching.length !== parsed.data.studentIds.length) {
            throw Object.assign(new Error('Uno o más estudiantes no pertenecen a esta escuela.'), { statusCode: 404 });
          }
          await tx
            .update(students)
            .set({ profileId: target.profileId })
            .where(and(eq(students.schoolId, schoolId), inArray(students.id, parsed.data.studentIds)));
        }
      }
    });

    await recordAuditLog(req, 'LINK_USER_ENTITY', 'school_users', membershipId, parsed.data);
    res.json({ ok: true });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('PATCH user link failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la vinculación de fichas.' });
  }
});

router.patch('/settings/users/:membershipId/profile', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const membershipId = parseId(req.params.membershipId);
    if (!membershipId) {
      return res.status(400).json({ error: 'Identificador de membresía inválido.' });
    }

    const parsed = z
      .object({
        fullName: z.string().min(2).max(120),
        phone: z.string().max(40).optional().nullable(),
        avatarUrl: optionalSafeImageUrlSchema,
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Datos de perfil o fotografía inválidos.' });
    }

    const auth = req.auth!;
    const schoolId = auth.school.id;

    const [target] = await db
      .select()
      .from(schoolUsers)
      .where(and(eq(schoolUsers.id, membershipId), eq(schoolUsers.schoolId, schoolId)))
      .limit(1);

    if (!target) {
      return res.status(404).json({ error: 'Usuario no encontrado en esta escuela.' });
    }

    if (auth.membership.role !== 'owner' && (target.role === 'owner' || target.role === 'admin') && membershipId !== auth.membership.id) {
      return res.status(403).json({
        error: 'Solo el propietario puede editar el perfil de otro propietario o administrador.',
      });
    }

    const [updated] = await db
      .update(profiles)
      .set({
        fullName: parsed.data.fullName.trim(),
        phone: parsed.data.phone?.trim() || null,
        avatarUrl: parsed.data.avatarUrl !== undefined ? parsed.data.avatarUrl || null : undefined,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, target.profileId))
      .returning();

    await recordAuditLog(req, 'UPDATE_USER_PROFILE', 'profiles', target.profileId, {
      fullName: updated.fullName,
    });

    res.json({ profile: updated });
  } catch (error) {
    console.error('PATCH /api/settings/users/:membershipId/profile failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el perfil del usuario.' });
  }
});

router.put('/settings/permissions', requireAuth, requireRoles(['owner']), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        role: z.enum(['admin', 'instructor', 'student', 'guardian']),
        module: z.string().min(2),
        canRead: z.boolean(),
        canCreate: z.boolean(),
        canUpdate: z.boolean(),
        canDelete: z.boolean(),
        canExport: z.boolean(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Permisos inválidos.' });
    }

    const schoolId = req.auth!.school.id;
    const d = parsed.data;

    const [updated] = await db
      .insert(rolePermissions)
      .values({
        schoolId,
        role: d.role,
        module: d.module,
        canRead: d.canRead,
        canCreate: d.canCreate,
        canUpdate: d.canUpdate,
        canDelete: d.canDelete,
        canExport: d.canExport,
      })
      .onConflictDoUpdate({
        target: [rolePermissions.schoolId, rolePermissions.role, rolePermissions.module],
        set: {
          canRead: d.canRead,
          canCreate: d.canCreate,
          canUpdate: d.canUpdate,
          canDelete: d.canDelete,
          canExport: d.canExport,
        },
      })
      .returning();

    await recordAuditLog(req, 'UPDATE_ROLE_PERMISSION', 'role_permissions', updated.id, d);
    res.json({ permission: updated });
  } catch (error) {
    console.error('PUT permissions failed:', error);
    res.status(500).json({ error: 'No se pudieron actualizar los permisos.' });
  }
});

router.get('/audit-logs', requireAuth, requireRoles(['owner', 'admin']), async (req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.schoolId, req.auth!.school.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    res.json({ logs });
  } catch (error) {
    console.error('GET /api/audit-logs failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los registros de auditoría.' });
  }
});

// Explicit Owner-initiated training/demo dataset loader (inserts real rows idempotently in PostgreSQL)
router.post('/settings/seed-sample', requireAuth, requireRoles(['owner']), async (req: AuthRequest, res) => {
  try {
    const auth = req.auth!;
    const schoolId = auth.school.id;
    const summary = await seedDemoDataForSchool(schoolId, auth.profile.id);

    await recordAuditLog(req, 'SEED_SAMPLE_SCHOOL_DATA', 'schools', schoolId, {
      instructorsCreated: summary.instructorsCreated,
      horsesCreated: summary.horsesCreated,
      guardiansCreated: summary.guardiansCreated,
      studentsCreated: summary.studentsCreated,
      usersCreated: summary.usersCreated,
      lessonsCreated: summary.lessonsCreated,
      paymentsCreated: summary.paymentsCreated,
      evaluationsCreated: summary.evaluationsCreated,
    });
    res.status(201).json({ ok: true, summary });
  } catch (error) {
    console.error('POST /api/settings/seed-sample failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los datos de ejemplo.' });
  }
});

export default router;
