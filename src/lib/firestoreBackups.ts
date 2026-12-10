import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase.ts';
import { apiRequest } from './api.ts';
import { sha256HexBrowser, stableStringify } from './stableHash.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  throw new Error(serialized);
}

let connectionVerified = false;
export async function testConnection(): Promise<void> {
  if (connectionVerified) return;
  connectionVerified = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifica la configuración de Firebase Cloud Firestore; el cliente está sin conexión.');
    }
    // Other errors (e.g., permission-denied on default-deny test doc) confirm network reachability.
  }
}

void testConnection();

export interface CloudBackupConfig {
  schoolKey: string;
  schoolId: number;
  schoolName: string;
  ownerUid: string;
  autoBackupEnabled: boolean;
  cadenceHours: number;
  retentionCount: number;
  includeMediaInExports: boolean;
  lastBackupId?: string;
  lastBackupChecksum?: string;
  lastBackupTrigger?: 'auto' | 'manual' | 'none';
  lastTotalRecords?: number;
  lastBackupAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CloudBackupManifest {
  backupId: string;
  schoolKey: string;
  schoolId: number;
  schoolName: string;
  trigger: 'auto' | 'manual';
  status: 'completed' | 'archived';
  createdByUid: string;
  createdByName: string;
  checksumSha256: string;
  chunkCount: number;
  totalBytes: number;
  totalRecords: number;
  tableCounts: Record<string, number>;
  createdAt: string | null;
}

export interface DatabaseSnapshotResponse {
  metadata: {
    schemaVersion: string;
    engine: string;
    schoolId: number;
    schoolName: string;
    exportedAt: string;
    exportedBy: string;
    includeMedia: boolean;
    totalRecords: number;
    totalBytes: number;
    checksumSha256: string;
  };
  tableCounts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}

function toIsoString(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

export function makeSchoolKey(schoolId: number): string {
  return `school_${Math.max(1, Math.trunc(schoolId))}`;
}

function clampInt(value: number, min: number, max: number): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function sanitizeSchoolName(name: string): string {
  const cleaned = (name || 'Escuela EQUUS').trim();
  return (cleaned || 'Escuela EQUUS').slice(0, 160);
}

function sanitizeUserName(name: string): string {
  const cleaned = (name || 'Administrador EQUUS').trim();
  return (cleaned || 'Administrador EQUUS').slice(0, 140);
}

/**
 * Splits normalized table rows into bounded chunks guaranteed to comply with
 * firebase-blueprint.json (`rows.length <= 150`) and Firestore's 1MB document limit.
 */
function buildSnapshotChunks(tables: Record<string, Record<string, unknown>[]>) {
  const MAX_ROWS_PER_CHUNK = 120;
  const MAX_BYTES_PER_CHUNK = 520_000;

  const chunks: Array<{
    tableName: string;
    rows: Record<string, unknown>[];
  }> = [];

  for (const [tableName, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows) || rows.length === 0) continue;

    let currentRows: Record<string, unknown>[] = [];
    let currentBytes = 0;

    for (const row of rows) {
      const rowStr = JSON.stringify(row);
      const rowBytes = rowStr.length + 16;

      if (
        currentRows.length > 0 &&
        (currentRows.length >= MAX_ROWS_PER_CHUNK || currentBytes + rowBytes > MAX_BYTES_PER_CHUNK)
      ) {
        chunks.push({ tableName, rows: currentRows });
        currentRows = [];
        currentBytes = 0;
      }

      currentRows.push(row);
      currentBytes += rowBytes;
    }

    if (currentRows.length > 0) {
      chunks.push({ tableName, rows: currentRows });
    }
  }

  if (chunks.length === 0) {
    chunks.push({ tableName: 'schools', rows: [] });
  }

  return chunks;
}

export async function getOrInitBackupConfig(
  schoolId: number,
  schoolName: string
): Promise<CloudBackupConfig> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sesión de Firebase no iniciada.');
  }
  const schoolKey = makeSchoolKey(schoolId);
  const path = `backupConfigs/${schoolKey}`;
  const ref = doc(db, 'backupConfigs', schoolKey);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        schoolKey: String(d.schoolKey || schoolKey),
        schoolId: Number(d.schoolId || schoolId),
        schoolName: String(d.schoolName || schoolName),
        ownerUid: String(d.ownerUid || currentUser.uid),
        autoBackupEnabled: Boolean(d.autoBackupEnabled),
        cadenceHours: Number(d.cadenceHours || 24),
        retentionCount: Number(d.retentionCount || 10),
        includeMediaInExports: Boolean(d.includeMediaInExports),
        lastBackupId: d.lastBackupId ? String(d.lastBackupId) : undefined,
        lastBackupChecksum: d.lastBackupChecksum ? String(d.lastBackupChecksum) : undefined,
        lastBackupTrigger: (d.lastBackupTrigger as 'auto' | 'manual' | 'none') || 'none',
        lastTotalRecords: typeof d.lastTotalRecords === 'number' ? d.lastTotalRecords : undefined,
        lastBackupAt: toIsoString(d.lastBackupAt),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    }

    const initialPayload = {
      schoolKey,
      schoolId: Math.trunc(schoolId),
      schoolName: sanitizeSchoolName(schoolName),
      ownerUid: currentUser.uid,
      autoBackupEnabled: true,
      cadenceHours: 24,
      retentionCount: 10,
      includeMediaInExports: false,
      lastBackupTrigger: 'none' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, initialPayload);

    return {
      schoolKey,
      schoolId: Math.trunc(schoolId),
      schoolName: initialPayload.schoolName,
      ownerUid: currentUser.uid,
      autoBackupEnabled: true,
      cadenceHours: 24,
      retentionCount: 10,
      includeMediaInExports: false,
      lastBackupTrigger: 'none',
      lastBackupAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBackupConfig(
  schoolId: number,
  schoolName: string,
  patch: {
    autoBackupEnabled: boolean;
    cadenceHours: number;
    retentionCount: number;
    includeMediaInExports: boolean;
  }
): Promise<void> {
  const schoolKey = makeSchoolKey(schoolId);
  const path = `backupConfigs/${schoolKey}`;

  // Ensure config exists first
  await getOrInitBackupConfig(schoolId, schoolName);

  try {
    await updateDoc(doc(db, 'backupConfigs', schoolKey), {
      schoolName: sanitizeSchoolName(schoolName),
      autoBackupEnabled: Boolean(patch.autoBackupEnabled),
      cadenceHours: clampInt(patch.cadenceHours, 1, 720),
      retentionCount: clampInt(patch.retentionCount, 1, 50),
      includeMediaInExports: Boolean(patch.includeMediaInExports),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await apiRequest('/api/backups/audit', {
    method: 'POST',
    body: JSON.stringify({
      action: 'CLOUD_BACKUP_CONFIG_UPDATED',
      details: {
        autoBackupEnabled: Boolean(patch.autoBackupEnabled),
        cadenceHours: clampInt(patch.cadenceHours, 1, 720),
        retentionCount: clampInt(patch.retentionCount, 1, 50),
      },
    }),
  });
}

export async function listCloudBackups(schoolId: number): Promise<CloudBackupManifest[]> {
  const schoolKey = makeSchoolKey(schoolId);
  const path = `backupConfigs/${schoolKey}/cloudBackups`;
  try {
    const q = query(
      collection(db, 'backupConfigs', schoolKey, 'cloudBackups'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        backupId: String(data.backupId || d.id),
        schoolKey: String(data.schoolKey || schoolKey),
        schoolId: Number(data.schoolId || schoolId),
        schoolName: String(data.schoolName || ''),
        trigger: (data.trigger === 'auto' ? 'auto' : 'manual') as 'auto' | 'manual',
        status: (data.status === 'archived' ? 'archived' : 'completed') as 'completed' | 'archived',
        createdByUid: String(data.createdByUid || ''),
        createdByName: String(data.createdByName || ''),
        checksumSha256: String(data.checksumSha256 || ''),
        chunkCount: Number(data.chunkCount || 0),
        totalBytes: Number(data.totalBytes || 0),
        totalRecords: Number(data.totalRecords || 0),
        tableCounts: (data.tableCounts || {}) as Record<string, number>,
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function deleteBackupChunksAndDoc(schoolKey: string, backupId: string): Promise<void> {
  const chunksPath = `backupConfigs/${schoolKey}/cloudBackups/${backupId}/chunks`;
  const manifestPath = `backupConfigs/${schoolKey}/cloudBackups/${backupId}`;

  let chunkDocs: Array<{ id: string }> = [];
  try {
    const chunkSnap = await getDocs(
      query(collection(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId, 'chunks'), limit(500))
    );
    chunkDocs = chunkSnap.docs.map((d) => ({ id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  // Delete chunks in bounded batches
  const BATCH_LIMIT = 350;
  for (let i = 0; i < chunkDocs.length; i += BATCH_LIMIT) {
    const slice = chunkDocs.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const c of slice) {
      batch.delete(doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId, 'chunks', c.id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }
  }

  try {
    await deleteDoc(doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, manifestPath);
  }
}

export async function deleteCloudBackup(schoolId: number, backupId: string): Promise<void> {
  const schoolKey = makeSchoolKey(schoolId);
  await deleteBackupChunksAndDoc(schoolKey, backupId);

  await apiRequest('/api/backups/audit', {
    method: 'POST',
    body: JSON.stringify({
      action: 'CLOUD_BACKUP_DELETED',
      backupId,
      details: { schoolId },
    }),
  });
}

async function pruneOldBackups(schoolId: number, retentionCount: number): Promise<number> {
  const backups = await listCloudBackups(schoolId);
  const keep = clampInt(retentionCount, 1, 50);
  if (backups.length <= keep) return 0;

  const schoolKey = makeSchoolKey(schoolId);
  const toRemove = backups.slice(keep);
  for (const b of toRemove) {
    await deleteBackupChunksAndDoc(schoolKey, b.backupId);
  }
  return toRemove.length;
}

export async function createCloudBackupSnapshot(params: {
  schoolId: number;
  schoolName: string;
  userName: string;
  trigger: 'auto' | 'manual';
}): Promise<CloudBackupManifest> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión con Google para respaldar en la nube.');
  }

  const config = await getOrInitBackupConfig(params.schoolId, params.schoolName);
  const schoolKey = config.schoolKey;

  // Fetch clean snapshot without heavy inline base64 blobs so cloud chunks stay lightweight
  const snapshot = await apiRequest<DatabaseSnapshotResponse>('/api/backups/snapshot?includeMedia=0');

  const chunks = buildSnapshotChunks(snapshot.tables);
  if (chunks.length > 500) {
    throw new Error('El volumen de registros excede el límite máximo de 500 fragmentos por respaldo.');
  }

  const backupId = `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const manifestRef = doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId);
  const manifestPath = `backupConfigs/${schoolKey}/cloudBackups/${backupId}`;

  const manifestData = {
    backupId,
    schoolKey,
    schoolId: Math.trunc(params.schoolId),
    schoolName: sanitizeSchoolName(params.schoolName),
    trigger: params.trigger,
    status: 'completed' as const,
    createdByUid: currentUser.uid,
    createdByName: sanitizeUserName(params.userName),
    checksumSha256: snapshot.metadata.checksumSha256,
    chunkCount: chunks.length,
    totalBytes: Math.trunc(snapshot.metadata.totalBytes),
    totalRecords: Math.trunc(snapshot.metadata.totalRecords),
    tableCounts: snapshot.tableCounts,
    createdAt: serverTimestamp(),
  };

  // Write manifest + chunks safely within Firestore batch limits (<= 350 ops per batch)
  const totalChunks = chunks.length;
  const FIRST_BATCH_CHUNK_LIMIT = 300;

  try {
    const firstBatch = writeBatch(db);
    firstBatch.set(manifestRef, manifestData);

    const firstSlice = chunks.slice(0, FIRST_BATCH_CHUNK_LIMIT);
    firstSlice.forEach((chunk, index) => {
      const chunkId = `chunk_${String(index).padStart(4, '0')}`;
      const chunkRef = doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId, 'chunks', chunkId);
      firstBatch.set(chunkRef, {
        backupId,
        schoolKey,
        tableName: chunk.tableName,
        chunkIndex: index,
        totalChunks,
        createdByUid: currentUser.uid,
        rows: chunk.rows,
        createdAt: serverTimestamp(),
      });
    });

    await firstBatch.commit();

    for (let offset = FIRST_BATCH_CHUNK_LIMIT; offset < chunks.length; offset += FIRST_BATCH_CHUNK_LIMIT) {
      const batch = writeBatch(db);
      const slice = chunks.slice(offset, offset + FIRST_BATCH_CHUNK_LIMIT);
      slice.forEach((chunk, localIdx) => {
        const chunkIndex = offset + localIdx;
        const chunkId = `chunk_${String(chunkIndex).padStart(4, '0')}`;
        const chunkRef = doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId, 'chunks', chunkId);
        batch.set(chunkRef, {
          backupId,
          schoolKey,
          tableName: chunk.tableName,
          chunkIndex,
          totalChunks,
          createdByUid: currentUser.uid,
          rows: chunk.rows,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, manifestPath);
  }

  try {
    await updateDoc(doc(db, 'backupConfigs', schoolKey), {
      schoolName: sanitizeSchoolName(params.schoolName),
      lastBackupId: backupId,
      lastBackupChecksum: snapshot.metadata.checksumSha256,
      lastBackupTrigger: params.trigger,
      lastTotalRecords: Math.trunc(snapshot.metadata.totalRecords),
      lastBackupAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `backupConfigs/${schoolKey}`);
  }

  // Enforce retention count
  await pruneOldBackups(params.schoolId, config.retentionCount);

  await apiRequest('/api/backups/audit', {
    method: 'POST',
    body: JSON.stringify({
      action: params.trigger === 'auto' ? 'CLOUD_BACKUP_AUTO' : 'CLOUD_BACKUP_MANUAL',
      backupId,
      details: {
        schoolId: params.schoolId,
        totalRecords: snapshot.metadata.totalRecords,
        totalBytes: snapshot.metadata.totalBytes,
        chunkCount: chunks.length,
        checksumSha256: snapshot.metadata.checksumSha256,
      },
    }),
  });

  return {
    backupId,
    schoolKey,
    schoolId: Math.trunc(params.schoolId),
    schoolName: sanitizeSchoolName(params.schoolName),
    trigger: params.trigger,
    status: 'completed',
    createdByUid: currentUser.uid,
    createdByName: sanitizeUserName(params.userName),
    checksumSha256: snapshot.metadata.checksumSha256,
    chunkCount: chunks.length,
    totalBytes: snapshot.metadata.totalBytes,
    totalRecords: snapshot.metadata.totalRecords,
    tableCounts: snapshot.tableCounts,
    createdAt: new Date().toISOString(),
  };
}

export async function downloadCloudBackupData(
  schoolId: number,
  backupId: string
): Promise<{
  manifest: CloudBackupManifest;
  tables: Record<string, Record<string, unknown>[]>;
  computedChecksum: string;
  integrityVerified: boolean;
}> {
  const schoolKey = makeSchoolKey(schoolId);
  const manifestPath = `backupConfigs/${schoolKey}/cloudBackups/${backupId}`;
  const chunksPath = `${manifestPath}/chunks`;

  let manifest: CloudBackupManifest;
  try {
    const snap = await getDoc(doc(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId));
    if (!snap.exists()) {
      throw new Error('Respaldo en la nube no encontrado.');
    }
    const data = snap.data();
    manifest = {
      backupId: String(data.backupId || snap.id),
      schoolKey: String(data.schoolKey || schoolKey),
      schoolId: Number(data.schoolId || schoolId),
      schoolName: String(data.schoolName || ''),
      trigger: data.trigger === 'auto' ? 'auto' : 'manual',
      status: data.status === 'archived' ? 'archived' : 'completed',
      createdByUid: String(data.createdByUid || ''),
      createdByName: String(data.createdByName || ''),
      checksumSha256: String(data.checksumSha256 || ''),
      chunkCount: Number(data.chunkCount || 0),
      totalBytes: Number(data.totalBytes || 0),
      totalRecords: Number(data.totalRecords || 0),
      tableCounts: (data.tableCounts || {}) as Record<string, number>,
      createdAt: toIsoString(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, manifestPath);
  }

  let chunkDocs: Array<{
    tableName: string;
    chunkIndex: number;
    rows: Record<string, unknown>[];
  }> = [];
  try {
    const chunkSnap = await getDocs(
      query(
        collection(db, 'backupConfigs', schoolKey, 'cloudBackups', backupId, 'chunks'),
        orderBy('chunkIndex', 'asc'),
        limit(500)
      )
    );
    chunkDocs = chunkSnap.docs.map((d) => {
      const c = d.data();
      return {
        tableName: String(c.tableName || ''),
        chunkIndex: Number(c.chunkIndex || 0),
        rows: Array.isArray(c.rows) ? (c.rows as Record<string, unknown>[]) : [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const tableName of Object.keys(manifest.tableCounts)) {
    tables[tableName] = [];
  }

  for (const chunk of chunkDocs) {
    if (!tables[chunk.tableName]) {
      tables[chunk.tableName] = [];
    }
    tables[chunk.tableName].push(...chunk.rows);
  }

  const computedChecksum = await sha256HexBrowser(stableStringify(tables));
  const integrityVerified = computedChecksum === manifest.checksumSha256;

  return {
    manifest,
    tables,
    computedChecksum,
    integrityVerified,
  };
}

let autoBackupInFlight = false;
let lastAutoCheckSchoolId: number | null = null;

export async function runAutoBackupIfDue(params: {
  schoolId: number;
  schoolName: string;
  userName: string;
}): Promise<{ ran: boolean; backup?: CloudBackupManifest }> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return { ran: false };
  }
  if (autoBackupInFlight || lastAutoCheckSchoolId === params.schoolId) {
    return { ran: false };
  }

  autoBackupInFlight = true;
  lastAutoCheckSchoolId = params.schoolId;

  try {
    const config = await getOrInitBackupConfig(params.schoolId, params.schoolName);
    if (!config.autoBackupEnabled) {
      return { ran: false };
    }

    const cadenceMs = Math.max(1, config.cadenceHours) * 60 * 60 * 1000;
    const lastMs = config.lastBackupAt ? new Date(config.lastBackupAt).getTime() : 0;
    const isDue = !lastMs || Number.isNaN(lastMs) || Date.now() - lastMs >= cadenceMs;

    if (!isDue) {
      return { ran: false };
    }

    const backup = await createCloudBackupSnapshot({
      schoolId: params.schoolId,
      schoolName: params.schoolName,
      userName: params.userName,
      trigger: 'auto',
    });

    return { ran: true, backup };
  } catch (err) {
    console.warn('Auto backup background check skipped:', err);
    return { ran: false };
  } finally {
    autoBackupInFlight = false;
  }
}
