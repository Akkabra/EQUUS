import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Search, FileText, UserPlus, Trash2, Pencil, ExternalLink } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  isSafeClientUrl,
  PAYMENT_STATUS_LABELS,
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

const studentFormSchema = z.object({
  firstName: z.string().min(2, 'Nombre requerido (mín. 2 caracteres)'),
  lastName: z.string().min(2, 'Apellido requerido (mín. 2 caracteres)'),
  documentId: z.string().optional(),
  birthDate: z.string().optional(),
  email: z.string().email('Correo electrónico inválido').optional().or(z.literal('')),
  phone: z.string().optional(),
  photoUrl: z.string().optional(),
  level: z.string().min(2),
  status: z.enum(['active', 'inactive', 'suspended']),
  isMinor: z.boolean(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  primaryInstructorId: z.string().optional(),
  medicalNotes: z.string().optional(),
});

type StudentFormValues = z.infer<typeof studentFormSchema>;

const STUDENT_STATUS_LABELS: Record<string, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  suspended: 'Suspendido',
};

const DOC_TYPES = [
  'Autorización / Seguro',
  'Documento de identidad',
  'Certificado médico',
  'Consentimiento de menor',
  'Reglamento firmado',
  'Otro',
];

interface StudentSummary {
  id: number;
  firstName: string;
  lastName: string;
  documentId: string | null;
  birthDate: string | null;
  email: string | null;
  phone: string | null;
  photoUrl: string | null;
  level: string;
  status: string;
  isMinor: boolean;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  primaryInstructorId: number | null;
  instructorName: string | null;
  enrolledAt: string;
}

interface StudentDetailResponse {
  student: StudentSummary & { medicalNotes: string | null };
  guardians: Array<{
    linkId: number;
    guardianId: number;
    firstName: string;
    lastName: string;
    phone: string;
    email: string | null;
    relationship: string;
    isPrimary: boolean;
    canPickUp: boolean;
    canManageBilling: boolean;
  }>;
  documents: Array<{ id: number; title: string; docType: string; fileUrl: string; createdAt: string }>;
  notes: Array<{ id: number; note: string; isConfidential: boolean; createdAt: string }>;
  packages: Array<{
    id: number;
    planName: string;
    totalSessions: number;
    usedSessions: number;
    remainingSessions: number;
    expiresAt: string;
    status: string;
  }>;
  payments: Array<{
    id: number;
    concept: string;
    amountCents: number;
    paymentDate: string;
    status: string;
  }>;
  evaluations: Array<{
    id: number;
    evaluatedAt: string;
    overallScore: string;
    recommendedLevel: string | null;
    observations: string | null;
  }>;
  lessonHistory: Array<{
    bookingId: number;
    bookingStatus: string;
    lessonTitle: string;
    startAt: string;
    attendanceStatus: string | null;
  }>;
  levelHistory?: Array<{
    id: number;
    previousLevel: string;
    newLevel: string;
    reason: string | null;
    changedAt: string;
  }>;
}

export const StudentsPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedIdParam = searchParams.get('id');
  const selectedId = selectedIdParam ? Number(selectedIdParam) : null;

  const [q, setQ] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [newNote, setNewNote] = useState('');
  const [noteConfidential, setNoteConfidential] = useState(false);
  const [linkGuardianId, setLinkGuardianId] = useState('');
  const [linkRelationship, setLinkRelationship] = useState('Madre / Padre');
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState(DOC_TYPES[0]);
  const [docUrl, setDocUrl] = useState('');

  const canManage = me?.role === 'owner' || me?.role === 'admin';
  const levels = me?.settings?.equestrianLevelsJson || [
    'Iniciación',
    'Básico',
    'Intermedio',
    'Avanzado',
    'Competitivo',
  ];

  const { data: studentsData, isLoading, isError, error } = useQuery<{ students: StudentSummary[] }>({
    queryKey: ['students', q, levelFilter, statusFilter],
    queryFn: () =>
      apiRequest(
        `/api/students?q=${encodeURIComponent(q)}&level=${encodeURIComponent(levelFilter)}&status=${encodeURIComponent(statusFilter)}`
      ),
  });

  const { data: instructorsData } = useQuery<{
    instructors: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['instructors'],
    queryFn: () => apiRequest('/api/instructors'),
  });

  const { data: guardiansList } = useQuery<{
    guardians: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['guardians'],
    queryFn: () => apiRequest('/api/guardians'),
    enabled: canManage,
  });

  const { data: detailData, isLoading: detailLoading } = useQuery<StudentDetailResponse>({
    queryKey: ['student-detail', selectedId],
    queryFn: () => apiRequest(`/api/students/${selectedId}`),
    enabled: !!selectedId,
  });

  const form = useForm<StudentFormValues>({
    resolver: zodResolver(studentFormSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      documentId: '',
      birthDate: '',
      email: '',
      phone: '',
      photoUrl: '',
      level: levels[0] || 'Iniciación',
      status: 'active',
      isMinor: false,
      emergencyContactName: '',
      emergencyContactPhone: '',
      primaryInstructorId: '',
      medicalNotes: '',
    },
  });

  const openCreateModal = () => {
    setEditingStudentId(null);
    form.reset({
      firstName: '',
      lastName: '',
      documentId: '',
      birthDate: '',
      email: '',
      phone: '',
      photoUrl: '',
      level: levels[0] || 'Iniciación',
      status: 'active',
      isMinor: false,
      emergencyContactName: '',
      emergencyContactPhone: '',
      primaryInstructorId: '',
      medicalNotes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (st: StudentDetailResponse['student']) => {
    setEditingStudentId(st.id);
    form.reset({
      firstName: st.firstName,
      lastName: st.lastName,
      documentId: st.documentId || '',
      birthDate: st.birthDate || '',
      email: st.email || '',
      phone: st.phone || '',
      photoUrl: st.photoUrl || '',
      level: st.level,
      status: (st.status as 'active' | 'inactive' | 'suspended') || 'active',
      isMinor: st.isMinor,
      emergencyContactName: st.emergencyContactName || '',
      emergencyContactPhone: st.emergencyContactPhone || '',
      primaryInstructorId: st.primaryInstructorId ? String(st.primaryInstructorId) : '',
      medicalNotes: st.medicalNotes || '',
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values: StudentFormValues) => {
      const payload = {
        ...values,
        primaryInstructorId: values.primaryInstructorId ? Number(values.primaryInstructorId) : null,
      };
      if (editingStudentId) {
        return apiRequest(`/api/students/${editingStudentId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest('/api/students', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingStudentId);
      setModalOpen(false);
      setEditingStudentId(null);
      form.reset();
      setFeedback({
        msg: wasEdit ? 'Perfil del estudiante actualizado.' : 'Estudiante registrado correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['students'] });
      queryClient.invalidateQueries({ queryKey: ['student-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addNoteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/students/${selectedId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note: newNote, isConfidential: canManage ? noteConfidential : false }),
      }),
    onSuccess: () => {
      setNewNote('');
      setNoteConfidential(false);
      setFeedback({ msg: 'Observación guardada en el seguimiento.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['student-detail', selectedId] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const linkGuardianMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/students/${selectedId}/guardians`, {
        method: 'POST',
        body: JSON.stringify({
          guardianId: Number(linkGuardianId),
          relationship: linkRelationship.trim() || 'Madre / Padre',
          isPrimary: true,
        }),
      }),
    onSuccess: () => {
      setLinkGuardianId('');
      setFeedback({ msg: 'Acudiente asociado al estudiante.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['student-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['guardians'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const unlinkGuardianMutation = useMutation({
    mutationFn: (guardianId: number) =>
      apiRequest(`/api/students/${selectedId}/guardians/${guardianId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedback({ msg: 'Acudiente desvinculado del estudiante.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['student-detail', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['guardians'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const addDocumentMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/students/${selectedId}/documents`, {
        method: 'POST',
        body: JSON.stringify({ title: docTitle, docType, fileUrl: docUrl }),
      }),
    onSuccess: () => {
      setDocTitle('');
      setDocUrl('');
      setFeedback({ msg: 'Documento asociado al expediente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['student-detail', selectedId] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const students = studentsData?.students || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Estudiantes"
        subtitle="Fichas ecuestres, nivel técnico, acudientes, historial de clases, paquetes y documentos."
        action={
          canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#D4B46A]" />
              <span>Nuevo estudiante</span>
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
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar estudiantes.'} type="error" />
      )}

      {/* Search & Filter Toolbar */}
      <div className={`flex-col sm:flex-row gap-2.5 sm:gap-3 ${selectedId ? 'hidden lg:flex' : 'flex'}`}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre o correo..."
            className="w-full min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2.5">
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
          >
            <option value="">Todos los niveles</option>
            {levels.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
          >
            <option value="">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
            <option value="suspended">Suspendidos</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={selectedId ? 'hidden lg:block lg:col-span-5' : 'lg:col-span-12'}>
          {isLoading ? (
            <SkeletonRows rows={5} />
          ) : students.length === 0 ? (
            <EmptyState
              title="Sin estudiantes registrados"
              description="Registra el primer estudiante para gestionar su perfil ecuestre, acudientes, reservas y evaluaciones."
              action={
                canManage && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3]"
                  >
                    Registrar primer estudiante
                  </button>
                )
              }
            />
          ) : (
            <SurfaceCard className="divide-y divide-[#173C32]/10 overflow-hidden">
              {students.map((s) => {
                const isSelected = selectedId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSearchParams({ id: String(s.id) })}
                    className={`w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors ${
                      isSelected ? 'bg-[#EFE9DA]' : 'hover:bg-[#EFE9DA]/60'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ProfileMonogram name={`${s.firstName} ${s.lastName}`} photoUrl={s.photoUrl} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#102B25] truncate">
                          {s.firstName} {s.lastName}
                        </p>
                        <p className="text-xs text-[#465850] mt-0.5 truncate">
                          Nivel {s.level} · {s.isMinor ? 'Menor de edad' : 'Adulto'}
                          {s.instructorName ? ` · Inst. ${s.instructorName}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        s.status === 'suspended'
                          ? 'text-[#9E2A2B]'
                          : s.status === 'active'
                            ? 'text-[#173C32]'
                            : 'text-[#465850]'
                      }`}
                    >
                      {STUDENT_STATUS_LABELS[s.status] || s.status}
                    </span>
                  </button>
                );
              })}
            </SurfaceCard>
          )}
        </div>

        {/* Student Dossier Panel */}
        {selectedId && (
          <SurfaceCard className="lg:col-span-7 p-4 sm:p-6 space-y-6">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className="lg:hidden inline-flex items-center gap-2 min-h-[42px] px-3 -ml-1 rounded-lg text-xs font-semibold text-[#173C32] bg-[#EFE9DA]/80 hover:bg-[#EFE9DA] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a estudiantes</span>
            </button>
            {detailLoading || !detailData ? (
              <SkeletonRows rows={4} />
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#173C32]/14 pb-5">
                  <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                    <ProfileMonogram
                      name={`${detailData.student.firstName} ${detailData.student.lastName}`}
                      photoUrl={detailData.student.photoUrl}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] truncate">
                        {detailData.student.firstName} {detailData.student.lastName}
                      </h2>
                      <p className="text-xs text-[#465850] mt-1 leading-relaxed">
                        Nivel {detailData.student.level} ·{' '}
                        {STUDENT_STATUS_LABELS[detailData.student.status] || detailData.student.status} · Ingreso{' '}
                        {formatDate(detailData.student.enrolledAt)}
                        {detailData.student.isMinor ? ' · Protección de menor activa' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditModal(detailData.student)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar perfil</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSearchParams({})}
                      className="hidden lg:inline-flex items-center min-h-[40px] px-2 text-xs text-[#465850] hover:text-[#102B25]"
                    >
                      Cerrar ficha
                    </button>
                  </div>
                </div>

                {/* Personal & Emergency Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-[#465850]">Contacto del estudiante</p>
                    <p className="mt-0.5 text-[#252A28]">
                      {detailData.student.email || 'Sin correo'} · {detailData.student.phone || 'Sin teléfono'}
                    </p>
                    {detailData.student.documentId && (
                      <p className="text-xs text-[#465850] mt-0.5">
                        Documento: {detailData.student.documentId}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-[#465850]">Contacto de emergencia</p>
                    <p className="mt-0.5 text-[#252A28]">
                      {detailData.student.emergencyContactName || 'No registrado'} ·{' '}
                      {detailData.student.emergencyContactPhone || '—'}
                    </p>
                  </div>
                  {detailData.student.medicalNotes && (
                    <div className="sm:col-span-2 rounded-md border border-[#B89A5A]/50 bg-[#EFE9DA]/65 px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-[#102B25]">Observaciones médicas / alergias: </span>
                      <span className="text-[#252A28]">{detailData.student.medicalNotes}</span>
                    </div>
                  )}
                </div>

                {/* Guardians */}
                <div className="pt-4 border-t border-[#173C32]/14 space-y-3">
                  <h3 className="text-sm font-semibold text-[#102B25]">Acudientes asociados</h3>
                  {detailData.guardians.length === 0 ? (
                    <p className="text-xs text-[#465850]">Sin acudientes vinculados.</p>
                  ) : (
                    <div className="space-y-2">
                      {detailData.guardians.map((g) => (
                        <div
                          key={g.linkId}
                          className="flex items-center justify-between gap-2 text-xs py-2 border-b border-[#173C32]/10"
                        >
                          <div>
                            <span className="font-medium text-[#102B25]">
                              {g.firstName} {g.lastName}
                            </span>{' '}
                            <span className="text-[#465850]">
                              · {g.relationship} · {g.phone}
                            </span>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => unlinkGuardianMutation.mutate(g.guardianId)}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#465850] hover:text-[#9E2A2B] hover:bg-[#9E2A2B]/8"
                              title="Desvincular acudiente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canManage && guardiansList && guardiansList.guardians.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                      <select
                        value={linkGuardianId}
                        onChange={(e) => setLinkGuardianId(e.target.value)}
                        className="w-full sm:flex-1 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F]"
                      >
                        <option value="">Vincular acudiente...</option>
                        {guardiansList.guardians.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.firstName} {g.lastName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={linkRelationship}
                        onChange={(e) => setLinkRelationship(e.target.value)}
                        placeholder="Parentesco"
                        className="w-full sm:w-36 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E]"
                      />
                      <button
                        type="button"
                        disabled={!linkGuardianId || linkGuardianMutation.isPending}
                        onClick={() => linkGuardianMutation.mutate()}
                        className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Asociar</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Packages & Payments */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#173C32]/14">
                  <div>
                    <h3 className="text-sm font-semibold text-[#102B25] mb-2">Paquetes</h3>
                    {detailData.packages.length === 0 ? (
                      <p className="text-xs text-[#465850]">Sin paquetes asignados.</p>
                    ) : (
                      <div className="space-y-2">
                        {detailData.packages.map((p) => (
                          <div key={p.id} className="text-xs border-b border-[#173C32]/10 pb-2">
                            <p className="font-medium text-[#102B25]">{p.planName}</p>
                            <p className="text-[#465850] tabular-nums">
                              Disponibles: {p.remainingSessions}/{p.totalSessions} · Vence {formatDate(p.expiresAt)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {me?.role !== 'instructor' && (
                    <div>
                      <h3 className="text-sm font-semibold text-[#102B25] mb-2">Pagos recientes</h3>
                      {detailData.payments.length === 0 ? (
                        <p className="text-xs text-[#465850]">Sin pagos registrados.</p>
                      ) : (
                        <div className="space-y-2">
                          {detailData.payments.slice(0, 4).map((pay) => (
                            <div key={pay.id} className="text-xs border-b border-[#173C32]/10 pb-2">
                              <p className="font-medium text-[#102B25] tabular-nums">
                                {formatCurrency(pay.amountCents)} · {PAYMENT_STATUS_LABELS[pay.status] || pay.status}
                              </p>
                              <p className="text-[#465850] truncate">
                                {pay.concept} · {formatDate(pay.paymentDate)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Lesson History & Evaluations */}
                <div className="pt-4 border-t border-[#173C32]/14 space-y-2">
                  <h3 className="text-sm font-semibold text-[#102B25]">Historial cronológico de clases</h3>
                  {detailData.lessonHistory.length === 0 ? (
                    <p className="text-xs text-[#465850]">Aún no registra clases.</p>
                  ) : (
                    <div className="divide-y divide-[#173C32]/10">
                      {detailData.lessonHistory.slice(0, 6).map((h) => (
                        <div key={h.bookingId} className="py-2 flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-[#102B25] truncate">{h.lessonTitle}</span>
                          <span className="text-[#465850] tabular-nums shrink-0">
                            {formatDateTime(h.startAt)} · {h.attendanceStatus || h.bookingStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Level History */}
                {detailData.levelHistory && detailData.levelHistory.length > 0 && (
                  <div className="pt-4 border-t border-[#173C32]/14 space-y-2">
                    <h3 className="text-sm font-semibold text-[#102B25]">Progresión de nivel</h3>
                    <div className="divide-y divide-[#173C32]/10">
                      {detailData.levelHistory.slice(0, 4).map((lh) => (
                        <div key={lh.id} className="py-1.5 flex items-center justify-between text-xs">
                          <span className="text-[#252A28]">
                            {lh.previousLevel} → <strong className="text-[#102B25]">{lh.newLevel}</strong>
                            {lh.reason ? ` · ${lh.reason}` : ''}
                          </span>
                          <span className="text-[#465850] tabular-nums">{formatDate(lh.changedAt)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Documents */}
                {canManage && (
                  <div className="pt-4 border-t border-[#173C32]/14 space-y-3">
                    <h3 className="text-sm font-semibold text-[#102B25]">Documentos asociados</h3>
                    {detailData.documents.length === 0 ? (
                      <p className="text-xs text-[#465850]">Sin documentos asociados.</p>
                    ) : (
                      detailData.documents.map((d) => (
                        <div key={d.id} className="flex items-center justify-between text-xs gap-2 py-1">
                          <span className="flex items-center gap-1.5 text-[#252A28] min-w-0 truncate">
                            <FileText className="w-3.5 h-3.5 text-[#7A5E26] shrink-0" />
                            <span className="truncate">
                              {d.title} ({d.docType})
                            </span>
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            {isSafeClientUrl(d.fileUrl) && (
                              <a
                                href={d.fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#173C32] hover:underline font-medium"
                              >
                                <span>Abrir</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <span className="text-[#465850] tabular-nums">{formatDate(d.createdAt)}</span>
                          </div>
                        </div>
                      ))
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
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
                        {DOC_TYPES.map((t) => (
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
                        disabled={!docTitle.trim() || !docUrl.trim() || addDocumentMutation.isPending}
                        onClick={() => addDocumentMutation.mutate()}
                        className="min-h-[42px] rounded-lg border border-[#173C32]/30 bg-white px-3 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap"
                      >
                        {addDocumentMutation.isPending ? 'Guardando...' : 'Agregar doc.'}
                      </button>
                    </div>
                  </div>
                )}

                {(canManage || me?.role === 'instructor') && (
                  <div className="pt-4 border-t border-[#173C32]/14 space-y-2">
                    <h3 className="text-sm font-semibold text-[#102B25]">Observaciones de seguimiento</h3>
                    {detailData.notes.length === 0 ? (
                      <p className="text-xs text-[#465850]">Sin observaciones registradas.</p>
                    ) : (
                      detailData.notes.map((n) => (
                        <div key={n.id} className="text-xs py-1.5 border-b border-[#173C32]/10">
                          <p className="text-[#252A28]">
                            {n.isConfidential && (
                              <span className="text-[#9E2A2B] font-semibold mr-1.5">[Confidencial]</span>
                            )}
                            {n.note}
                          </p>
                          <p className="text-[#465850] mt-0.5 tabular-nums">{formatDateTime(n.createdAt)}</p>
                        </div>
                      ))
                    )}
                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1 sm:items-center">
                      <input
                        type="text"
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        placeholder="Registrar observación del estudiante..."
                        className="w-full sm:flex-1 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E]"
                      />
                      {canManage && (
                        <label className="flex items-center gap-2 text-xs text-[#465850] min-h-[38px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={noteConfidential}
                            onChange={(e) => setNoteConfidential(e.target.checked)}
                            className="h-4 w-4 accent-[#173C32]"
                          />
                          <span>Confidencial</span>
                        </label>
                      )}
                      <button
                        type="button"
                        disabled={!newNote.trim() || addNoteMutation.isPending}
                        onClick={() => addNoteMutation.mutate()}
                        className="w-full sm:w-auto min-h-[42px] rounded-lg bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] disabled:opacity-50"
                      >
                        {addNoteMutation.isPending ? 'Guardando...' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </SurfaceCard>
        )}
      </div>

      {/* Create / Edit Student Modal */}
      <EquusModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingStudentId(null);
        }}
        title={editingStudentId ? 'Editar perfil del estudiante' : 'Registrar nuevo estudiante'}
        subtitle="Perfil ecuestre completo con validación y contacto de emergencia"
      >
        <form
          onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Nombre *</label>
              <input
                {...form.register('firstName')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
              {form.formState.errors.firstName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.firstName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Apellidos *</label>
              <input
                {...form.register('lastName')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
              {form.formState.errors.lastName && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.lastName.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Documento</label>
              <input
                {...form.register('documentId')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Fecha de nacimiento</label>
              <input
                type="date"
                {...form.register('birthDate')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Correo electrónico</label>
              <input
                type="email"
                {...form.register('email')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
              {form.formState.errors.email && (
                <p className="text-xs text-[#9E2A2B] mt-1">{form.formState.errors.email.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono</label>
              <input
                {...form.register('phone')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Nivel ecuestre</label>
              <select
                {...form.register('level')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                {levels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Estado</label>
              <select
                {...form.register('status')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
                <option value="suspended">Suspendido</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#465850] mb-1">Instructor principal</label>
              <select
                {...form.register('primaryInstructorId')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="">Sin asignar</option>
                {instructorsData?.instructors.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.firstName} {inst.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Contacto emergencia</label>
              <input
                {...form.register('emergencyContactName')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono emergencia</label>
              <input
                {...form.register('emergencyContactPhone')}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-[#252A28]">
            <input type="checkbox" {...form.register('isMinor')} className="rounded accent-[#173C32]" />
            <span>Estudiante menor de edad (activa protección estricta de datos)</span>
          </label>

          <div>
            <label className="block text-xs font-medium text-[#465850] mb-1">
              Notas médicas / alergias (uso administrativo)
            </label>
            <textarea
              {...form.register('medicalNotes')}
              rows={2}
              placeholder="Alergias, seguro médico o consideraciones relevantes..."
              className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
            />
          </div>

          <PhotoUploadField
            value={form.watch('photoUrl')}
            onChange={(val) => form.setValue('photoUrl', val, { shouldDirty: true })}
            nameForPreview={`${form.watch('firstName')} ${form.watch('lastName')}`.trim() || 'Estudiante'}
            label="Fotografía del estudiante"
          />

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-[#173C32]/14">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingStudentId(null);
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
                : editingStudentId
                  ? 'Actualizar estudiante'
                  : 'Guardar estudiante'}
            </button>
          </div>
        </form>
      </EquusModal>
    </div>
  );
};
