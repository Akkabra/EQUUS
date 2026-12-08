import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './bootstrapSchema.ts';
import {
  profiles,
  schools,
  schoolSettings,
  schoolUsers,
  rolePermissions,
  subscriptions,
  appVersions,
  notificationPreferences,
  userInvitations,
  instructors,
  students,
  guardians,
} from './schema.ts';

export type EquusRole = 'owner' | 'admin' | 'instructor' | 'student' | 'guardian';

export const EQUUS_PERMISSION_MODULES: Array<{ key: string; label: string }> = [
  { key: 'dashboard', label: 'Panel general' },
  { key: 'students', label: 'Estudiantes' },
  { key: 'guardians', label: 'Acudientes' },
  { key: 'horses', label: 'Caballos' },
  { key: 'instructors', label: 'Instructores' },
  { key: 'schedule', label: 'Agenda y clases' },
  { key: 'attendance', label: 'Asistencia' },
  { key: 'packages', label: 'Paquetes y planes' },
  { key: 'payments', label: 'Pagos e ingresos' },
  { key: 'evaluations', label: 'Evaluaciones' },
  { key: 'reports', label: 'Reportes' },
  { key: 'settings', label: 'Configuración' },
  { key: 'audit', label: 'Auditoría' },
];

export const DEFAULT_ROLE_MATRIX: Record<
  EquusRole,
  Array<{ module: string; canRead: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean; canExport: boolean }>
> = {
  owner: [
    'dashboard', 'students', 'guardians', 'horses', 'instructors', 'schedule',
    'attendance', 'packages', 'payments', 'evaluations', 'reports', 'settings', 'audit',
  ].map((module) => ({
    module,
    canRead: true,
    canCreate: true,
    canUpdate: true,
    canDelete: true,
    canExport: true,
  })),
  admin: [
    { module: 'dashboard', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: true },
    { module: 'students', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'guardians', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'horses', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'instructors', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'schedule', canRead: true, canCreate: true, canUpdate: true, canDelete: true, canExport: true },
    { module: 'attendance', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'packages', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'payments', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'evaluations', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true },
    { module: 'reports', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: true },
    { module: 'settings', canRead: true, canCreate: false, canUpdate: true, canDelete: false, canExport: false },
    { module: 'audit', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
  ],
  instructor: [
    { module: 'dashboard', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'students', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'horses', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'instructors', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'schedule', canRead: true, canCreate: false, canUpdate: true, canDelete: false, canExport: false },
    { module: 'attendance', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: false },
    { module: 'evaluations', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: false },
  ],
  student: [
    { module: 'dashboard', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'students', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'schedule', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: false },
    { module: 'packages', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'payments', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: true },
    { module: 'evaluations', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
  ],
  guardian: [
    { module: 'dashboard', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'students', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'guardians', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'schedule', canRead: true, canCreate: true, canUpdate: true, canDelete: false, canExport: false },
    { module: 'packages', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
    { module: 'payments', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: true },
    { module: 'evaluations', canRead: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false },
  ],
};

export async function ensureDefaultRolePermissions(schoolId: number) {
  for (const [role, modules] of Object.entries(DEFAULT_ROLE_MATRIX)) {
    for (const perm of modules) {
      await db
        .insert(rolePermissions)
        .values({
          schoolId,
          role,
          ...perm,
        })
        .onConflictDoNothing();
    }
  }
}

export async function ensureSchoolBootstrap() {
  try {
    await ensureSchemaReady();
    const existingSchools = await db.select().from(schools).limit(1);
    let school = existingSchools[0];

    if (!school) {
      const inserted = await db
        .insert(schools)
        .values({
          name: 'Escuela Ecuestre Real Sabana',
          legalName: 'Centro de Formación Ecuestre Real Sabana S.A.S.',
          email: 'administracion@equus-escuela.com',
          phone: '+57 310 555 0140',
          address: 'Km 14 Vía Guaymaral, Parcelación Hípica',
          city: 'Chía, Cundinamarca',
          country: 'Colombia',
          logoUrl: '/assets/aistudio/Logotipo_EQUUS_con_lema_ecuestre_ad084479.png',
        })
        .returning();
      school = inserted[0];

      await db.insert(schoolSettings).values({
        schoolId: school.id,
        timezone: 'America/Bogota',
        currency: 'COP',
        defaultLessonDurationMin: 60,
        cancellationHoursNotice: 12,
        allowWaitlist: true,
        cancellationPolicyText:
          'Las cancelaciones deben realizarse con al menos 12 horas de anticipación para conservar el saldo de la sesión en el paquete.',
        operatingHoursJson: {
          lunes: { open: '07:00', close: '18:00', closed: false },
          martes: { open: '07:00', close: '18:00', closed: false },
          miercoles: { open: '07:00', close: '18:00', closed: false },
          jueves: { open: '07:00', close: '18:00', closed: false },
          viernes: { open: '07:00', close: '18:00', closed: false },
          sabado: { open: '07:00', close: '16:00', closed: false },
          domingo: { open: '08:00', close: '13:00', closed: false },
        },
        paymentMethodsJson: ['Transferencia bancaria', 'Tarjeta débito/crédito', 'PSE', 'Efectivo'],
        equestrianLevelsJson: ['Iniciación', 'Básico', 'Intermedio', 'Avanzado', 'Competitivo'],
      });

      const today = new Date();
      const nextYear = new Date(today);
      nextYear.setFullYear(today.getFullYear() + 1);
      await db.insert(subscriptions).values({
        schoolId: school.id,
        planName: 'Licencia Anual EQUUS Institucional',
        annualFeeCents: 480000000,
        startsAt: today.toISOString().slice(0, 10),
        endsAt: nextYear.toISOString().slice(0, 10),
        status: 'active',
        licenseKey: `EQUUS-${school.id}-${today.getFullYear()}-INST`,
      });

      await db
        .insert(appVersions)
        .values({
          version: '1.0.0',
          notes: 'Despliegue inicial institucional de EQUUS — Gestión Ecuestre Inteligente.',
        })
        .onConflictDoNothing();

      await ensureDefaultRolePermissions(school.id);
    }

    return school;
  } catch (error) {
    console.error('Error bootstrapping school:', error);
    throw new Error('No se pudo inicializar la configuración de la escuela.', { cause: error });
  }
}

export async function getOrCreateProfileAndRole(
  uid: string,
  email: string,
  fullName?: string,
  avatarUrl?: string,
  emailVerified = true
) {
  try {
    const school = await ensureSchoolBootstrap();
    const normalizedEmail = email.trim().toLowerCase();
    const defaultName = fullName?.trim() || normalizedEmail.split('@')[0];

    const [existingByEmail] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    let profile: typeof profiles.$inferSelect;

    if (existingByEmail && (emailVerified || existingByEmail.uid === uid)) {
      const shouldClaimUid =
        existingByEmail.uid.startsWith('pending:') || existingByEmail.uid.startsWith('demo:');
      const [updated] = await db
        .update(profiles)
        .set({
          uid: shouldClaimUid ? uid : existingByEmail.uid,
          fullName: existingByEmail.fullName?.trim() ? existingByEmail.fullName : defaultName,
          avatarUrl: existingByEmail.avatarUrl || avatarUrl || null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existingByEmail.id))
        .returning();
      profile = updated;
    } else {
      const upserted = await db
        .insert(profiles)
        .values({
          uid,
          email: normalizedEmail,
          fullName: defaultName,
          avatarUrl: avatarUrl || null,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: {
            email: normalizedEmail,
            updatedAt: new Date(),
          },
        })
        .returning();

      profile = upserted[0];
    }

    await db
      .insert(notificationPreferences)
      .values({ profileId: profile.id })
      .onConflictDoNothing();

    const existingMembership = await db
      .select()
      .from(schoolUsers)
      .where(and(eq(schoolUsers.schoolId, school.id), eq(schoolUsers.profileId, profile.id)))
      .limit(1);

    if (existingMembership[0]) {
      return {
        school,
        profile,
        membership: existingMembership[0],
      };
    }

    // Check if this is the very first user (owner) or has a pending invitation
    const anyOwner = await db
      .select({ id: schoolUsers.id })
      .from(schoolUsers)
      .where(and(eq(schoolUsers.schoolId, school.id), eq(schoolUsers.role, 'owner')))
      .limit(1);

    let assignedRole: EquusRole = anyOwner.length === 0 ? 'owner' : 'student';
    let invitedByProfileId: number | null = null;
    let matchedInvitation: typeof userInvitations.$inferSelect | null = null;

    if (anyOwner.length > 0 && emailVerified) {
      const [inv] = await db
        .select()
        .from(userInvitations)
        .where(
          and(
            eq(userInvitations.schoolId, school.id),
            eq(userInvitations.email, normalizedEmail),
            eq(userInvitations.status, 'pending')
          )
        )
        .orderBy(desc(userInvitations.createdAt))
        .limit(1);

      if (inv) {
        const validInvitedRoles: EquusRole[] = ['admin', 'instructor', 'student', 'guardian'];
        if (validInvitedRoles.includes(inv.role as EquusRole)) {
          assignedRole = inv.role as EquusRole;
        }
        invitedByProfileId = inv.invitedByProfileId;
        matchedInvitation = inv;

        if (inv.fullName && !fullName) {
          const [updatedProf] = await db
            .update(profiles)
            .set({ fullName: inv.fullName })
            .where(eq(profiles.id, profile.id))
            .returning();
          if (updatedProf) profile = updatedProf;
        }
      }
    }

    const createdMembership = await db
      .insert(schoolUsers)
      .values({
        schoolId: school.id,
        profileId: profile.id,
        role: assignedRole,
        status: 'active',
        invitedByProfileId,
      })
      .onConflictDoNothing()
      .returning();

    const membership =
      createdMembership[0] ||
      (
        await db
          .select()
          .from(schoolUsers)
          .where(and(eq(schoolUsers.schoolId, school.id), eq(schoolUsers.profileId, profile.id)))
          .limit(1)
      )[0];

    if (matchedInvitation) {
      await db
        .update(userInvitations)
        .set({
          status: 'accepted',
          acceptedProfileId: profile.id,
          acceptedAt: new Date(),
        })
        .where(eq(userInvitations.id, matchedInvitation.id));

      if (matchedInvitation.linkedEntityType && matchedInvitation.linkedEntityId) {
        if (matchedInvitation.linkedEntityType === 'instructor') {
          await db
            .update(instructors)
            .set({ profileId: profile.id })
            .where(
              and(
                eq(instructors.id, matchedInvitation.linkedEntityId),
                eq(instructors.schoolId, school.id),
                isNull(instructors.profileId)
              )
            );
        } else if (matchedInvitation.linkedEntityType === 'student') {
          await db
            .update(students)
            .set({ profileId: profile.id })
            .where(
              and(
                eq(students.id, matchedInvitation.linkedEntityId),
                eq(students.schoolId, school.id),
                isNull(students.profileId)
              )
            );
        } else if (matchedInvitation.linkedEntityType === 'guardian') {
          await db
            .update(guardians)
            .set({ profileId: profile.id })
            .where(
              and(
                eq(guardians.id, matchedInvitation.linkedEntityId),
                eq(guardians.schoolId, school.id),
                isNull(guardians.profileId)
              )
            );
        }
      }
    }

    return {
      school,
      profile,
      membership,
    };
  } catch (error) {
    console.error('Failed to sync profile and role:', error);
    throw new Error('Error al sincronizar el perfil del usuario.', { cause: error });
  }
}
