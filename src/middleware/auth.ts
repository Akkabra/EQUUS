import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  auditLogs,
  guardians,
  instructors,
  rolePermissions,
  studentGuardians,
  students,
} from '../db/schema.ts';
import { getOrCreateProfileAndRole, type EquusRole } from '../db/users.ts';
import { ensureCatalogDefaults } from '../server/seedDefaults.ts';

export interface EquusAuthContext {
  uid: string;
  email: string;
  profile: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    phone: string | null;
    avatarUrl: string | null;
  };
  membership: {
    id: number;
    schoolId: number;
    profileId: number;
    role: EquusRole;
    status: string;
  };
  school: {
    id: number;
    name: string;
    logoUrl: string | null;
  };
}

export interface AuthRequest extends Request {
  auth?: EquusAuthContext;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No autorizado: falta el token de sesión.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'No autorizado: token vacío.' });
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
  }

  if (!decoded.email) {
    return res.status(401).json({ error: 'Cuenta sin correo electrónico verificado.' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(503).json({
      error:
        'La base de datos PostgreSQL no está configurada. Agrega DATABASE_URL en las variables de entorno de tu servidor.',
    });
  }

  try {
    const synced = await getOrCreateProfileAndRole(
      decoded.uid,
      decoded.email,
      decoded.name,
      decoded.picture,
      Boolean(decoded.email_verified)
    );

    if (synced.membership.status !== 'active') {
      return res.status(403).json({ error: 'Tu acceso a esta escuela se encuentra suspendido.' });
    }

    await ensureCatalogDefaults(synced.school.id);

    req.auth = {
      uid: decoded.uid,
      email: decoded.email,
      profile: synced.profile,
      membership: {
        ...synced.membership,
        role: synced.membership.role as EquusRole,
      },
      school: {
        id: synced.school.id,
        name: synced.school.name,
        logoUrl: synced.school.logoUrl,
      },
    };

    next();
  } catch (error) {
    console.error('Error syncing user profile with PostgreSQL:', error);
    return res.status(500).json({
      error: 'Error conectando con la base de datos PostgreSQL. Verifica DATABASE_URL y el acceso SSL.',
    });
  }
};

export const requireRoles = (allowedRoles: EquusRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'No autorizado.' });
    }
    if (!allowedRoles.includes(req.auth.membership.role)) {
      return res.status(403).json({
        error: 'No tienes permisos suficientes para realizar esta operación.',
      });
    }
    next();
  };
};

export const requireModulePermission = (
  module: string,
  action: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete' | 'canExport'
) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'No autorizado.' });
    }
    if (req.auth.membership.role === 'owner') {
      return next();
    }
    try {
      const rows = await db
        .select()
        .from(rolePermissions)
        .where(
          and(
            eq(rolePermissions.schoolId, req.auth.school.id),
            eq(rolePermissions.role, req.auth.membership.role),
            eq(rolePermissions.module, module)
          )
        )
        .limit(1);

      const perm = rows[0];
      if (!perm || !perm[action]) {
        return res.status(403).json({
          error: `Acceso denegado al módulo ${module}.`,
        });
      }
      next();
    } catch (error) {
      console.error('Permission check error:', error);
      return res.status(500).json({ error: 'Error validando permisos.' });
    }
  };
};

export async function getScopedAccessIds(auth: EquusAuthContext) {
  const role = auth.membership.role;
  const schoolId = auth.school.id;

  if (role === 'owner' || role === 'admin') {
    return {
      isStaff: true,
      isAdmin: true,
      instructorId: null as number | null,
      studentIds: null as number[] | null, // null = unrestricted within school
      guardianId: null as number | null,
    };
  }

  if (role === 'instructor') {
    const inst = await db
      .select()
      .from(instructors)
      .where(and(eq(instructors.schoolId, schoolId), eq(instructors.profileId, auth.profile.id)))
      .limit(1);

    return {
      isStaff: true,
      isAdmin: false,
      instructorId: inst[0]?.id ?? null,
      studentIds: null as number[] | null,
      guardianId: null as number | null,
    };
  }

  if (role === 'student') {
    const stu = await db
      .select()
      .from(students)
      .where(and(eq(students.schoolId, schoolId), eq(students.profileId, auth.profile.id)));

    return {
      isStaff: false,
      isAdmin: false,
      instructorId: null,
      studentIds: stu.map((s) => s.id),
      guardianId: null,
    };
  }

  // guardian role
  const gRows = await db
    .select()
    .from(guardians)
    .where(and(eq(guardians.schoolId, schoolId), eq(guardians.profileId, auth.profile.id)))
    .limit(1);

  if (!gRows[0]) {
    return {
      isStaff: false,
      isAdmin: false,
      instructorId: null,
      studentIds: [] as number[],
      guardianId: null,
    };
  }

  const links = await db
    .select()
    .from(studentGuardians)
    .where(eq(studentGuardians.guardianId, gRows[0].id));

  return {
    isStaff: false,
    isAdmin: false,
    instructorId: null,
    studentIds: links.map((l) => l.studentId),
    guardianId: gRows[0].id,
  };
}

export async function recordAuditLog(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: Record<string, unknown>
) {
  if (!req.auth) return;
  try {
    await db.insert(auditLogs).values({
      schoolId: req.auth.school.id,
      actorProfileId: req.auth.profile.id,
      actorEmail: req.auth.email,
      actorRole: req.auth.membership.role,
      action,
      entityType,
      entityId: entityId !== null ? String(entityId) : null,
      detailsJson: details || {},
      ipAddress: req.ip || null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
