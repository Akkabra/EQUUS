import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  CloudUpload,
  DatabaseBackup,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  HardDriveDownload,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiDownloadBlob, apiRequest } from '../lib/api.ts';
import { formatDateTime, ROLE_LABELS } from '../lib/formatters.ts';
import { sha256HexBrowser, stableStringify } from '../lib/stableHash.ts';
import {
  createCloudBackupSnapshot,
  deleteCloudBackup,
  downloadCloudBackupData,
  getOrInitBackupConfig,
  listCloudBackups,
  updateBackupConfig,
  type CloudBackupManifest,
  type DatabaseSnapshotResponse,
} from '../lib/firestoreBackups.ts';
import {
  ConfirmDialog,
  EmptyState,
  FeedbackBanner,
  PageHeader,
  SkeletonRows,
  StatCell,
  SurfaceCard,
} from '../components/UI.tsx';

interface BackupAuditLog {
  id: number;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  detailsJson: Record<string, unknown> | null;
  createdAt: string;
}

interface VerificationReport {
  filename: string;
  schoolName: string;
  exportedAt: string;
  totalRecords: number;
  tablesCount: number;
  expectedChecksum: string;
  computedChecksum: string;
  valid: boolean;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  CLOUD_BACKUP_AUTO: 'Respaldo automático en la nube',
  CLOUD_BACKUP_MANUAL: 'Respaldo manual en la nube',
  CLOUD_BACKUP_DELETED: 'Copia en la nube eliminada',
  CLOUD_BACKUP_CONFIG_UPDATED: 'Política de respaldo actualizada',
  DATABASE_EXPORT_JSON: 'Exportación completa JSON',
  DATABASE_EXPORT_XLSX: 'Exportación libro Excel (.xlsx)',
  DATABASE_EXPORT_SQL: 'Exportación script PostgreSQL (.sql)',
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function triggerJsonDownload(filename: string, payload: unknown): void {
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function sanitizeExcelCell(val: unknown): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const text = typeof val === 'string' ? val : JSON.stringify(val);
  // Excel cell character cap is 32,767
  return text.length > 32000 ? `${text.slice(0, 32000)}…` : text;
}

function exportSnapshotToExcel(
  filename: string,
  meta: {
    schoolName: string;
    exportedAt: string;
    totalRecords: number;
    checksumSha256: string;
  },
  tables: Record<string, Record<string, unknown>[]>
): void {
  const workbook = XLSX.utils.book_new();

  const summaryRows: Array<Array<string | number>> = [
    ['EQUUS Gestión Ecuestre — Libro de Respaldo Integral'],
    ['Escuela', meta.schoolName],
    ['Fecha de generación', meta.exportedAt],
    ['Total de registros', meta.totalRecords],
    ['Checksum SHA-256', meta.checksumSha256],
    [],
    ['Tabla', 'Registros'],
  ];

  for (const [tableName, rows] of Object.entries(tables)) {
    summaryRows.push([tableName, Array.isArray(rows) ? rows.length : 0]);
  }

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumen');

  const usedNames = new Set<string>(['Resumen']);
  for (const [tableName, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows) || rows.length === 0) continue;

    let sheetName = tableName.slice(0, 31);
    let suffix = 1;
    while (usedNames.has(sheetName)) {
      const tag = `_${suffix++}`;
      sheetName = `${tableName.slice(0, 31 - tag.length)}${tag}`;
    }
    usedNames.add(sheetName);

    const headers = Object.keys(rows[0]);
    const dataRows = rows.map((row) => headers.map((h) => sanitizeExcelCell(row[h])));
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  }

  XLSX.writeFile(workbook, filename);
}

export const BackupsPage: React.FC = () => {
  const { me, firebaseUser } = useAuth();
  const queryClient = useQueryClient();
  const verifyInputRef = useRef<HTMLInputElement>(null);

  const schoolId = me?.school.id ?? 0;
  const schoolName = me?.school.name || 'Escuela EQUUS';
  const userName = me?.profile.fullName || firebaseUser?.displayName || 'Administrador';
  const isVerifiedSession = Boolean(firebaseUser?.emailVerified);

  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [includeMediaInDirectExport, setIncludeMediaInDirectExport] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CloudBackupManifest | null>(null);
  const [verification, setVerification] = useState<VerificationReport | null>(null);

  const [policyForm, setPolicyForm] = useState({
    autoBackupEnabled: true,
    cadenceHours: 24,
    retentionCount: 10,
    includeMediaInExports: false,
  });

  const {
    data: configData,
    isLoading: configLoading,
    isError: configIsError,
    error: configError,
  } = useQuery({
    queryKey: ['cloud-backup-config', schoolId],
    queryFn: () => getOrInitBackupConfig(schoolId, schoolName),
    enabled: schoolId > 0 && isVerifiedSession,
  });

  const {
    data: backups = [],
    isLoading: backupsLoading,
    isError: backupsIsError,
    error: backupsError,
  } = useQuery({
    queryKey: ['cloud-backups', schoolId],
    queryFn: () => listCloudBackups(schoolId),
    enabled: schoolId > 0 && isVerifiedSession,
  });

  const { data: auditData } = useQuery<{ logs: BackupAuditLog[] }>({
    queryKey: ['backups-audit'],
    queryFn: () => apiRequest('/api/backups/audit'),
    enabled: schoolId > 0,
  });

  useEffect(() => {
    if (configData) {
      setPolicyForm({
        autoBackupEnabled: configData.autoBackupEnabled,
        cadenceHours: configData.cadenceHours,
        retentionCount: configData.retentionCount,
        includeMediaInExports: configData.includeMediaInExports,
      });
      setIncludeMediaInDirectExport(configData.includeMediaInExports);
    }
  }, [configData]);

  const savePolicyMutation = useMutation({
    mutationFn: () => updateBackupConfig(schoolId, schoolName, policyForm),
    onSuccess: () => {
      setFeedback({ msg: 'Política de respaldo automático guardada en la nube.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['cloud-backup-config', schoolId] });
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
    },
    onError: (err: Error) => {
      setFeedback({ msg: err.message || 'No se pudo actualizar la política.', type: 'error' });
    },
  });

  const manualBackupMutation = useMutation({
    mutationFn: () =>
      createCloudBackupSnapshot({
        schoolId,
        schoolName,
        userName,
        trigger: 'manual',
      }),
    onSuccess: (created) => {
      setFeedback({
        msg: `Respaldo en la nube completado (${created.totalRecords} registros · SHA-256 verificado).`,
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['cloud-backups', schoolId] });
      queryClient.invalidateQueries({ queryKey: ['cloud-backup-config', schoolId] });
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
    },
    onError: (err: Error) => {
      setFeedback({
        msg: err.message || 'No se pudo completar el respaldo en la nube.',
        type: 'error',
      });
    },
  });

  const deleteBackupMutation = useMutation({
    mutationFn: (backupId: string) => deleteCloudBackup(schoolId, backupId),
    onSuccess: () => {
      setDeleteTarget(null);
      setFeedback({ msg: 'Copia en la nube eliminada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['cloud-backups', schoolId] });
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      setFeedback({ msg: err.message || 'No se pudo eliminar la copia en la nube.', type: 'error' });
    },
  });

  const handleExportJson = async () => {
    setFeedback(null);
    setBusyAction('json');
    try {
      const queryFlag = includeMediaInDirectExport ? '1' : '0';
      const snapshot = await apiRequest<DatabaseSnapshotResponse>(
        `/api/backups/snapshot?includeMedia=${queryFlag}`
      );
      const dateSlug = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(`equus_respaldo_${schoolId}_${dateSlug}.json`, snapshot);

      await apiRequest('/api/backups/audit', {
        method: 'POST',
        body: JSON.stringify({
          action: 'DATABASE_EXPORT_JSON',
          details: {
            includeMedia: includeMediaInDirectExport,
            totalRecords: snapshot.metadata.totalRecords,
            checksumSha256: snapshot.metadata.checksumSha256,
          },
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
      setFeedback({
        msg: `Archivo JSON descargado (${snapshot.metadata.totalRecords} registros).`,
        type: 'success',
      });
    } catch (err) {
      setFeedback({
        msg: err instanceof Error ? err.message : 'Error exportando JSON.',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportExcel = async () => {
    setFeedback(null);
    setBusyAction('xlsx');
    try {
      const snapshot = await apiRequest<DatabaseSnapshotResponse>('/api/backups/snapshot?includeMedia=0');
      const dateSlug = new Date().toISOString().slice(0, 10);
      exportSnapshotToExcel(
        `equus_respaldo_${schoolId}_${dateSlug}.xlsx`,
        {
          schoolName: snapshot.metadata.schoolName,
          exportedAt: snapshot.metadata.exportedAt,
          totalRecords: snapshot.metadata.totalRecords,
          checksumSha256: snapshot.metadata.checksumSha256,
        },
        snapshot.tables
      );

      await apiRequest('/api/backups/audit', {
        method: 'POST',
        body: JSON.stringify({
          action: 'DATABASE_EXPORT_XLSX',
          details: {
            totalRecords: snapshot.metadata.totalRecords,
            checksumSha256: snapshot.metadata.checksumSha256,
          },
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
      setFeedback({
        msg: `Libro Excel multi-hoja descargado (${snapshot.metadata.totalRecords} registros).`,
        type: 'success',
      });
    } catch (err) {
      setFeedback({
        msg: err instanceof Error ? err.message : 'Error exportando Excel.',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportSql = async () => {
    setFeedback(null);
    setBusyAction('sql');
    try {
      const queryFlag = includeMediaInDirectExport ? '1' : '0';
      const dateSlug = new Date().toISOString().slice(0, 10);
      await apiDownloadBlob(
        `/api/backups/export-sql?includeMedia=${queryFlag}`,
        `equus_respaldo_escuela_${schoolId}_${dateSlug}.sql`
      );
      queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
      setFeedback({ msg: 'Script SQL PostgreSQL descargado correctamente.', type: 'success' });
    } catch (err) {
      setFeedback({
        msg: err instanceof Error ? err.message : 'Error exportando script SQL.',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCloudBackup = async (item: CloudBackupManifest, format: 'json' | 'xlsx') => {
    setFeedback(null);
    setBusyAction(`${item.backupId}-${format}`);
    try {
      const data = await downloadCloudBackupData(schoolId, item.backupId);
      const dateSlug = (item.createdAt || new Date().toISOString()).slice(0, 10);

      if (format === 'json') {
        triggerJsonDownload(`equus_nube_${item.backupId}_${dateSlug}.json`, {
          metadata: {
            schemaVersion: '1.0',
            engine: 'postgresql',
            source: 'cloud_vault',
            backupId: data.manifest.backupId,
            schoolId: data.manifest.schoolId,
            schoolName: data.manifest.schoolName,
            exportedAt: data.manifest.createdAt || new Date().toISOString(),
            exportedBy: data.manifest.createdByName,
            includeMedia: false,
            totalRecords: data.manifest.totalRecords,
            totalBytes: data.manifest.totalBytes,
            checksumSha256: data.manifest.checksumSha256,
            integrityVerified: data.integrityVerified,
          },
          tableCounts: data.manifest.tableCounts,
          tables: data.tables,
        });
      } else {
        exportSnapshotToExcel(
          `equus_nube_${item.backupId}_${dateSlug}.xlsx`,
          {
            schoolName: data.manifest.schoolName,
            exportedAt: data.manifest.createdAt || new Date().toISOString(),
            totalRecords: data.manifest.totalRecords,
            checksumSha256: data.manifest.checksumSha256,
          },
          data.tables
        );
      }

      setFeedback({
        msg: data.integrityVerified
          ? `Copia ${item.backupId} descargada e integridad SHA-256 verificada.`
          : `Copia ${item.backupId} descargada con advertencia de suma de verificación.`,
        type: data.integrityVerified ? 'success' : 'error',
      });
    } catch (err) {
      setFeedback({
        msg: err instanceof Error ? err.message : 'No se pudo descargar la copia desde la nube.',
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<DatabaseSnapshotResponse>;
      if (!parsed.tables || typeof parsed.tables !== 'object' || !parsed.metadata?.checksumSha256) {
        throw new Error('El archivo seleccionado no tiene la estructura oficial de respaldo EQUUS.');
      }

      const computedChecksum = await sha256HexBrowser(stableStringify(parsed.tables));
      const expectedChecksum = String(parsed.metadata.checksumSha256);
      const valid = computedChecksum === expectedChecksum;

      setVerification({
        filename: file.name,
        schoolName: String(parsed.metadata.schoolName || 'Escuela'),
        exportedAt: String(parsed.metadata.exportedAt || ''),
        totalRecords: Number(parsed.metadata.totalRecords || 0),
        tablesCount: Object.keys(parsed.tables).length,
        expectedChecksum,
        computedChecksum,
        valid,
      });
    } catch (err) {
      setVerification(null);
      setFeedback({
        msg: err instanceof Error ? err.message : 'No se pudo leer o validar el archivo JSON.',
        type: 'error',
      });
    } finally {
      if (verifyInputRef.current) {
        verifyInputRef.current.value = '';
      }
    }
  };

  const latestBackup = backups[0] || null;
  const activeError =
    (configIsError && configError) || (backupsIsError && backupsError) || null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Respaldos y Exportación"
        subtitle="Copias automáticas en la nube y exportación completa de tu base de datos PostgreSQL."
        action={
          <button
            type="button"
            disabled={!isVerifiedSession || manualBackupMutation.isPending}
            onClick={() => manualBackupMutation.mutate()}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 transition-colors shadow-xs"
          >
            <CloudUpload className="w-4 h-4 text-[#D4B46A]" />
            <span>
              {manualBackupMutation.isPending
                ? 'Respaldando en la nube...'
                : 'Respaldar ahora en la nube'}
            </span>
          </button>
        }
      />

      {!isVerifiedSession && (
        <FeedbackBanner
          type="error"
          message="Inicia sesión con una cuenta de Google con correo verificado para operar la bóveda de respaldos en la nube."
        />
      )}

      {activeError && (
        <FeedbackBanner
          type="error"
          message={
            activeError instanceof Error
              ? activeError.message
              : 'Error consultando la bóveda de respaldos en la nube.'
          }
        />
      )}

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCell
          label="Último respaldo en la nube"
          value={
            latestBackup?.createdAt
              ? formatDateTime(latestBackup.createdAt)
              : configData?.lastBackupAt
                ? formatDateTime(configData.lastBackupAt)
                : 'Sin copias aún'
          }
          hint={
            latestBackup
              ? `${latestBackup.trigger === 'auto' ? 'Automático' : 'Manual'} · ${latestBackup.totalRecords} registros`
              : 'Ejecuta tu primera copia'
          }
          tone={latestBackup ? 'accent' : 'default'}
        />
        <StatCell
          label="Copias almacenadas"
          value={`${backups.length} / ${configData?.retentionCount ?? policyForm.retentionCount}`}
          hint="Retención rotativa automática"
        />
        <StatCell
          label="Frecuencia automática"
          value={
            policyForm.autoBackupEnabled
              ? policyForm.cadenceHours === 168
                ? 'Cada 7 días'
                : `Cada ${policyForm.cadenceHours} h`
              : 'Pausada'
          }
          hint={policyForm.autoBackupEnabled ? 'Protección continua activa' : 'Solo respaldos manuales'}
          tone={policyForm.autoBackupEnabled ? 'default' : 'alert'}
        />
        <StatCell
          label="Integridad SHA-256"
          value={
            latestBackup?.checksumSha256
              ? latestBackup.checksumSha256.slice(0, 12).toUpperCase()
              : 'Pendiente'
          }
          hint={
            latestBackup
              ? `${formatBytes(latestBackup.totalBytes)} respaldados`
              : 'Verificación criptográfica'
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Cloud Policy + Direct PostgreSQL Exports */}
        <div className="lg:col-span-5 space-y-6">
          <SurfaceCard className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-[#173C32]/12 pb-3">
              <RefreshCw className="w-4 h-4 text-[#7A5E26]" />
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                  Respaldo automático en la nube
                </h2>
                <p className="text-xs text-[#465850]">
                  Captura automática verificada de los registros ecuestres al iniciar jornada.
                </p>
              </div>
            </div>

            {configLoading ? (
              <SkeletonRows rows={3} />
            ) : (
              <div className="space-y-4">
                <label className="flex items-center justify-between gap-3 rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/45 px-3.5 py-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-[#102B25]">Activar respaldo automático</p>
                    <p className="text-xs text-[#465850]">
                      Guarda copias periódicas cuando la escuela supera la ventana configurada.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={policyForm.autoBackupEnabled}
                    onChange={(e) =>
                      setPolicyForm((prev) => ({ ...prev, autoBackupEnabled: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#173C32] shrink-0"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#465850] mb-1">
                      Frecuencia
                    </label>
                    <select
                      value={policyForm.cadenceHours}
                      onChange={(e) =>
                        setPolicyForm((prev) => ({
                          ...prev,
                          cadenceHours: Number(e.target.value),
                        }))
                      }
                      className="w-full min-h-[42px] rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                    >
                      <option value={6}>Cada 6 horas</option>
                      <option value={12}>Cada 12 horas</option>
                      <option value={24}>Diario (24 horas)</option>
                      <option value={168}>Semanal (7 días)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#465850] mb-1">
                      Retención en la nube
                    </label>
                    <select
                      value={policyForm.retentionCount}
                      onChange={(e) =>
                        setPolicyForm((prev) => ({
                          ...prev,
                          retentionCount: Number(e.target.value),
                        }))
                      }
                      className="w-full min-h-[42px] rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                    >
                      <option value={5}>Últimas 5 copias</option>
                      <option value={10}>Últimas 10 copias</option>
                      <option value={20}>Últimas 20 copias</option>
                      <option value={30}>Últimas 30 copias</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!isVerifiedSession || savePolicyMutation.isPending}
                  onClick={() => savePolicyMutation.mutate()}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 transition-colors"
                >
                  <Save className="w-4 h-4 text-[#D4B46A]" />
                  <span>
                    {savePolicyMutation.isPending
                      ? 'Guardando política...'
                      : 'Guardar política de respaldo'}
                  </span>
                </button>
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-[#173C32]/12 pb-3">
              <HardDriveDownload className="w-4 h-4 text-[#7A5E26]" />
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                  Exportación directa de base de datos
                </h2>
                <p className="text-xs text-[#465850]">
                  Descarga un archivo maestro con todas las tablas de PostgreSQL de tu escuela.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/45 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMediaInDirectExport}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIncludeMediaInDirectExport(checked);
                  setPolicyForm((prev) => ({ ...prev, includeMediaInExports: checked }));
                }}
                className="mt-0.5 h-4 w-4 accent-[#173C32] shrink-0"
              />
              <span className="text-xs text-[#252A28] leading-relaxed">
                Incluir fotografías y documentos adjuntos en JSON/SQL (genera archivos más pesados).
              </span>
            </label>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleExportJson}
                className="w-full min-h-[44px] flex items-center justify-between rounded-lg border border-[#173C32]/25 bg-white px-4 py-2.5 text-left hover:bg-[#EFE9DA]/50 disabled:opacity-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileJson className="w-4 h-4 text-[#7A5E26] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#102B25]">
                      {busyAction === 'json' ? 'Generando JSON...' : 'Exportar respaldo JSON completo'}
                    </p>
                    <p className="text-xs text-[#465850]">
                      Incluye metadatos, conteo por tabla y firma SHA-256.
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#173C32] shrink-0" />
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleExportExcel}
                className="w-full min-h-[44px] flex items-center justify-between rounded-lg border border-[#173C32]/25 bg-white px-4 py-2.5 text-left hover:bg-[#EFE9DA]/50 disabled:opacity-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-[#173C32] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#102B25]">
                      {busyAction === 'xlsx'
                        ? 'Generando libro Excel...'
                        : 'Exportar libro Excel (.xlsx)'}
                    </p>
                    <p className="text-xs text-[#465850]">
                      Una hoja por entidad ecuestre lista para auditoría y contabilidad.
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#173C32] shrink-0" />
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleExportSql}
                className="w-full min-h-[44px] flex items-center justify-between rounded-lg border border-[#173C32]/25 bg-white px-4 py-2.5 text-left hover:bg-[#EFE9DA]/50 disabled:opacity-50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileCode2 className="w-4 h-4 text-[#102B25] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#102B25]">
                      {busyAction === 'sql'
                        ? 'Generando script SQL...'
                        : 'Exportar script PostgreSQL (.sql)'}
                    </p>
                    <p className="text-xs text-[#465850]">
                      Sentencias INSERT transaccionales idempotentes para restauración directa.
                    </p>
                  </div>
                </div>
                <Download className="w-4 h-4 text-[#173C32] shrink-0" />
              </button>
            </div>
          </SurfaceCard>
        </div>

        {/* Right Column: Cloud Snapshot History + Local Integrity Verifier */}
        <div className="lg:col-span-7 space-y-6">
          <SurfaceCard className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#173C32]/14 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <DatabaseBackup className="w-4 h-4 text-[#7A5E26]" />
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                    Historial de copias en la nube
                  </h2>
                  <p className="text-xs text-[#465850]">
                    Instantáneas fragmentadas e indexadas con verificación de suma SHA-256.
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-[#465850] tabular-nums shrink-0">
                {backups.length} {backups.length === 1 ? 'copia' : 'copias'}
              </span>
            </div>

            {backupsLoading ? (
              <div className="p-5">
                <SkeletonRows rows={4} />
              </div>
            ) : backups.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Aún no hay copias en la nube"
                  description="Ejecuta tu primer respaldo manual o mantén activo el respaldo automático para proteger todos los registros ecuestres."
                  action={
                    <button
                      type="button"
                      disabled={!isVerifiedSession || manualBackupMutation.isPending}
                      onClick={() => manualBackupMutation.mutate()}
                      className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
                    >
                      <CloudUpload className="w-3.5 h-3.5 text-[#D4B46A]" />
                      <span>Crear primer respaldo</span>
                    </button>
                  }
                />
              </div>
            ) : (
              <>
                {/* Mobile Stacked List */}
                <div className="md:hidden divide-y divide-[#173C32]/12">
                  {backups.map((b) => (
                    <div key={b.backupId} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#102B25] tabular-nums">
                            {b.createdAt ? formatDateTime(b.createdAt) : 'Reciente'}
                          </p>
                          <p className="text-[#465850]">
                            {b.trigger === 'auto' ? 'Automático' : 'Manual'} · {b.createdByName}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-[#7A5E26]">
                          {b.checksumSha256.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-[#252A28] tabular-nums">
                        {b.totalRecords} registros · {formatBytes(b.totalBytes)} · {b.chunkCount}{' '}
                        {b.chunkCount === 1 ? 'bloque' : 'bloques'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleDownloadCloudBackup(b, 'json')}
                          className="inline-flex items-center gap-1 rounded border border-[#173C32]/25 bg-white px-2.5 py-1.5 font-medium text-[#102B25] hover:bg-[#EFE9DA]"
                        >
                          <FileJson className="w-3.5 h-3.5 text-[#7A5E26]" />
                          <span>JSON</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleDownloadCloudBackup(b, 'xlsx')}
                          className="inline-flex items-center gap-1 rounded border border-[#173C32]/25 bg-white px-2.5 py-1.5 font-medium text-[#102B25] hover:bg-[#EFE9DA]"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#173C32]" />
                          <span>Excel</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => setDeleteTarget(b)}
                          className="inline-flex items-center gap-1 rounded border border-[#9E2A2B]/25 bg-white px-2.5 py-1.5 font-medium text-[#9E2A2B] hover:bg-[#9E2A2B]/8 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#173C32]/15 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                        <th className="py-3 px-5 font-semibold">Fecha</th>
                        <th className="py-3 px-4 font-semibold">Origen</th>
                        <th className="py-3 px-4 font-semibold">Volumen</th>
                        <th className="py-3 px-4 font-semibold">SHA-256</th>
                        <th className="py-3 px-5 font-semibold text-right">Descargar / Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#173C32]/10">
                      {backups.map((b) => (
                        <tr key={b.backupId} className="hover:bg-[#EFE9DA]/45">
                          <td className="py-3.5 px-5 text-xs text-[#102B25] font-medium tabular-nums whitespace-nowrap">
                            {b.createdAt ? formatDateTime(b.createdAt) : 'Reciente'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#252A28]">
                            <p className="font-medium text-[#102B25]">
                              {b.trigger === 'auto' ? 'Automático' : 'Manual'}
                            </p>
                            <p className="text-[11px] text-[#465850] truncate max-w-[140px]">
                              {b.createdByName}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#252A28] tabular-nums whitespace-nowrap">
                            <p>{b.totalRecords} reg.</p>
                            <p className="text-[11px] text-[#465850]">{formatBytes(b.totalBytes)}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono text-[#7A5E26] whitespace-nowrap">
                            {b.checksumSha256.slice(0, 12)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleDownloadCloudBackup(b, 'json')}
                                title="Descargar copia JSON verificada"
                                className="inline-flex items-center gap-1 rounded border border-[#173C32]/25 bg-white px-2.5 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50"
                              >
                                <FileJson className="w-3.5 h-3.5 text-[#7A5E26]" />
                                <span>
                                  {busyAction === `${b.backupId}-json` ? '...' : 'JSON'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleDownloadCloudBackup(b, 'xlsx')}
                                title="Descargar libro Excel multi-hoja"
                                className="inline-flex items-center gap-1 rounded border border-[#173C32]/25 bg-white px-2.5 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5 text-[#173C32]" />
                                <span>
                                  {busyAction === `${b.backupId}-xlsx` ? '...' : 'Excel'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => setDeleteTarget(b)}
                                title="Eliminar copia de la nube"
                                aria-label="Eliminar copia de la nube"
                                className="inline-flex items-center justify-center rounded border border-[#9E2A2B]/25 bg-white p-1.5 text-[#9E2A2B] hover:bg-[#9E2A2B]/8 disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#7A5E26]" />
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                    Verificador de integridad local
                  </h2>
                  <p className="text-xs text-[#465850]">
                    Comprueba un archivo JSON exportado recalculando su firma SHA-256 en tu navegador.
                  </p>
                </div>
              </div>
              <div>
                <input
                  ref={verifyInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleVerifyLocalFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => verifyInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-md border border-[#173C32]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] transition-colors"
                >
                  <span>Seleccionar archivo .json</span>
                </button>
              </div>
            </div>

            {verification && (
              <div
                className={`rounded-lg border p-4 text-xs space-y-2 ${
                  verification.valid
                    ? 'border-[#173C32]/30 bg-[#173C32]/8 text-[#102B25]'
                    : 'border-[#9E2A2B]/35 bg-[#9E2A2B]/8 text-[#7F1D1D]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {verification.valid ? (
                    <CheckCircle2 className="w-4 h-4 text-[#173C32] shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#9E2A2B] shrink-0" />
                  )}
                  <span>
                    {verification.valid
                      ? 'Integridad verificada: el archivo coincide exactamente con su firma SHA-256.'
                      : 'Advertencia: la firma SHA-256 calculada no coincide con la declarada en el archivo.'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 tabular-nums">
                  <p>
                    <span className="text-[#465850]">Archivo:</span> {verification.filename}
                  </p>
                  <p>
                    <span className="text-[#465850]">Escuela:</span> {verification.schoolName}
                  </p>
                  <p>
                    <span className="text-[#465850]">Contenido:</span> {verification.totalRecords}{' '}
                    registros en {verification.tablesCount} tablas
                  </p>
                </div>
                <p className="font-mono text-[11px] break-all">
                  SHA-256 calculado: {verification.computedChecksum}
                </p>
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>

      {/* Audit Trail */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#173C32]/14">
          <h2 className="font-serif text-xl font-semibold text-[#102B25]">
            Auditoría de respaldos y exportaciones
          </h2>
          <p className="text-xs text-[#465850]">
            Trazabilidad inmutable de copias en la nube y descargas de base de datos en PostgreSQL.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#173C32]/15 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                <th className="py-3 px-5 font-semibold">Fecha y hora</th>
                <th className="py-3 px-5 font-semibold">Responsable</th>
                <th className="py-3 px-5 font-semibold">Operación</th>
                <th className="py-3 px-5 font-semibold">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#173C32]/10">
              {(auditData?.logs || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-[#465850]">
                    No se han registrado eventos de respaldo todavía.
                  </td>
                </tr>
              ) : (
                (auditData?.logs || []).map((log) => {
                  const totalRec = log.detailsJson?.totalRecords;
                  const checksum =
                    typeof log.detailsJson?.checksumSha256 === 'string'
                      ? log.detailsJson.checksumSha256.slice(0, 10)
                      : null;
                  return (
                    <tr key={log.id} className="hover:bg-[#EFE9DA]/45">
                      <td className="py-3 px-5 text-xs text-[#465850] tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-5 text-xs text-[#252A28]">
                        {log.actorEmail} ({ROLE_LABELS[log.actorRole || ''] || log.actorRole})
                      </td>
                      <td className="py-3 px-5 text-xs font-medium text-[#102B25]">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="py-3 px-5 text-xs text-[#465850] tabular-nums">
                        {typeof totalRec === 'number' ? `${totalRec} registros` : '—'}
                        {checksum ? ` · ${checksum}` : ''}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteBackupMutation.mutate(deleteTarget.backupId);
          }
        }}
        title="Eliminar copia en la nube"
        description={
          deleteTarget
            ? `¿Deseas eliminar permanentemente la copia del ${
                deleteTarget.createdAt ? formatDateTime(deleteTarget.createdAt) : deleteTarget.backupId
              } (${deleteTarget.totalRecords} registros)? Esta acción no afecta tus datos actuales en PostgreSQL.`
            : ''
        }
        confirmLabel="Eliminar copia"
        loading={deleteBackupMutation.isPending}
        danger
      />
    </div>
  );
};
