import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  ProfileMonogram,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

const guardianSchema = z.object({
  firstName: z.string().min(2, 'Nombre requerido'),
  lastName: z.string().min(2, 'Apellido requerido'),
  documentId: z.string().optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  phone: z.string().min(5, 'Teléfono requerido (mín. 5 dígitos)'),
  address: z.string().optional(),
});

type GuardianFormValues = z.infer<typeof guardianSchema>;

interface GuardianRow {
  id: number;
  firstName: string;
  lastName: string;
  documentId: string | null;
  email: string | null;
  phone: string;
  address: string | null;
  students: Array<{
    linkId: number;
    studentId: number;
    studentName: string;
    level: string;
    relationship: string;
    isPrimary: boolean;
    canPickUp: boolean;
    canManageBilling: boolean;
  }>;
}

export const GuardiansPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGuardianId, setEditingGuardianId] = useState<number | null>(null);
  const [linkInputs, setLinkInputs] = useState<Record<number, { studentId: string; relationship: string }>>({});
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const canManage = me?.role === 'owner' || me?.role === 'admin';

  const { data, isLoading, isError, error } = useQuery<{ guardians: GuardianRow[] }>({
    queryKey: ['guardians', q],
    queryFn: () => apiRequest(`/api/guardians?q=${encodeURIComponent(q)}`),
  });

  const { data: studentsData } = useQuery<{
    students: Array<{ id: number; firstName: string; lastName: string; level: string }>;
  }>({
    queryKey: ['students'],
    queryFn: () => apiRequest('/api/students'),
    enabled: canManage,
  });

  const form = useForm<GuardianFormValues>({
    resolver: zodResolver(guardianSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      documentId: '',
      email: '',
      phone: '',
      address: '',
    },
  });

  const openCreateModal = () => {
    setEditingGuardianId(null);
    form.reset({
      firstName: '',
      lastName: '',
      documentId: '',
      email: '',
      phone: '',
      address: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (g: GuardianRow) => {
    setEditingGuardianId(g.id);
    form.reset({
      firstName: g.firstName,
      lastName: g.lastName,
      documentId: g.documentId || '',
      email: g.email || '',
      phone: g.phone,
      address: g.address || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (vals: GuardianFormValues) => {
      if (editingGuardianId) {
        return apiRequest(`/api/guardians/${editingGuardianId}`, {
          method: 'PATCH',
          body: JSON.stringify(vals),
        });
      }
      return apiRequest('/api/guardians', {
        method: 'POST',
        body: JSON.stringify(vals),
      });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingGuardianId);
      setModalOpen(false);
      setEditingGuardianId(null);
      form.reset();
      setFeedback({
        msg: wasEdit ? 'Datos del acudiente actualizados.' : 'Acudiente registrado exitosamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['guardians'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const linkStudentMutation = useMutation({
    mutationFn: ({ guardianId, studentId, relationship }: { guardianId: number; studentId: number; relationship: string }) =>
      apiRequest(`/api/students/${studentId}/guardians`, {
        method: 'POST',
        body: JSON.stringify({
          guardianId,
          relationship: relationship.trim() || 'Madre / Padre',
          isPrimary: true,
        }),
      }),
    onSuccess: (_, vars) => {
      setLinkInputs((prev) => ({
        ...prev,
        [vars.guardianId]: { studentId: '', relationship: 'Madre / Padre' },
      }));
      setFeedback({ msg: 'Estudiante vinculado al acudiente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['guardians'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const unlinkStudentMutation = useMutation({
    mutationFn: ({ studentId, guardianId }: { studentId: number; guardianId: number }) =>
      apiRequest(`/api/students/${studentId}/guardians/${guardianId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedback({ msg: 'Vínculo eliminado correctamente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['guardians'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const guardians = data?.guardians || [];
  const allStudents = studentsData?.students || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Acudientes"
        subtitle="Gestión familiar M:N y control estricto de autorizaciones para protección de menores."
        action={
          canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#D4B46A]" />
              <span>Nuevo acudiente</span>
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
        <FeedbackBanner message={(error as Error)?.message || 'No se pudieron cargar los acudientes.'} type="error" />
      )}

      <div className="rounded-md border border-[#B89A5A]/50 bg-[#EFE9DA]/70 px-4 py-3 flex items-center gap-3 text-xs text-[#252A28]">
        <ShieldCheck className="w-4 h-4 text-[#173C32] shrink-0" />
        <span>
          Los usuarios con rol Acudiente solo acceden a horarios, reservas, paquetes, pagos y progreso
          de los estudiantes explícitamente vinculados a su perfil.
        </span>
      </div>

      {canManage && (
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar acudiente por nombre, teléfono o correo..."
            className="w-full rounded-md border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
      )}

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : guardians.length === 0 ? (
        <EmptyState
          title="Sin acudientes registrados"
          description="Registra acudientes y asócialos a uno o varios estudiantes."
          action={
            canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25]"
              >
                Registrar acudiente
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {guardians.map((g) => {
            const linkState = linkInputs[g.id] || { studentId: '', relationship: 'Madre / Padre' };
            return (
              <SurfaceCard key={g.id} className="p-4 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <ProfileMonogram name={`${g.firstName} ${g.lastName}`} />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl font-semibold text-[#102B25] truncate">
                        {g.firstName} {g.lastName}
                      </h2>
                      <p className="text-xs text-[#465850] mt-0.5 tabular-nums break-words">
                        {g.phone} · {g.email || 'Sin correo'}
                      </p>
                      {g.documentId && (
                        <p className="text-xs text-[#465850] mt-0.5">Doc: {g.documentId}</p>
                      )}
                      {g.address && <p className="text-xs text-[#465850] mt-0.5">{g.address}</p>}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEditModal(g)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] shrink-0 transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                  )}
                </div>

                <div className="pt-3 border-t border-[#173C32]/12 space-y-2.5">
                  <p className="text-xs font-medium text-[#465850]">
                    Estudiantes vinculados ({g.students.length})
                  </p>
                  {g.students.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin estudiantes asociados aún.</p>
                  ) : (
                    <div className="divide-y divide-[#173C32]/10">
                      {g.students.map((st) => (
                        <div
                          key={st.linkId}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <Link
                            to={`/estudiantes?id=${st.studentId}`}
                            className="font-medium text-[#102B25] hover:text-[#173C32] hover:underline"
                          >
                            {st.studentName}
                          </Link>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[#465850]">
                              {st.relationship} · Nivel {st.level}
                            </span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() =>
                                  unlinkStudentMutation.mutate({
                                    studentId: st.studentId,
                                    guardianId: g.id,
                                  })
                                }
                                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#465850] hover:text-[#9E2A2B] hover:bg-[#9E2A2B]/8"
                                title="Desvincular estudiante"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {canManage && allStudents.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2">
                      <select
                        value={linkState.studentId}
                        onChange={(e) =>
                          setLinkInputs((prev) => ({
                            ...prev,
                            [g.id]: { ...linkState, studentId: e.target.value },
                          }))
                        }
                        className="w-full sm:flex-1 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                      >
                        <option value="">Vincular estudiante...</option>
                        {allStudents.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.firstName} {st.lastName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={linkState.relationship}
                        onChange={(e) =>
                          setLinkInputs((prev) => ({
                            ...prev,
                            [g.id]: { ...linkState, relationship: e.target.value },
                          }))
                        }
                        placeholder="Parentesco"
                        className="w-full sm:w-28 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                      />
                      <button
                        type="button"
                        disabled={!linkState.studentId || linkStudentMutation.isPending}
                        onClick={() =>
                          linkStudentMutation.mutate({
                            guardianId: g.id,
                            studentId: Number(linkState.studentId),
                            relationship: linkState.relationship,
                          })
                        }
                        className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-[#D4B46A]" />
                        <span>Asociar</span>
                      </button>
                    </div>
                  )}
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      <EquusModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingGuardianId(null);
        }}
        title={editingGuardianId ? 'Editar acudiente' : 'Registrar acudiente'}
        subtitle="Responsable familiar o administrativo de uno o varios estudiantes"
      >
        <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Nombre *</label>
              <input
                {...form.register('firstName')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
              {form.formState.errors.firstName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.firstName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Apellidos *</label>
              <input
                {...form.register('lastName')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
              {form.formState.errors.lastName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.lastName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Teléfono *</label>
              <input
                {...form.register('phone')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
              {form.formState.errors.phone && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.phone.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Correo electrónico</label>
              <input
                type="email"
                {...form.register('email')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
              {form.formState.errors.email && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Documento</label>
              <input
                {...form.register('documentId')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#102B25] mb-1">Dirección</label>
              <input
                {...form.register('address')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-[#173C32]/12">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingGuardianId(null);
              }}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 text-sm rounded-lg border border-[#173C32]/25 bg-white text-[#102B25] hover:bg-[#EFE9DA]"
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
                : editingGuardianId
                  ? 'Actualizar acudiente'
                  : 'Guardar acudiente'}
            </button>
          </div>
        </form>
      </EquusModal>
    </div>
  );
};
