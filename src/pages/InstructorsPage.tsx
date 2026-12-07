import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CalendarClock, Download, Pencil, Plus } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDate } from '../lib/formatters.ts';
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
import { InstructorScheduleExportModal } from '../components/InstructorScheduleExportModal.tsx';

const instructorFormSchema = z.object({
  firstName: z.string().min(2, 'Nombre requerido'),
  lastName: z.string().min(2, 'Apellido requerido'),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  phone: z.string().optional(),
  photoUrl: z.string().optional(),
  yearsExperience: z.number().int().min(0).max(60),
  specialties: z.string().optional(),
  bio: z.string().optional(),
  status: z.enum(['active', 'inactive']),
});

type InstructorFormValues = z.infer<typeof instructorFormSchema>;

interface InstructorRow {
  id: number;
  profileId: number | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  photoUrl: string | null;
  bio: string | null;
  yearsExperience: number;
  specialties: string | null;
  status: string;
  certifications: Array<{
    id: number;
    title: string;
    issuer: string;
    issuedDate: string | null;
    expiresDate: string | null;
    credentialCode: string | null;
  }>;
  availability: Array<{
    id: number;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isAvailable: boolean;
  }>;
}

interface AvailSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isAvailable: boolean;
}

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const InstructorsPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInstructorId, setEditingInstructorId] = useState<number | null>(null);
  const [certInstructorId, setCertInstructorId] = useState<number | null>(null);
  const [certTitle, setCertTitle] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certCode, setCertCode] = useState('');
  const [certIssuedDate, setCertIssuedDate] = useState('');
  const [certExpiresDate, setCertExpiresDate] = useState('');
  const [availInstructor, setAvailInstructor] = useState<InstructorRow | null>(null);
  const [availSlots, setAvailSlots] = useState<AvailSlot[]>([]);
  const [exportInstructorId, setExportInstructorId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const canManage = me?.role === 'owner' || me?.role === 'admin';

  const { data, isLoading, isError, error } = useQuery<{ instructors: InstructorRow[] }>({
    queryKey: ['instructors'],
    queryFn: () => apiRequest('/api/instructors'),
  });

  const form = useForm<InstructorFormValues>({
    resolver: zodResolver(instructorFormSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      photoUrl: '',
      yearsExperience: 3,
      specialties: '',
      bio: '',
      status: 'active',
    },
  });

  const openCreateModal = () => {
    setEditingInstructorId(null);
    form.reset({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      photoUrl: '',
      yearsExperience: 3,
      specialties: '',
      bio: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEditModal = (inst: InstructorRow) => {
    setEditingInstructorId(inst.id);
    form.reset({
      firstName: inst.firstName,
      lastName: inst.lastName,
      email: inst.email || '',
      phone: inst.phone || '',
      photoUrl: inst.photoUrl || '',
      yearsExperience: inst.yearsExperience,
      specialties: inst.specialties || '',
      bio: inst.bio || '',
      status: (inst.status as 'active' | 'inactive') || 'active',
    });
    setModalOpen(true);
  };

  const openAvailabilityModal = (inst: InstructorRow) => {
    const initial: AvailSlot[] = WEEK_ORDER.map((day) => {
      const existing = inst.availability.find((a) => a.dayOfWeek === day);
      return existing
        ? {
            dayOfWeek: day,
            startTime: existing.startTime,
            endTime: existing.endTime,
            isAvailable: existing.isAvailable,
          }
        : {
            dayOfWeek: day,
            startTime: '08:00',
            endTime: '17:00',
            isAvailable: day !== 0,
          };
    });
    setAvailSlots(initial);
    setAvailInstructor(inst);
  };

  const saveMutation = useMutation({
    mutationFn: (vals: InstructorFormValues) => {
      if (editingInstructorId) {
        return apiRequest(`/api/instructors/${editingInstructorId}`, {
          method: 'PATCH',
          body: JSON.stringify(vals),
        });
      }
      return apiRequest('/api/instructors', { method: 'POST', body: JSON.stringify(vals) });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingInstructorId);
      setModalOpen(false);
      setEditingInstructorId(null);
      form.reset();
      setFeedback({
        msg: wasEdit ? 'Instructor actualizado correctamente.' : 'Instructor registrado correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addCertMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/instructors/${certInstructorId}/certifications`, {
        method: 'POST',
        body: JSON.stringify({
          title: certTitle,
          issuer: certIssuer,
          credentialCode: certCode || null,
          issuedDate: certIssuedDate || null,
          expiresDate: certExpiresDate || null,
        }),
      }),
    onSuccess: () => {
      setCertInstructorId(null);
      setCertTitle('');
      setCertIssuer('');
      setCertCode('');
      setCertIssuedDate('');
      setCertExpiresDate('');
      setFeedback({ msg: 'Certificación agregada al perfil.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const saveAvailabilityMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/instructors/${availInstructor?.id}/availability`, {
        method: 'PUT',
        body: JSON.stringify({ slots: availSlots }),
      }),
    onSuccess: () => {
      setAvailInstructor(null);
      setFeedback({ msg: 'Disponibilidad semanal actualizada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const instructors = data?.instructors || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructores"
        subtitle="Perfiles docentes, especialidades, certificaciones ecuestres y disponibilidad semanal."
        action={
          canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#D4B46A]" />
              <span>Nuevo instructor</span>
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
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar instructores.'} type="error" />
      )}

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : instructors.length === 0 ? (
        <EmptyState
          title="Sin instructores registrados"
          description="Registra al equipo docente para asignar clases en el calendario y validar disponibilidad."
          action={
            canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3]"
              >
                Registrar primer instructor
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {instructors.map((inst) => {
            const canEditAvail =
              canManage || (me?.role === 'instructor' && inst.profileId === me.profile.id);
            return (
              <SurfaceCard key={inst.id} className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ProfileMonogram
                      name={`${inst.firstName} ${inst.lastName}`}
                      photoUrl={inst.photoUrl}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] truncate">
                        {inst.firstName} {inst.lastName}
                      </h2>
                      <p className="text-xs text-[#465850] mt-0.5 truncate">
                        {inst.specialties || 'Equitación general'} · {inst.yearsExperience} años exp. ·{' '}
                        {inst.status === 'active' ? 'Activo' : 'Inactivo'}
                      </p>
                      <p className="text-xs text-[#465850] truncate">
                        {inst.email || 'Sin correo'} · {inst.phone || 'Sin teléfono'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canEditAvail && (
                      <button
                        type="button"
                        onClick={() => setExportInstructorId(inst.id)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-[#7A5E26]" />
                        <span>Calendario</span>
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditModal(inst)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    )}
                  </div>
                </div>

                {inst.bio && <p className="text-sm text-[#252A28]">{inst.bio}</p>}

                <div className="pt-3 border-t border-[#173C32]/14 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#465850]">Certificaciones</p>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setCertInstructorId(inst.id)}
                        className="text-xs text-[#173C32] font-medium hover:underline"
                      >
                        + Añadir certificación
                      </button>
                    )}
                  </div>

                  {inst.certifications.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin certificaciones registradas.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {inst.certifications.map((c) => (
                        <div key={c.id} className="text-xs flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#252A28] truncate">
                            <Award className="w-3.5 h-3.5 text-[#7A5E26] shrink-0" />
                            <span className="truncate">
                              {c.title} · {c.issuer}
                            </span>
                          </span>
                          <span className="text-[#465850] tabular-nums shrink-0">
                            {c.issuedDate ? formatDate(c.issuedDate) : c.credentialCode || 'Vigente'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#173C32]/14">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-xs font-semibold text-[#465850]">Disponibilidad semanal</p>
                    {canEditAvail && (
                      <button
                        type="button"
                        onClick={() => openAvailabilityModal(inst)}
                        className="inline-flex items-center gap-1 text-xs text-[#173C32] font-medium hover:underline"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>Configurar horario</span>
                      </button>
                    )}
                  </div>

                  {inst.availability.filter((a) => a.isAvailable).length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin franjas horarias configuradas.</p>
                  ) : (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#252A28]">
                      {inst.availability
                        .filter((a) => a.isAvailable)
                        .map((a) => (
                          <span key={a.id} className="tabular-nums">
                            {DAY_NAMES[a.dayOfWeek]} {a.startTime}–{a.endTime}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Create / Edit Instructor Modal */}
      <EquusModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingInstructorId(null);
        }}
        title={editingInstructorId ? 'Editar instructor' : 'Registrar instructor'}
      >
        <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Nombre *</label>
              <input {...form.register('firstName')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.firstName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.firstName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Apellidos *</label>
              <input {...form.register('lastName')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.lastName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.lastName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Correo electrónico</label>
              <input type="email" {...form.register('email')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
              {form.formState.errors.email && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono</label>
              <input {...form.register('phone')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Años experiencia</label>
              <input type="number" {...form.register('yearsExperience', { valueAsNumber: true })} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Estado</label>
              <select {...form.register('status')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]">
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#465850] mb-1">Especialidades</label>
              <input {...form.register('specialties')} placeholder="Doma, Salto..." className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]" />
            </div>
            <div className="sm:col-span-2">
              <PhotoUploadField
                value={form.watch('photoUrl')}
                onChange={(val) => form.setValue('photoUrl', val, { shouldDirty: true })}
                nameForPreview={`${form.watch('firstName')} ${form.watch('lastName')}`.trim() || 'Instructor'}
                label="Fotografía del instructor"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Reseña profesional</label>
            <textarea rows={2} {...form.register('bio')} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-[#173C32]/12">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingInstructorId(null);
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
                : editingInstructorId
                  ? 'Actualizar instructor'
                  : 'Guardar instructor'}
            </button>
          </div>
        </form>
      </EquusModal>

      {/* Certification Modal */}
      <EquusModal
        open={certInstructorId !== null}
        onClose={() => setCertInstructorId(null)}
        title="Registrar certificación"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Certificación *</label>
            <input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Entidad emisora *</label>
            <input value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">Código / Licencia</label>
            <input value={certCode} onChange={(e) => setCertCode(e.target.value)} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Fecha expedición</label>
              <input type="date" value={certIssuedDate} onChange={(e) => setCertIssuedDate(e.target.value)} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Vencimiento</label>
              <input type="date" value={certExpiresDate} onChange={(e) => setCertExpiresDate(e.target.value)} className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]" />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button type="button" onClick={() => setCertInstructorId(null)} className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]">Cancelar</button>
            <button
              type="button"
              disabled={!certTitle.trim() || !certIssuer.trim() || addCertMutation.isPending}
              onClick={() => addCertMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              {addCertMutation.isPending ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Weekly Availability Modal */}
      <EquusModal
        open={availInstructor !== null}
        onClose={() => setAvailInstructor(null)}
        title={`Disponibilidad · ${availInstructor?.firstName} ${availInstructor?.lastName}`}
        subtitle="Configura los días y franjas horarias habilitadas para asignación de clases"
      >
        <div className="space-y-3">
          {availSlots.map((slot, idx) => (
            <div
              key={slot.dayOfWeek}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 border-b border-[#173C32]/12 text-sm"
            >
              <label className="flex items-center gap-3 min-h-[38px] font-medium text-[#102B25] cursor-pointer">
                <input
                  type="checkbox"
                  checked={slot.isAvailable}
                  onChange={(e) => {
                    const next = [...availSlots];
                    next[idx] = { ...slot, isAvailable: e.target.checked };
                    setAvailSlots(next);
                  }}
                  className="h-4 w-4 accent-[#173C32]"
                />
                <span>{DAY_NAMES[slot.dayOfWeek]}</span>
              </label>
              <div className="flex items-center gap-2 tabular-nums">
                <input
                  type="time"
                  disabled={!slot.isAvailable}
                  value={slot.startTime}
                  onChange={(e) => {
                    const next = [...availSlots];
                    next[idx] = { ...slot, startTime: e.target.value };
                    setAvailSlots(next);
                  }}
                  className="flex-1 sm:flex-initial min-h-[40px] rounded-lg border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F] disabled:opacity-40"
                />
                <span className="text-xs text-[#465850]">a</span>
                <input
                  type="time"
                  disabled={!slot.isAvailable}
                  value={slot.endTime}
                  onChange={(e) => {
                    const next = [...availSlots];
                    next[idx] = { ...slot, endTime: e.target.value };
                    setAvailSlots(next);
                  }}
                  className="flex-1 sm:flex-initial min-h-[40px] rounded-lg border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F] disabled:opacity-40"
                />
              </div>
            </div>
          ))}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4">
            <button
              type="button"
              onClick={() => setAvailInstructor(null)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saveAvailabilityMutation.isPending}
              onClick={() => saveAvailabilityMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium rounded-lg bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-60"
            >
              {saveAvailabilityMutation.isPending ? 'Guardando...' : 'Guardar horario'}
            </button>
          </div>
        </div>
      </EquusModal>

      <InstructorScheduleExportModal
        open={exportInstructorId !== null}
        onClose={() => setExportInstructorId(null)}
        initialInstructorId={exportInstructorId}
        instructorsList={instructors}
      />
    </div>
  );
};
