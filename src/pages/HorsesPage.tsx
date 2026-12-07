import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, FileText, Pencil, Plus, Search } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatDate,
  formatDateTime,
  HEALTH_TYPE_LABELS,
  HORSE_STATUS_LABELS,
  isSafeClientUrl,
  toLocalDateInput,
} from '../lib/formatters.ts';
import {
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  PhotoUploadField,
  ProfileMonogram,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

const horseSchema = z.object({
  name: z.string().min(2, 'Nombre requerido'),
  breed: z.string().min(2, 'Raza requerida'),
  sex: z.enum(['Yegua', 'Caballo', 'Potro', 'Castrado']),
  birthDate: z.string().optional(),
  identificationCode: z.string().min(2, 'Código requerido'),
  microchip: z.string().optional(),
  coatColor: z.string().optional(),
  status: z.enum(['available', 'resting', 'medical_leave', 'retired']),
  maxDailyHours: z.number().min(0.5, 'Mínimo 0.5h').max(8, 'Máximo 8h'),
  observations: z.string().optional(),
  photoUrl: z.string().optional(),
});

type HorseFormValues = z.infer<typeof horseSchema>;

const HORSE_DOC_TYPES = [
  'Pasaporte equino',
  'Certificado sanitario',
  'Registro de propiedad',
  'Póliza / Seguro',
  'Otro',
];

interface HorseRow {
  id: number;
  name: string;
  photoUrl: string | null;
  breed: string;
  sex: string;
  birthDate: string | null;
  identificationCode: string;
  microchip: string | null;
  coatColor: string | null;
  status: string;
  maxDailyHours: string;
  observations: string | null;
}

interface HorseDetailResponse {
  horse: HorseRow;
  healthRecords: Array<{
    id: number;
    recordType: string;
    title: string;
    recordDate: string;
    nextDueDate: string | null;
    providerName: string | null;
    notes: string | null;
    documentUrl?: string | null;
  }>;
  restrictions: Array<{
    id: number;
    restrictionType: string;
    description: string;
    maxRiderWeightKg: number | null;
    minRiderLevel: string | null;
    active: boolean;
  }>;
  documents: Array<{ id: number; title: string; docType: string; fileUrl: string; createdAt?: string }>;
  activities: Array<{ id: number; activityDate: string; durationMinutes: number; notes: string | null }>;
  upcomingBookings: Array<{
    bookingId: number;
    lessonTitle: string;
    startAt: string;
    endAt: string;
    studentName: string;
  }>;
}

export const HorsesPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('id') ? Number(searchParams.get('id')) : null;

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHorseId, setEditingHorseId] = useState<number | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [restrictionOpen, setRestrictionOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [healthForm, setHealthForm] = useState({
    recordType: 'vaccination',
    title: '',
    recordDate: toLocalDateInput(),
    nextDueDate: '',
    providerName: '',
    notes: '',
    documentUrl: '',
  });

  const [restrictionForm, setRestrictionForm] = useState({
    restrictionType: 'Carga / Nivel',
    description: '',
    maxRiderWeightKg: '',
    minRiderLevel: '',
  });

  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState(HORSE_DOC_TYPES[0]);
  const [docUrl, setDocUrl] = useState('');

  const canManage = me?.role === 'owner' || me?.role === 'admin';

  const { data, isLoading, isError, error } = useQuery<{ horses: HorseRow[] }>({
    queryKey: ['horses', q, statusFilter],
    queryFn: () =>
      apiRequest(`/api/horses?q=${encodeURIComponent(q)}&status=${encodeURIComponent(statusFilter)}`),
  });

  const { data: detail, isLoading: detailLoading } = useQuery<HorseDetailResponse>({
    queryKey: ['horse-detail', selectedId],
    queryFn: () => apiRequest(`/api/horses/${selectedId}`),
    enabled: !!selectedId,
  });

  const form = useForm<HorseFormValues>({
    resolver: zodResolver(horseSchema),
    defaultValues: {
      name: '',
      breed: '',
      sex: 'Caballo',
      birthDate: '',
      identificationCode: '',
      microchip: '',
      coatColor: '',
      status: 'available',
      maxDailyHours: 3,
      observations: '',
      photoUrl: '',
    },
  });

  const openCreateModal = () => {
    setEditingHorseId(null);
    form.reset({
      name: '',
      breed: '',
      sex: 'Caballo',
      birthDate: '',
      identificationCode: '',
      microchip: '',
      coatColor: '',
      status: 'available',
      maxDailyHours: 3,
      observations: '',
      photoUrl: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (h: HorseRow) => {
    setEditingHorseId(h.id);
    form.reset({
      name: h.name,
      breed: h.breed,
      sex: (h.sex as 'Yegua' | 'Caballo' | 'Potro' | 'Castrado') || 'Caballo',
      birthDate: h.birthDate || '',
      identificationCode: h.identificationCode,
      microchip: h.microchip || '',
      coatColor: h.coatColor || '',
      status: (h.status as 'available' | 'resting' | 'medical_leave' | 'retired') || 'available',
      maxDailyHours: Number(h.maxDailyHours) || 3,
      observations: h.observations || '',
      photoUrl: h.photoUrl || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (vals: HorseFormValues) => {
      if (editingHorseId) {
        return apiRequest(`/api/horses/${editingHorseId}`, {
          method: 'PATCH',
          body: JSON.stringify(vals),
        });
      }
      return apiRequest('/api/horses', { method: 'POST', body: JSON.stringify(vals) });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingHorseId);
      setModalOpen(false);
      setEditingHorseId(null);
      form.reset();
      setFeedback({
        msg: wasEdit ? 'Ficha del caballo actualizada.' : 'Caballo registrado en el establo.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      apiRequest(`/api/horses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Estado del caballo actualizado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addHealthMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/horses/${selectedId}/health`, {
        method: 'POST',
        body: JSON.stringify({
          ...healthForm,
          nextDueDate: healthForm.nextDueDate || null,
          providerName: healthForm.providerName || null,
          notes: healthForm.notes || null,
          documentUrl: healthForm.documentUrl || null,
        }),
      }),
    onSuccess: () => {
      setHealthOpen(false);
      setHealthForm({
        recordType: 'vaccination',
        title: '',
        recordDate: toLocalDateInput(),
        nextDueDate: '',
        providerName: '',
        notes: '',
        documentUrl: '',
      });
      setFeedback({ msg: 'Registro sanitario administrativo guardado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addRestrictionMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/horses/${selectedId}/restrictions`, {
        method: 'POST',
        body: JSON.stringify({
          restrictionType: restrictionForm.restrictionType,
          description: restrictionForm.description,
          maxRiderWeightKg: restrictionForm.maxRiderWeightKg
            ? Number(restrictionForm.maxRiderWeightKg)
            : null,
          minRiderLevel: restrictionForm.minRiderLevel || null,
        }),
      }),
    onSuccess: () => {
      setRestrictionOpen(false);
      setRestrictionForm({
        restrictionType: 'Carga / Nivel',
        description: '',
        maxRiderWeightKg: '',
        minRiderLevel: '',
      });
      setFeedback({ msg: 'Restricción agregada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const toggleRestrictionMutation = useMutation({
    mutationFn: ({ restrictionId, active }: { restrictionId: number; active: boolean }) =>
      apiRequest(`/api/horses/${selectedId}/restrictions/${restrictionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Estado de restricción actualizado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addDocMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/horses/${selectedId}/documents`, {
        method: 'POST',
        body: JSON.stringify({ title: docTitle, docType, fileUrl: docUrl }),
      }),
    onSuccess: () => {
      setDocTitle('');
      setDocUrl('');
      setFeedback({ msg: 'Documento asociado al caballo.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['horse-detail', selectedId] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const horses = data?.horses || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caballos"
        subtitle="Fichas equinas, registro administrativo de salud, restricciones, horas de actividad y disponibilidad."
        action={
          canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#D4B46A]" />
              <span>Registrar caballo</span>
            </button>
          )
        }
      />

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {isError && (
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar caballos.'} type="error" />
      )}

      <div className={`flex-col sm:flex-row gap-2.5 sm:gap-3 ${selectedId ? 'hidden lg:flex' : 'flex'}`}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, raza o código..."
            className="w-full min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
        >
          <option value="">Todos los estados</option>
          <option value="available">Disponible</option>
          <option value="resting">En descanso</option>
          <option value="medical_leave">Reposo sanitario</option>
          <option value="retired">Retirado</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={selectedId ? 'hidden lg:block lg:col-span-5' : 'lg:col-span-12'}>
          {isLoading ? (
            <SkeletonRows rows={5} />
          ) : horses.length === 0 ? (
            <EmptyState
              title="Sin caballos registrados"
              description="Registra los ejemplares de la escuela para asignarlos a clases y controlar su carga diaria."
              action={
                canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3]"
                  >
                    Registrar primer caballo
                  </button>
                )
              }
            />
          ) : (
            <SurfaceCard className="divide-y divide-[#173C32]/10 overflow-hidden">
              {horses.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSearchParams({ id: String(h.id) })}
                  className={`w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors ${
                    selectedId === h.id ? 'bg-[#EFE9DA]' : 'hover:bg-[#EFE9DA]/60'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ProfileMonogram name={h.name} photoUrl={h.photoUrl} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#102B25] truncate">{h.name}</p>
                      <p className="text-xs text-[#465850] mt-0.5 truncate">
                        {h.breed} · {h.sex} · Cód. {h.identificationCode}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      h.status === 'available'
                        ? 'text-[#173C32]'
                        : h.status === 'medical_leave'
                          ? 'text-[#9E2A2B]'
                          : 'text-[#465850]'
                    }`}
                  >
                    {HORSE_STATUS_LABELS[h.status] || h.status}
                  </span>
                </button>
              ))}
            </SurfaceCard>
          )}
        </div>

        {selectedId && (
          <SurfaceCard className="lg:col-span-7 p-4 sm:p-6 space-y-6">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="lg:hidden inline-flex items-center gap-2 min-h-[42px] px-3 -ml-1 rounded-lg text-xs font-semibold text-[#173C32] bg-[#EFE9DA]/80 hover:bg-[#EFE9DA] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a caballos</span>
            </button>
            {detailLoading || !detail ? (
              <SkeletonRows rows={4} />
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#173C32]/14 pb-5">
                  <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                    <ProfileMonogram name={detail.horse.name} photoUrl={detail.horse.photoUrl} size="lg" />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] truncate">
                        {detail.horse.name}
                      </h2>
                      <p className="text-xs text-[#465850] mt-1 leading-relaxed">
                        {detail.horse.breed} · {detail.horse.sex} · Capa {detail.horse.coatColor || 'N/D'} · Máx.{' '}
                        {detail.horse.maxDailyHours}h/día
                      </p>
                      {detail.horse.microchip && (
                        <p className="text-xs text-[#465850] font-mono mt-0.5 truncate">
                          Microchip: {detail.horse.microchip}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(detail.horse)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <select
                          value={detail.horse.status}
                          onChange={(e) =>
                            statusMutation.mutate({ id: detail.horse.id, status: e.target.value })
                          }
                          className="min-h-[40px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#1B221F]"
                        >
                          <option value="available">Disponible</option>
                          <option value="resting">En descanso</option>
                          <option value="medical_leave">Reposo sanitario</option>
                          <option value="retired">Retirado</option>
                        </select>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setSearchParams({})}
                      className="hidden lg:inline-flex items-center min-h-[40px] px-2 text-xs text-[#465850] hover:text-[#102B25] ml-1"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>

                {detail.horse.observations && (
                  <p className="text-sm text-[#252A28]">{detail.horse.observations}</p>
                )}

                {/* Administrative Health Records */}
                <div className="pt-4 border-t border-[#173C32]/14 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <h3 className="text-sm font-semibold text-[#102B25]">
                        Historial administrativo de salud
                      </h3>
                      <p className="text-[11px] text-[#465850]">
                        Vacunaciones, desparasitaciones, herrajes y controles administrativos
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setHealthOpen(true)}
                        className="self-start sm:self-auto min-h-[40px] rounded-lg border border-[#173C32]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap"
                      >
                        Agregar registro
                      </button>
                    )}
                  </div>

                  {detail.healthRecords.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin registros sanitarios administrativos.</p>
                  ) : (
                    <div className="divide-y divide-[#173C32]/10">
                      {detail.healthRecords.map((rec) => (
                        <div key={rec.id} className="py-2.5 text-xs flex justify-between gap-3">
                          <div>
                            <p className="font-medium text-[#102B25]">
                              {HEALTH_TYPE_LABELS[rec.recordType] || rec.recordType} · {rec.title}
                            </p>
                            <p className="text-[#465850] mt-0.5">
                              {rec.providerName || 'Proveedor no especificado'}
                              {rec.notes ? ` · ${rec.notes}` : ''}
                            </p>
                            {rec.documentUrl && isSafeClientUrl(rec.documentUrl) && (
                              <a
                                href={rec.documentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#173C32] hover:underline mt-0.5 font-medium"
                              >
                                <span>Ver respaldo</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <div className="text-right tabular-nums shrink-0 text-[#465850]">
                            <p>{formatDate(rec.recordDate)}</p>
                            {rec.nextDueDate && <p>Próx: {formatDate(rec.nextDueDate)}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Restrictions */}
                <div className="pt-4 border-t border-[#173C32]/14 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#102B25]">Restricciones de uso</h3>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setRestrictionOpen(true)}
                        className="rounded-md border border-[#252A28]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA]"
                      >
                        Añadir restricción
                      </button>
                    )}
                  </div>
                  {detail.restrictions.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin restricciones registradas.</p>
                  ) : (
                    <div className="divide-y divide-[#173C32]/10">
                      {detail.restrictions.map((r) => (
                        <div
                          key={r.id}
                          className={`text-xs py-2 flex items-start justify-between gap-3 ${
                            r.active ? '' : 'opacity-60'
                          }`}
                        >
                          <div>
                            <span className="font-medium text-[#102B25]">{r.restrictionType}:</span>{' '}
                            <span className="text-[#252A28]">{r.description}</span>
                            {r.maxRiderWeightKg && (
                              <span className="text-[#465850]"> · Máx. {r.maxRiderWeightKg} kg</span>
                            )}
                            {r.minRiderLevel && (
                              <span className="text-[#465850]"> · Nivel mín. {r.minRiderLevel}</span>
                            )}
                            <span className="text-[#465850]"> · {r.active ? 'Activa' : 'Inactiva'}</span>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              disabled={toggleRestrictionMutation.isPending}
                              onClick={() =>
                                toggleRestrictionMutation.mutate({
                                  restrictionId: r.id,
                                  active: !r.active,
                                })
                              }
                              className="text-xs font-medium text-[#173C32] hover:underline shrink-0"
                            >
                              {r.active ? 'Desactivar' : 'Reactivar'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Horse Documents */}
                <div className="pt-4 border-t border-[#173C32]/14 space-y-3">
                  <h3 className="text-sm font-semibold text-[#102B25]">Documentos equinos</h3>
                  {detail.documents.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin documentos registrados.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.documents.map((d) => (
                        <div key={d.id} className="flex items-center justify-between text-xs gap-2 py-1">
                          <span className="flex items-center gap-1.5 text-[#252A28] truncate">
                            <FileText className="w-3.5 h-3.5 text-[#7A5E26] shrink-0" />
                            <span className="truncate">
                              {d.title} ({d.docType})
                            </span>
                          </span>
                          {isSafeClientUrl(d.fileUrl) && (
                            <a
                              href={d.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#173C32] hover:underline font-medium shrink-0"
                            >
                              <span>Abrir</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canManage && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                      <input
                        type="text"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Título documento"
                        className="min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E]"
                      />
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F]"
                      >
                        {HORSE_DOC_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        type="url"
                        value={docUrl}
                        onChange={(e) => setDocUrl(e.target.value)}
                        placeholder="https://... archivo"
                        className="min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E]"
                      />
                      <button
                        type="button"
                        disabled={!docTitle.trim() || !docUrl.trim() || addDocMutation.isPending}
                        onClick={() => addDocMutation.mutate()}
                        className="min-h-[42px] rounded-lg border border-[#173C32]/30 bg-white px-3 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap"
                      >
                        {addDocMutation.isPending ? 'Guardando...' : 'Agregar doc.'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Availability Calendar & Activity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#173C32]/14">
                  <div>
                    <h3 className="text-sm font-semibold text-[#102B25] mb-2">
                      Agenda asignada (disponibilidad)
                    </h3>
                    {detail.upcomingBookings.length === 0 ? (
                      <p className="text-xs text-[#465850]">Libre de asignaciones próximas.</p>
                    ) : (
                      <div className="space-y-2">
                        {detail.upcomingBookings.map((b) => (
                          <div key={b.bookingId} className="text-xs border-b border-[#173C32]/10 pb-2">
                            <p className="font-medium text-[#102B25]">{b.lessonTitle}</p>
                            <p className="text-[#465850] tabular-nums">
                              {formatDateTime(b.startAt)} · Jinete: {b.studentName}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#102B25] mb-2">
                      Actividad registrada
                    </h3>
                    {detail.activities.length === 0 ? (
                      <p className="text-xs text-[#465850]">Sin horas de trabajo registradas aún.</p>
                    ) : (
                      <div className="space-y-2">
                        {detail.activities.slice(0, 6).map((a) => (
                          <div key={a.id} className="text-xs border-b border-[#173C32]/10 pb-2 flex justify-between">
                            <span className="text-[#252A28]">{a.notes || 'Clase'}</span>
                            <span className="text-[#465850] tabular-nums">
                              {formatDate(a.activityDate)} · {a.durationMinutes} min
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </SurfaceCard>
        )}
      </div>

      {/* Create / Edit Horse Modal */}
      <EquusModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingHorseId(null);
        }}
        title={editingHorseId ? 'Editar ficha equina' : 'Registrar caballo'}
      >
        <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Nombre *</label>
              <input {...form.register('name')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.name && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Código identificación *</label>
              <input {...form.register('identificationCode')} placeholder="EQ-005" className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]" />
              {form.formState.errors.identificationCode && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.identificationCode.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Raza *</label>
              <input {...form.register('breed')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.breed && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.breed.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Sexo *</label>
              <select {...form.register('sex')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]">
                <option value="Caballo">Caballo</option>
                <option value="Yegua">Yegua</option>
                <option value="Castrado">Castrado</option>
                <option value="Potro">Potro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Fecha nacimiento</label>
              <input type="date" {...form.register('birthDate')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Microchip</label>
              <input {...form.register('microchip')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Capa / Color</label>
              <input {...form.register('coatColor')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Máx. horas diarias</label>
              <input type="number" step="0.5" {...form.register('maxDailyHours', { valueAsNumber: true })} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.maxDailyHours && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.maxDailyHours.message}</p>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#465850] mb-1">Estado</label>
              <select {...form.register('status')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]">
                <option value="available">Disponible</option>
                <option value="resting">En descanso</option>
                <option value="medical_leave">Reposo sanitario</option>
                <option value="retired">Retirado</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <PhotoUploadField
                value={form.watch('photoUrl')}
                onChange={(val) => form.setValue('photoUrl', val, { shouldDirty: true })}
                nameForPreview={form.watch('name') || 'Caballo'}
                label="Fotografía del caballo"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Observaciones</label>
            <textarea rows={2} {...form.register('observations')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-[#173C32]/14">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingHorseId(null);
              }}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-60"
            >
              {saveMutation.isPending
                ? 'Guardando...'
                : editingHorseId
                  ? 'Actualizar caballo'
                  : 'Guardar caballo'}
            </button>
          </div>
        </form>
      </EquusModal>

      {/* Add Health Record Modal */}
      <EquusModal open={healthOpen} onClose={() => setHealthOpen(false)} title="Nuevo registro sanitario administrativo">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Tipo</label>
              <select
                value={healthForm.recordType}
                onChange={(e) => setHealthForm({ ...healthForm, recordType: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="vaccination">Vacunación</option>
                <option value="deworming">Desparasitación</option>
                <option value="treatment">Tratamiento</option>
                <option value="consultation">Consulta</option>
                <option value="farrier">Herraje</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Fecha *</label>
              <input
                type="date"
                value={healthForm.recordDate}
                onChange={(e) => setHealthForm({ ...healthForm, recordDate: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Descripción / Título *</label>
            <input
              value={healthForm.title}
              onChange={(e) => setHealthForm({ ...healthForm, title: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Próxima fecha</label>
              <input
                type="date"
                value={healthForm.nextDueDate}
                onChange={(e) => setHealthForm({ ...healthForm, nextDueDate: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Proveedor / Clínica</label>
              <input
                value={healthForm.providerName}
                onChange={(e) => setHealthForm({ ...healthForm, providerName: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">URL respaldo (opcional)</label>
            <input
              type="url"
              value={healthForm.documentUrl}
              onChange={(e) => setHealthForm({ ...healthForm, documentUrl: e.target.value })}
              placeholder="https://..."
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Notas administrativas</label>
            <textarea
              rows={2}
              value={healthForm.notes}
              onChange={(e) => setHealthForm({ ...healthForm, notes: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button type="button" onClick={() => setHealthOpen(false)} className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]">Cancelar</button>
            <button
              type="button"
              disabled={!healthForm.title.trim() || addHealthMutation.isPending}
              onClick={() => addHealthMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {addHealthMutation.isPending ? 'Guardando...' : 'Guardar registro'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Add Restriction Modal */}
      <EquusModal open={restrictionOpen} onClose={() => setRestrictionOpen(false)} title="Añadir restricción de uso">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Tipo</label>
            <input
              value={restrictionForm.restrictionType}
              onChange={(e) => setRestrictionForm({ ...restrictionForm, restrictionType: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Descripción *</label>
            <textarea
              rows={2}
              value={restrictionForm.description}
              onChange={(e) => setRestrictionForm({ ...restrictionForm, description: e.target.value })}
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Peso máximo jinete (kg)</label>
              <input
                type="number"
                value={restrictionForm.maxRiderWeightKg}
                onChange={(e) => setRestrictionForm({ ...restrictionForm, maxRiderWeightKg: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Nivel mínimo</label>
              <input
                value={restrictionForm.minRiderLevel}
                onChange={(e) => setRestrictionForm({ ...restrictionForm, minRiderLevel: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button type="button" onClick={() => setRestrictionOpen(false)} className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]">Cancelar</button>
            <button
              type="button"
              disabled={!restrictionForm.description.trim() || addRestrictionMutation.isPending}
              onClick={() => addRestrictionMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {addRestrictionMutation.isPending ? 'Guardando...' : 'Guardar restricción'}
            </button>
          </div>
        </div>
      </EquusModal>
    </div>
  );
};
