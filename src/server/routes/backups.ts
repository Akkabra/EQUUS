import crypto from 'node:crypto';
import { Router } from 'express';
import { asc, desc, eq, getTableColumns, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appVersions,
  arenas,
  attendance,
  attendanceQrSessions,
  auditLogs,
  bookings,
  evaluationCriteria,
  evaluationResults,
  evaluations,
  evaluationTemplates,
  guardians,
  horseActivity,
  horseDocuments,
  horseHealthRecords,
  horseRestrictions,
  horses,
  instructorAvailability,
  instructorCertifications,
  instructors,
  lessonNotes,
  lessons,
  lessonTypes,
  notificationPreferences,
  notifications,
  packageTransactions,
  paymentReceipts,
  payments,
  plans,
  profiles,
  rolePermissions,
  schools,
  schoolSettings,
  schoolUsers,
  studentDocuments,
  studentGuardians,
  studentLevelHistory,
  studentNotes,
  studentPackages,
  students,
  subscriptions,
  userInvitations,
} from '../../db/schema.ts';
import {
  normalizeBackupValue,
  stableStringify,
  stripInlineDataUrls,
} from '../../lib/stableHash.ts';
import {
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

const BACKUP_AUDIT_ACTIONS = [
  'CLOUD_BACKUP_AUTO',
  'CLOUD_BACKUP_MANUAL',
  'CLOUD_BACKUP_DELETED',
  'CLOUD_BACKUP_CONFIG_UPDATED',
  'DATABASE_EXPORT_JSON',
  'DATABASE_EXPORT_XLSX',
  'DATABASE_EXPORT_SQL',
] as const;

type BackupTableEntry = {
  tableName: string;
  pgTable: unknown;
  rows: Record<string, unknown>[];
};

async function collectSchoolSnapshotData(schoolId: number, includeMedia: boolean) {
  const [
    schoolRows,
    settingsRows,
    subscriptionRows,
    schoolUserRows,
    permissionRows,
    invitationRows,
    arenaRows,
    lessonTypeRows,
    instructorRows,
    studentRows,
    guardianRows,
    horseRows,
    planRows,
    packageRows,
    packageTxRows,
    lessonRows,
    bookingRows,
    attendanceRows,
    qrSessionRows,
    paymentRows,
    evalTemplateRows,
    evaluationRows,
    notificationRows,
    auditRows,
    appVersionRows,
  ] = await Promise.all([
    db.select().from(schools).where(eq(schools.id, schoolId)).orderBy(asc(schools.id)),
    db.select().from(schoolSettings).where(eq(schoolSettings.schoolId, schoolId)).orderBy(asc(schoolSettings.id)),
    db.select().from(subscriptions).where(eq(subscriptions.schoolId, schoolId)).orderBy(asc(subscriptions.id)),
    db.select().from(schoolUsers).where(eq(schoolUsers.schoolId, schoolId)).orderBy(asc(schoolUsers.id)),
    db.select().from(rolePermissions).where(eq(rolePermissions.schoolId, schoolId)).orderBy(asc(rolePermissions.id)),
    db.select().from(userInvitations).where(eq(userInvitations.schoolId, schoolId)).orderBy(asc(userInvitations.id)),
    db.select().from(arenas).where(eq(arenas.schoolId, schoolId)).orderBy(asc(arenas.id)),
    db.select().from(lessonTypes).where(eq(lessonTypes.schoolId, schoolId)).orderBy(asc(lessonTypes.id)),
    db.select().from(instructors).where(eq(instructors.schoolId, schoolId)).orderBy(asc(instructors.id)),
    db.select().from(students).where(eq(students.schoolId, schoolId)).orderBy(asc(students.id)),
    db.select().from(guardians).where(eq(guardians.schoolId, schoolId)).orderBy(asc(guardians.id)),
    db.select().from(horses).where(eq(horses.schoolId, schoolId)).orderBy(asc(horses.id)),
    db.select().from(plans).where(eq(plans.schoolId, schoolId)).orderBy(asc(plans.id)),
    db.select().from(studentPackages).where(eq(studentPackages.schoolId, schoolId)).orderBy(asc(studentPackages.id)),
    db.select().from(packageTransactions).where(eq(packageTransactions.schoolId, schoolId)).orderBy(asc(packageTransactions.id)),
    db.select().from(lessons).where(eq(lessons.schoolId, schoolId)).orderBy(asc(lessons.id)),
    db.select().from(bookings).where(eq(bookings.schoolId, schoolId)).orderBy(asc(bookings.id)),
    db.select().from(attendance).where(eq(attendance.schoolId, schoolId)).orderBy(asc(attendance.id)),
    db.select().from(attendanceQrSessions).where(eq(attendanceQrSessions.schoolId, schoolId)).orderBy(asc(attendanceQrSessions.id)),
    db.select().from(payments).where(eq(payments.schoolId, schoolId)).orderBy(asc(payments.id)),
    db.select().from(evaluationTemplates).where(eq(evaluationTemplates.schoolId, schoolId)).orderBy(asc(evaluationTemplates.id)),
    db.select().from(evaluations).where(eq(evaluations.schoolId, schoolId)).orderBy(asc(evaluations.id)),
    db.select().from(notifications).where(eq(notifications.schoolId, schoolId)).orderBy(asc(notifications.id)),
    db.select().from(auditLogs).where(eq(auditLogs.schoolId, schoolId)).orderBy(asc(auditLogs.id)),
    db.select().from(appVersions).orderBy(asc(appVersions.id)),
  ]);

  const profileIds = Array.from(new Set(schoolUserRows.map((u) => u.profileId)));
  const instructorIds = instructorRows.map((i) => i.id);
  const studentIds = studentRows.map((s) => s.id);
  const horseIds = horseRows.map((h) => h.id);
  const lessonIds = lessonRows.map((l) => l.id);
  const paymentIds = paymentRows.map((p) => p.id);
  const templateIds = evalTemplateRows.map((t) => t.id);
  const evaluationIds = evaluationRows.map((e) => e.id);

  const [
    profileRows,
    notificationPrefRows,
    instAvailRows,
    instCertRows,
    stuGuardianRows,
    stuDocRows,
    stuNoteRows,
    stuLevelRows,
    horseDocRows,
    horseHealthRows,
    horseRestrictionRows,
    horseActivityRows,
    lessonNoteRows,
    paymentReceiptRows,
    evalCriteriaRows,
    evalResultRows,
  ] = await Promise.all([
    profileIds.length > 0
      ? db.select().from(profiles).where(inArray(profiles.id, profileIds)).orderBy(asc(profiles.id))
      : Promise.resolve([]),
    profileIds.length > 0
      ? db
          .select()
          .from(notificationPreferences)
          .where(inArray(notificationPreferences.profileId, profileIds))
          .orderBy(asc(notificationPreferences.id))
      : Promise.resolve([]),
    instructorIds.length > 0
      ? db
          .select()
          .from(instructorAvailability)
          .where(inArray(instructorAvailability.instructorId, instructorIds))
          .orderBy(asc(instructorAvailability.id))
      : Promise.resolve([]),
    instructorIds.length > 0
      ? db
          .select()
          .from(instructorCertifications)
          .where(inArray(instructorCertifications.instructorId, instructorIds))
          .orderBy(asc(instructorCertifications.id))
      : Promise.resolve([]),
    studentIds.length > 0
      ? db
          .select()
          .from(studentGuardians)
          .where(inArray(studentGuardians.studentId, studentIds))
          .orderBy(asc(studentGuardians.id))
      : Promise.resolve([]),
    studentIds.length > 0
      ? db
          .select()
          .from(studentDocuments)
          .where(inArray(studentDocuments.studentId, studentIds))
          .orderBy(asc(studentDocuments.id))
      : Promise.resolve([]),
    studentIds.length > 0
      ? db
          .select()
          .from(studentNotes)
          .where(inArray(studentNotes.studentId, studentIds))
          .orderBy(asc(studentNotes.id))
      : Promise.resolve([]),
    studentIds.length > 0
      ? db
          .select()
          .from(studentLevelHistory)
          .where(inArray(studentLevelHistory.studentId, studentIds))
          .orderBy(asc(studentLevelHistory.id))
      : Promise.resolve([]),
    horseIds.length > 0
      ? db
          .select()
          .from(horseDocuments)
          .where(inArray(horseDocuments.horseId, horseIds))
          .orderBy(asc(horseDocuments.id))
      : Promise.resolve([]),
    horseIds.length > 0
      ? db
          .select()
          .from(horseHealthRecords)
          .where(inArray(horseHealthRecords.horseId, horseIds))
          .orderBy(asc(horseHealthRecords.id))
      : Promise.resolve([]),
    horseIds.length > 0
      ? db
          .select()
          .from(horseRestrictions)
          .where(inArray(horseRestrictions.horseId, horseIds))
          .orderBy(asc(horseRestrictions.id))
      : Promise.resolve([]),
    horseIds.length > 0
      ? db
          .select()
          .from(horseActivity)
          .where(inArray(horseActivity.horseId, horseIds))
          .orderBy(asc(horseActivity.id))
      : Promise.resolve([]),
    lessonIds.length > 0
      ? db
          .select()
          .from(lessonNotes)
          .where(inArray(lessonNotes.lessonId, lessonIds))
          .orderBy(asc(lessonNotes.id))
      : Promise.resolve([]),
    paymentIds.length > 0
      ? db
          .select()
          .from(paymentReceipts)
          .where(inArray(paymentReceipts.paymentId, paymentIds))
          .orderBy(asc(paymentReceipts.id))
      : Promise.resolve([]),
    templateIds.length > 0
      ? db
          .select()
          .from(evaluationCriteria)
          .where(inArray(evaluationCriteria.templateId, templateIds))
          .orderBy(asc(evaluationCriteria.id))
      : Promise.resolve([]),
    evaluationIds.length > 0
      ? db
          .select()
          .from(evaluationResults)
          .where(inArray(evaluationResults.evaluationId, evaluationIds))
          .orderBy(asc(evaluationResults.id))
      : Promise.resolve([]),
  ]);

  // Dependency-safe table order (parents before children for SQL restore)
  const rawEntries: BackupTableEntry[] = [
    { tableName: 'schools', pgTable: schools, rows: schoolRows },
    { tableName: 'profiles', pgTable: profiles, rows: profileRows },
    { tableName: 'school_users', pgTable: schoolUsers, rows: schoolUserRows },
    { tableName: 'role_permissions', pgTable: rolePermissions, rows: permissionRows },
    { tableName: 'school_settings', pgTable: schoolSettings, rows: settingsRows },
    { tableName: 'subscriptions', pgTable: subscriptions, rows: subscriptionRows },
    { tableName: 'user_invitations', pgTable: userInvitations, rows: invitationRows },
    { tableName: 'notification_preferences', pgTable: notificationPreferences, rows: notificationPrefRows },
    { tableName: 'arenas', pgTable: arenas, rows: arenaRows },
    { tableName: 'lesson_types', pgTable: lessonTypes, rows: lessonTypeRows },
    { tableName: 'instructors', pgTable: instructors, rows: instructorRows },
    { tableName: 'instructor_availability', pgTable: instructorAvailability, rows: instAvailRows },
    { tableName: 'instructor_certifications', pgTable: instructorCertifications, rows: instCertRows },
    { tableName: 'students', pgTable: students, rows: studentRows },
    { tableName: 'guardians', pgTable: guardians, rows: guardianRows },
    { tableName: 'student_guardians', pgTable: studentGuardians, rows: stuGuardianRows },
    { tableName: 'student_documents', pgTable: studentDocuments, rows: stuDocRows },
    { tableName: 'student_notes', pgTable: studentNotes, rows: stuNoteRows },
    { tableName: 'student_level_history', pgTable: studentLevelHistory, rows: stuLevelRows },
    { tableName: 'horses', pgTable: horses, rows: horseRows },
    { tableName: 'horse_documents', pgTable: horseDocuments, rows: horseDocRows },
    { tableName: 'horse_health_records', pgTable: horseHealthRecords, rows: horseHealthRows },
    { tableName: 'horse_restrictions', pgTable: horseRestrictions, rows: horseRestrictionRows },
    { tableName: 'plans', pgTable: plans, rows: planRows },
    { tableName: 'student_packages', pgTable: studentPackages, rows: packageRows },
    { tableName: 'lessons', pgTable: lessons, rows: lessonRows },
    { tableName: 'horse_activity', pgTable: horseActivity, rows: horseActivityRows },
    { tableName: 'lesson_notes', pgTable: lessonNotes, rows: lessonNoteRows },
    { tableName: 'bookings', pgTable: bookings, rows: bookingRows },
    { tableName: 'package_transactions', pgTable: packageTransactions, rows: packageTxRows },
    { tableName: 'attendance', pgTable: attendance, rows: attendanceRows },
    { tableName: 'attendance_qr_sessions', pgTable: attendanceQrSessions, rows: qrSessionRows },
    { tableName: 'payments', pgTable: payments, rows: paymentRows },
    { tableName: 'payment_receipts', pgTable: paymentReceipts, rows: paymentReceiptRows },
    { tableName: 'evaluation_templates', pgTable: evaluationTemplates, rows: evalTemplateRows },
    { tableName: 'evaluation_criteria', pgTable: evaluationCriteria, rows: evalCriteriaRows },
    { tableName: 'evaluations', pgTable: evaluations, rows: evaluationRows },
    { tableName: 'evaluation_results', pgTable: evaluationResults, rows: evalResultRows },
    { tableName: 'notifications', pgTable: notifications, rows: notificationRows },
    { tableName: 'audit_logs', pgTable: auditLogs, rows: auditRows },
    { tableName: 'app_versions', pgTable: appVersions, rows: appVersionRows },
  ];

  const tables: Record<string, Record<string, unknown>[]> = {};
  const tableCounts: Record<string, number> = {};
  let totalRecords = 0;

  for (const entry of rawEntries) {
    const normalizedRows = entry.rows.map((row) => {
      const clean = includeMedia ? normalizeBackupValue(row) : stripInlineDataUrls(row);
      return clean as Record<string, unknown>;
    });
    tables[entry.tableName] = normalizedRows;
    tableCounts[entry.tableName] = normalizedRows.length;
    totalRecords += normalizedRows.length;
  }

  const canonicalTablesPayload = stableStringify(tables);
  const checksumSha256 = crypto
    .createHash('sha256')
    .update(canonicalTablesPayload, 'utf8')
    .digest('hex');

  return {
    entries: rawEntries,
    tables,
    tableCounts,
    totalRecords,
    totalBytes: Buffer.byteLength(canonicalTablesPayload, 'utf8'),
    checksumSha256,
  };
}

function sqlQuoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function sqlLiteral(val: unknown, columnType: string): string {
  if (val === null || val === undefined) {
    return 'NULL';
  }
  if (columnType === 'PgJsonb') {
    const serialized = JSON.stringify(val).replace(/\0/g, '').replace(/'/g, "''");
    return `'${serialized}'::jsonb`;
  }
  if (typeof val === 'boolean') {
    return val ? 'TRUE' : 'FALSE';
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'NULL';
  }
  if (val instanceof Date) {
    return `'${val.toISOString().replace(/'/g, "''")}'`;
  }
  const str = String(val).replace(/\0/g, '').replace(/'/g, "''");
  return `'${str}'`;
}

router.get(
  '/backups/snapshot',
  requireAuth,
  requireRoles(['owner', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const includeMedia = req.query.includeMedia === '1';
      const auth = req.auth!;
      const snapshot = await collectSchoolSnapshotData(auth.school.id, includeMedia);

      res.json({
        metadata: {
          schemaVersion: '1.0',
          engine: 'postgresql',
          schoolId: auth.school.id,
          schoolName: auth.school.name,
          exportedAt: new Date().toISOString(),
          exportedBy: auth.email,
          includeMedia,
          totalRecords: snapshot.totalRecords,
          totalBytes: snapshot.totalBytes,
          checksumSha256: snapshot.checksumSha256,
        },
        tableCounts: snapshot.tableCounts,
        tables: snapshot.tables,
      });
    } catch (error) {
      console.error('GET /api/backups/snapshot failed:', error);
      res.status(500).json({ error: 'No se pudo generar la instantánea de respaldo de la base de datos.' });
    }
  }
);

router.get(
  '/backups/export-sql',
  requireAuth,
  requireRoles(['owner', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const includeMedia = req.query.includeMedia === '1';
      const auth = req.auth!;
      const snapshot = await collectSchoolSnapshotData(auth.school.id, includeMedia);

      const lines: string[] = [
        '-- ============================================================================',
        '-- EQUUS Gestión Ecuestre — Respaldo SQL PostgreSQL',
        `-- Escuela: ${auth.school.name} (ID ${auth.school.id})`,
        `-- Generado: ${new Date().toISOString()} por ${auth.email}`,
        `-- Registros totales: ${snapshot.totalRecords}`,
        `-- Media embebida incluida: ${includeMedia ? 'Sí' : 'No (compacto)'}`,
        `-- Checksum SHA-256 (tablas): ${snapshot.checksumSha256}`,
        '-- Nota: Inserción idempotente (ON CONFLICT DO NOTHING) para restauración segura.',
        '-- ============================================================================',
        '',
        'BEGIN;',
        '',
      ];

      for (const entry of snapshot.entries) {
        const rows = snapshot.tables[entry.tableName] || [];
        lines.push(`-- Tabla: ${entry.tableName} (${rows.length} registros)`);
        if (rows.length === 0) {
          lines.push('');
          continue;
        }

        const columns = getTableColumns(entry.pgTable as Parameters<typeof getTableColumns>[0]);
        const colEntries = Object.entries(columns);
        const colSqlNames = colEntries.map(([, col]) => sqlQuoteIdentifier(col.name)).join(', ');
        const quotedTable = sqlQuoteIdentifier(entry.tableName);

        for (const row of rows) {
          const vals = colEntries
            .map(([jsKey, col]) => sqlLiteral(row[jsKey], col.columnType))
            .join(', ');
          lines.push(
            `INSERT INTO ${quotedTable} (${colSqlNames}) VALUES (${vals}) ON CONFLICT ("id") DO NOTHING;`
          );
        }

        lines.push(
          `SELECT setval(pg_get_serial_sequence('${entry.tableName}', 'id'), COALESCE((SELECT MAX("id") FROM ${quotedTable}), 1), TRUE);`
        );
        lines.push('');
      }

      lines.push('COMMIT;');
      lines.push('');

      await recordAuditLog(req, 'DATABASE_EXPORT_SQL', 'schools', auth.school.id, {
        includeMedia,
        totalRecords: snapshot.totalRecords,
        checksumSha256: snapshot.checksumSha256,
      });

      const dateSlug = new Date().toISOString().slice(0, 10);
      const filename = `equus_respaldo_escuela_${auth.school.id}_${dateSlug}.sql`;

      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(lines.join('\n'));
    } catch (error) {
      console.error('GET /api/backups/export-sql failed:', error);
      res.status(500).json({ error: 'No se pudo generar el archivo SQL de respaldo.' });
    }
  }
);

router.post(
  '/backups/audit',
  requireAuth,
  requireRoles(['owner', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          action: z.enum(BACKUP_AUDIT_ACTIONS),
          backupId: z.string().max(128).optional().nullable(),
          details: z.record(z.string(), z.unknown()).optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({ error: 'Datos de auditoría de respaldo inválidos.' });
      }

      const auth = req.auth!;
      await recordAuditLog(
        req,
        parsed.data.action,
        'backups',
        parsed.data.backupId || auth.school.id,
        parsed.data.details || {}
      );

      res.status(201).json({ ok: true });
    } catch (error) {
      console.error('POST /api/backups/audit failed:', error);
      res.status(500).json({ error: 'No se pudo registrar el evento de respaldo.' });
    }
  }
);

router.get(
  '/backups/audit',
  requireAuth,
  requireRoles(['owner', 'admin']),
  async (req: AuthRequest, res) => {
    try {
      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.schoolId, req.auth!.school.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(120);

      const backupLogs = logs.filter((item) =>
        (BACKUP_AUDIT_ACTIONS as readonly string[]).includes(item.action)
      );

      res.json({ logs: backupLogs.slice(0, 40) });
    } catch (error) {
      console.error('GET /api/backups/audit failed:', error);
      res.status(500).json({ error: 'No se pudo cargar el historial de auditoría de respaldos.' });
    }
  }
);

export default router;
