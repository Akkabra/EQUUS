import React, { useEffect, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import breezyThemePlugin from '@fullcalendar/react/themes/breezy';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import listPlugin from '@fullcalendar/react/list';
import interactionPlugin from '@fullcalendar/react/interaction';
import esLocale from '@fullcalendar/react/locales/es';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/breezy/theme.css';
import '@fullcalendar/react/themes/breezy/palettes/emerald.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, Download, MapPin, Pencil, Plus, Trash2, Users, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTime, toLocalDateTimeInput } from '../lib/formatters.ts';
import { Button, Input, Select } from '../ui/components.tsx';
import {
  ConfirmDialog,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';
import { InstructorScheduleExportModal } from '../components/InstructorScheduleExportModal.tsx';

interface LessonRow {
  id: number;
  title: string;
  lessonTypeId: number;
  lessonTypeName: string;
  modality: string;
  colorHex: string;
  instructorId: number;
  instructorName: string;
  arenaId: number;
  arenaName: string;
  startAt: string;
  endAt: string;
  durationMin: number;
  capacity: number;
  requiredLevel: string;
  status: string;
  notes: string | null;
  confirmedCount: number;
  waitlistCount: number;
  bookings: Array<{
    id: number;
    studentId: number;
    studentName: string;
    horseId: number | null;
    horseName: string | null;
    status: string;
  }>;
  lessonNotes?: Array<{
    id: number;
    summary: string;
    horseNotes: string | null;
    createdAt: string;
  }>;
}

export const SchedulePage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();

  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<number | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [cancelBookingId, setCancelBookingId] = useState<number | null>(null);
  const [cancelLessonConfirmId, setCancelLessonConfirmId] = useState<number | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [lessonForm, setLessonForm] = useState({
    lessonTypeId: '',
    instructorId: '',
    startAt: toLocalDateTimeInput(new Date(Date.now() + 3600 * 1000)),
    durationMin: 60,
    capacity: 1,
    requiredLevel: 'Todos',
    notes: '',
  });

  const [bookingForm, setBookingForm] = useState({
    studentId: '',
    horseId: '',
    studentPackageId: '',
  });

  const [noteForm, setNoteForm] = useState({
    summary: '',
    horseNotes: '',
  });

  const canCreateLesson = me?.role === 'owner' || me?.role === 'admin';
  const canBook = me?.role !== 'instructor';
  const canAddLessonNote = me?.role === 'owner' || me?.role === 'admin' || me?.role === 'instructor';
  const canExportInstructorCalendar =
    me?.role === 'owner' || me?.role === 'admin' || me?.role === 'instructor';

  const { data: lessonsData, isLoading, isError, error } = useQuery<{ lessons: LessonRow[] }>({
    queryKey: ['lessons'],
    queryFn: () => apiRequest('/api/lessons'),
  });

  const { data: instructorsData } = useQuery<{
    instructors: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['instructors'],
    queryFn: () => apiRequest('/api/instructors'),
  });

  const { data: typesData } = useQuery<{
    lessonTypes: Array<{
      id: number;
      name: string;
      defaultDurationMin: number;
      defaultCapacity: number;
    }>;
  }>({
    queryKey: ['lesson-types'],
    queryFn: () => apiRequest('/api/lesson-types'),
  });

  const { data: studentsData } = useQuery<{
    students: Array<{ id: number; firstName: string; lastName: string }>;
  }>({
    queryKey: ['students-for-booking'],
    queryFn: () => apiRequest('/api/students?status=active'),
    enabled: canBook,
  });

  const { data: horsesData } = useQuery<{
    horses: Array<{ id: number; name: string; status: string }>;
  }>({
    queryKey: ['horses-for-booking'],
    queryFn: () => apiRequest('/api/horses?status=available'),
    enabled: canBook,
  });

  const { data: packagesData } = useQuery<{
    packages: Array<{
      id: number;
      studentId: number;
      planName: string;
      remainingSessions: number;
      status: string;
    }>;
  }>({
    queryKey: ['packages-for-booking'],
    queryFn: () => apiRequest('/api/packages'),
    enabled: canBook,
  });

  const saveLessonMutation = useMutation({
    mutationFn: () => {
      const startIso = new Date(lessonForm.startAt).toISOString();
      if (editingLessonId) {
        return apiRequest(`/api/lessons/${editingLessonId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            lessonTypeId: Number(lessonForm.lessonTypeId),
            instructorId: Number(lessonForm.instructorId),
            startAt: startIso,
            durationMin: Number(lessonForm.durationMin),
            capacity: Number(lessonForm.capacity),
            requiredLevel: lessonForm.requiredLevel,
            notes: lessonForm.notes || null,
          }),
        });
      }
      return apiRequest('/api/lessons', {
        method: 'POST',
        body: JSON.stringify({
          lessonTypeId: Number(lessonForm.lessonTypeId),
          instructorId: Number(lessonForm.instructorId),
          startAt: startIso,
          durationMin: Number(lessonForm.durationMin),
          capacity: Number(lessonForm.capacity),
          requiredLevel: lessonForm.requiredLevel,
          notes: lessonForm.notes || null,
        }),
      });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingLessonId);
      setLessonModalOpen(false);
      setEditingLessonId(null);
      setLessonForm((prev) => ({ ...prev, notes: '' }));
      setFeedback({
        msg: wasEdit ? 'Clase reprogramada correctamente.' : 'Clase programada sin conflictos.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const cancelLessonMutation = useMutation({
    mutationFn: (lessonId: number) =>
      apiRequest(`/api/lessons/${lessonId}/cancel`, { method: 'PATCH' }),
    onSuccess: () => {
      setCancelLessonConfirmId(null);
      setSelectedLessonId(null);
      setFeedback({ msg: 'Clase cancelada en la agenda.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      setCancelLessonConfirmId(null);
      setFeedback({ msg: err.message, type: 'error' });
    },
  });

  const addLessonNoteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/lessons/${selectedLessonId}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          summary: noteForm.summary,
          horseNotes: noteForm.horseNotes || null,
        }),
      }),
    onSuccess: () => {
      setNoteForm({ summary: '', horseNotes: '' });
      setFeedback({ msg: 'Nota agregada a la bitácora de clase.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const createBookingMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ booking: { status: string } }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          lessonId: selectedLessonId,
          studentId: Number(bookingForm.studentId),
          horseId: bookingForm.horseId ? Number(bookingForm.horseId) : null,
          studentPackageId: bookingForm.studentPackageId
            ? Number(bookingForm.studentPackageId)
            : null,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: (res) => {
      setBookingForm({ studentId: '', horseId: '', studentPackageId: '' });
      setFeedback({
        msg:
          res.booking.status === 'waitlist'
            ? 'Cupo lleno: el estudiante quedó en lista de espera.'
            : 'Reserva confirmada correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['packages-for-booking'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const cancelBookingMutation = useMutation({
    mutationFn: (bookingId: number) =>
      apiRequest<{ refunded: boolean }>(`/api/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelación desde agenda' }),
      }),
    onSuccess: (res) => {
      setCancelBookingId(null);
      setFeedback({
        msg: res.refunded
          ? 'Reserva cancelada y sesión devuelta al paquete.'
          : 'Reserva cancelada correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['packages-for-booking'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => {
      setCancelBookingId(null);
      setFeedback({ msg: err.message, type: 'error' });
    },
  });

  const lessons = lessonsData?.lessons || [];
  const selectedLesson = lessons.find((l) => l.id === selectedLessonId) || null;

  const calendarEvents = lessons.map((l) => ({
    id: String(l.id),
    title: l.status === 'cancelled' ? `[Cancelada] ${l.lessonTypeName || l.title}` : l.lessonTypeName || l.title,
    start: l.startAt,
    end: l.endAt,
    backgroundColor: l.status === 'cancelled' ? '#465850' : l.colorHex || '#173C32',
    borderColor: l.status === 'cancelled' ? '#252A28' : '#102B25',
    extendedProps: {
      instructorName: l.instructorName,
      confirmedCount: l.confirmedCount,
      capacity: l.capacity,
      status: l.status,
    },
  }));

  const studentActivePackages = (packagesData?.packages || []).filter(
    (p) =>
      p.studentId === Number(bookingForm.studentId) &&
      p.status === 'active' &&
      p.remainingSessions > 0
  );

  const openCreateModal = (clickedDate?: Date, dateStr?: string) => {
    setEditingLessonId(null);
    const defaultType = typesData?.lessonTypes[0];
    const defaultInst = instructorsData?.instructors[0];
    let nextStart = toLocalDateTimeInput(new Date(Date.now() + 3600 * 1000));
    if (dateStr) {
      if (dateStr.includes('T') && clickedDate) {
        nextStart = toLocalDateTimeInput(clickedDate);
      } else {
        nextStart = `${dateStr.slice(0, 10)}T09:00`;
      }
    }
    setLessonForm({
      lessonTypeId: String(defaultType?.id || ''),
      instructorId: String(defaultInst?.id || ''),
      startAt: nextStart,
      durationMin: defaultType?.defaultDurationMin || 60,
      capacity: defaultType?.defaultCapacity || 1,
      requiredLevel: 'Todos',
      notes: '',
    });
    setLessonModalOpen(true);
  };

  const openEditLessonModal = (l: LessonRow) => {
    setEditingLessonId(l.id);
    setLessonForm({
      lessonTypeId: String(l.lessonTypeId),
      instructorId: String(l.instructorId),
      startAt: toLocalDateTimeInput(l.startAt),
      durationMin: l.durationMin,
      capacity: l.capacity,
      requiredLevel: l.requiredLevel,
      notes: l.notes || '',
    });
    setLessonModalOpen(true);
  };

  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640
  );

  useEffect(() => {
    const handleResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agenda y Clases"
        subtitle="Calendario diario, semanal y mensual con prevención automática de conflictos de instructor, caballo y estudiante."
        action={
          (canCreateLesson || canExportInstructorCalendar) && (
            <div className="flex flex-wrap items-center gap-2.5">
              {canExportInstructorCalendar && (
                <Button
                  variant={canCreateLesson ? 'secondary' : 'primary'}
                  size="md"
                  leftIcon={
                    <Download
                      className={`w-4 h-4 ${
                        canCreateLesson ? 'text-[#7A5E26]' : 'text-[#D4B46A]'
                      }`}
                    />
                  }
                  onClick={() => setExportModalOpen(true)}
                >
                  {me?.role === 'instructor' ? 'Descargar mi calendario' : 'Exportar calendario'}
                </Button>
              )}
              {canCreateLesson && (
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={<Plus className="w-4 h-4 text-[#D4B46A]" />}
                  onClick={() => openCreateModal()}
                >
                  Programar clase
                </Button>
              )}
            </div>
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
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar la agenda.'} type="error" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#465850] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-[#7A5E26]" />
          <span>{lessons.filter((l) => l.status !== 'cancelled').length} clases activas</span>
        </span>
        {canCreateLesson && (
          <span className="hidden md:inline text-[#465850]">
            Haz clic en un horario para programar
          </span>
        )}
      </div>

      {isLoading ? (
        <SkeletonRows rows={6} />
      ) : (
        <SurfaceCard className="p-3 sm:p-6 equus-calendar min-w-0">
          <div className="min-w-0">
            <FullCalendar
              plugins={[breezyThemePlugin, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
              initialView={isMobileViewport ? 'listWeek' : 'timeGridWeek'}
              locale={esLocale}
              firstDay={1}
              headerToolbar={
                isMobileViewport
                  ? {
                      left: 'prev,next today',
                      center: 'title',
                      right: 'listWeek,timeGridDay,dayGridMonth',
                    }
                  : {
                      left: 'prev,next today',
                      center: 'title',
                      right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
                    }
              }
              height="auto"
              slotMinTime="06:00:00"
              slotMaxTime="21:00:00"
              slotDuration="00:30:00"
              eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
              allDaySlot={false}
              nowIndicator={true}
              dayMaxEvents={3}
              events={calendarEvents}
              eventContent={(arg) => {
                const props = arg.event.extendedProps as {
                  instructorName?: string;
                  confirmedCount?: number;
                  capacity?: number;
                };
                const isDayGrid = arg.view.type === 'dayGridMonth';
                if (isDayGrid) {
                  return (
                    <div className="flex items-center justify-between gap-1 px-1 py-0.5 text-[11px] leading-tight truncate">
                      <span className="font-medium truncate">
                        {arg.timeText ? `${arg.timeText} ` : ''}
                        {arg.event.title}
                      </span>
                      <span className="opacity-85 tabular-nums shrink-0">
                        {props.confirmedCount ?? 0}/{props.capacity ?? 1}
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="px-1.5 py-1 leading-tight overflow-hidden h-full flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1 text-[10px] opacity-85 tabular-nums">
                        <span>{arg.timeText}</span>
                        <span>
                          {props.confirmedCount ?? 0}/{props.capacity ?? 1}
                        </span>
                      </div>
                      <p className="font-semibold text-[11.5px] truncate mt-0.5">
                        {arg.event.title}
                      </p>
                    </div>
                    {props.instructorName && (
                      <p className="text-[10px] opacity-85 truncate">
                        {props.instructorName}
                      </p>
                    )}
                  </div>
                );
              }}
              eventClick={(info) => {
                setSelectedLessonId(Number(info.event.id));
              }}
              dateClick={(info) => {
                if (!canCreateLesson) return;
                openCreateModal(info.date, info.dateStr);
              }}
            />
          </div>
        </SurfaceCard>
      )}

      {/* Create / Edit Lesson Modal */}
      <EquusModal
        open={lessonModalOpen}
        onClose={() => {
          setLessonModalOpen(false);
          setEditingLessonId(null);
        }}
        title={editingLessonId ? 'Editar / Reprogramar clase' : 'Programar nueva clase'}
        subtitle="El sistema valida automáticamente la disponibilidad del instructor"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Tipo de clase"
              value={lessonForm.lessonTypeId}
              onChange={(e) => {
                const t = typesData?.lessonTypes.find((x) => x.id === Number(e.target.value));
                setLessonForm({
                  ...lessonForm,
                  lessonTypeId: e.target.value,
                  durationMin: t?.defaultDurationMin || lessonForm.durationMin,
                  capacity: t?.defaultCapacity || lessonForm.capacity,
                });
              }}
              placeholder="Seleccionar..."
              options={(typesData?.lessonTypes || []).map((t) => ({ value: t.id, label: t.name }))}
            />

            <Select
              label="Instructor"
              value={lessonForm.instructorId}
              onChange={(e) => setLessonForm({ ...lessonForm, instructorId: e.target.value })}
              placeholder="Seleccionar..."
              options={(instructorsData?.instructors || []).map((i) => ({
                value: i.id,
                label: `${i.firstName} ${i.lastName}`,
              }))}
            />

            <Input
              label="Fecha y hora de inicio"
              type="datetime-local"
              value={lessonForm.startAt}
              onChange={(e) => setLessonForm({ ...lessonForm, startAt: e.target.value })}
            />

            <Input
              label="Duración (min)"
              type="number"
              min={15}
              max={240}
              value={lessonForm.durationMin}
              onChange={(e) => setLessonForm({ ...lessonForm, durationMin: Number(e.target.value) })}
            />

            <Input
              label="Capacidad (cupos)"
              type="number"
              min={1}
              max={20}
              value={lessonForm.capacity}
              onChange={(e) => setLessonForm({ ...lessonForm, capacity: Number(e.target.value) })}
            />

            <Select
              label="Nivel requerido"
              value={lessonForm.requiredLevel}
              onChange={(e) => setLessonForm({ ...lessonForm, requiredLevel: e.target.value })}
              options={[
                { value: 'Todos', label: 'Todos los niveles' },
                ...(me?.settings?.equestrianLevelsJson || [
                  'Iniciación',
                  'Básico',
                  'Intermedio',
                  'Avanzado',
                  'Competitivo',
                ]).map((lvl) => ({ value: lvl, label: lvl })),
              ]}
            />
          </div>

          <Input
            label="Notas operativas (opcional)"
            value={lessonForm.notes}
            onChange={(e) => setLessonForm({ ...lessonForm, notes: e.target.value })}
            placeholder="Indicaciones técnicas o de material..."
          />

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-[#173C32]/12">
            <Button
              variant="secondary"
              className="w-full sm:w-auto min-h-[44px]"
              onClick={() => {
                setLessonModalOpen(false);
                setEditingLessonId(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto min-h-[44px]"
              loading={saveLessonMutation.isPending}
              disabled={
                !lessonForm.lessonTypeId ||
                !lessonForm.instructorId ||
                !lessonForm.startAt
              }
              onClick={() => saveLessonMutation.mutate()}
            >
              {editingLessonId ? 'Guardar cambios' : 'Programar clase'}
            </Button>
          </div>
        </div>
      </EquusModal>

      {/* Lesson Detail, Booking & Notes Modal */}
      <EquusModal
        open={!!selectedLesson}
        onClose={() => setSelectedLessonId(null)}
        title={selectedLesson?.lessonTypeName || selectedLesson?.title || ''}
        subtitle={
          selectedLesson
            ? `${formatDateTime(selectedLesson.startAt)} · ${selectedLesson.instructorName}${
                selectedLesson.status === 'cancelled' ? ' · CANCELADA' : ''
              }`
            : ''
        }
      >
        {selectedLesson && (
          <div className="space-y-6">
            {canCreateLesson && selectedLesson.status !== 'cancelled' && (
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEditLessonModal(selectedLesson)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar / Reprogramar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCancelLessonConfirmId(selectedLesson.id)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-[#9E2A2B]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#9E2A2B] hover:bg-[#9E2A2B]/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Cancelar clase</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 text-xs border-b border-[#173C32]/12 pb-4">
              <div>
                <p className="text-[#465850] flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  <span>Cupos confirmados</span>
                </p>
                <p className="text-base font-semibold text-[#102B25] tabular-nums mt-1">
                  {selectedLesson.confirmedCount} / {selectedLesson.capacity}
                </p>
              </div>
              <div>
                <p className="text-[#465850] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Lista de espera</span>
                </p>
                <p className="text-base font-semibold text-[#102B25] tabular-nums mt-1">
                  {selectedLesson.waitlistCount}
                </p>
              </div>
              <div>
                <p className="text-[#465850] flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Nivel</span>
                </p>
                <p className="text-base font-semibold text-[#102B25] mt-1">
                  {selectedLesson.requiredLevel}
                </p>
              </div>
            </div>

            {selectedLesson.notes && (
              <p className="text-xs text-[#252A28] rounded-md bg-[#EFE9DA]/65 px-3 py-2 border border-[#173C32]/15">
                <strong className="text-[#102B25]">Nota operativa: </strong>
                {selectedLesson.notes}
              </p>
            )}

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#102B25]">Reservas en esta sesión</h3>
              {selectedLesson.bookings.filter((b) => b.status !== 'cancelled').length === 0 ? (
                <p className="text-xs text-[#465850]">Sin reservas registradas todavía.</p>
              ) : (
                <div className="divide-y divide-[#173C32]/10">
                  {selectedLesson.bookings
                    .filter((b) => b.status !== 'cancelled')
                    .map((b) => (
                      <div key={b.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                        <div>
                          <p className="font-medium text-[#102B25]">{b.studentName}</p>
                          <p className="text-[#465850]">
                            Caballo: {b.horseName || 'Por asignar'} ·{' '}
                            {b.status === 'waitlist' ? 'En lista de espera' : 'Confirmado'}
                          </p>
                        </div>
                        {canBook && (
                          <button
                            type="button"
                            onClick={() => setCancelBookingId(b.id)}
                            className="inline-flex items-center gap-1 text-[#9E2A2B] hover:underline shrink-0 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancelar</span>
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {canBook && selectedLesson.status !== 'cancelled' && (
              <div className="pt-4 border-t border-[#173C32]/12 space-y-3">
                <h3 className="text-sm font-semibold text-[#102B25]">
                  {selectedLesson.confirmedCount >= selectedLesson.capacity
                    ? 'Agregar a lista de espera'
                    : 'Nueva reserva'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    value={bookingForm.studentId}
                    onChange={(e) =>
                      setBookingForm({ ...bookingForm, studentId: e.target.value, studentPackageId: '' })
                    }
                    placeholder="Seleccionar estudiante *"
                    options={(studentsData?.students || []).map((st) => ({
                      value: st.id,
                      label: `${st.firstName} ${st.lastName}`,
                    }))}
                  />

                  <Select
                    value={bookingForm.horseId}
                    onChange={(e) => setBookingForm({ ...bookingForm, horseId: e.target.value })}
                    placeholder="Caballo (opcional / luego)"
                    options={(horsesData?.horses || []).map((h) => ({
                      value: h.id,
                      label: h.name,
                    }))}
                  />
                </div>

                {bookingForm.studentId && (
                  <Select
                    value={bookingForm.studentPackageId}
                    onChange={(e) =>
                      setBookingForm({ ...bookingForm, studentPackageId: e.target.value })
                    }
                    placeholder="Sin descontar de paquete (pago suelto / cortesía)"
                    options={studentActivePackages.map((pk) => ({
                      value: pk.id,
                      label: `${pk.planName} (${pk.remainingSessions} sesiones disponibles)`,
                    }))}
                  />
                )}

                <Button
                  variant="primary"
                  fullWidth
                  loading={createBookingMutation.isPending}
                  disabled={!bookingForm.studentId}
                  onClick={() => createBookingMutation.mutate()}
                >
                  Confirmar reserva
                </Button>
              </div>
            )}

            {/* Lesson Bitácora / Notes */}
            <div className="pt-4 border-t border-[#173C32]/12 space-y-3">
              <h3 className="text-sm font-semibold text-[#102B25]">Bitácora técnica de la clase</h3>
              {(selectedLesson.lessonNotes || []).length === 0 ? (
                <p className="text-xs text-[#465850]">Sin anotaciones registradas en esta sesión.</p>
              ) : (
                <div className="space-y-2">
                  {(selectedLesson.lessonNotes || []).map((n) => (
                    <div key={n.id} className="text-xs py-1.5 border-b border-[#173C32]/10">
                      <p className="text-[#252A28]">{n.summary}</p>
                      {n.horseNotes && (
                        <p className="text-[#465850] mt-0.5">Caballos: {n.horseNotes}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canAddLessonNote && (
                <div className="space-y-2.5 pt-1">
                  <input
                    type="text"
                    value={noteForm.summary}
                    onChange={(e) => setNoteForm({ ...noteForm, summary: e.target.value })}
                    placeholder="Resumen técnico de la sesión..."
                    className="w-full min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={noteForm.horseNotes}
                      onChange={(e) => setNoteForm({ ...noteForm, horseNotes: e.target.value })}
                      placeholder="Novedades de caballos (opcional)"
                      className="flex-1 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                    />
                    <button
                      type="button"
                      disabled={noteForm.summary.trim().length < 2 || addLessonNoteMutation.isPending}
                      onClick={() => addLessonNoteMutation.mutate()}
                      className="min-h-[42px] rounded-lg bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
                    >
                      {addLessonNoteMutation.isPending ? 'Guardando...' : 'Guardar nota'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </EquusModal>

      <ConfirmDialog
        open={cancelBookingId !== null}
        onClose={() => setCancelBookingId(null)}
        onConfirm={() => cancelBookingId && cancelBookingMutation.mutate(cancelBookingId)}
        title="Cancelar reserva"
        description="Si la cancelación cumple el tiempo mínimo de aviso, la sesión descontada se devolverá automáticamente al paquete y se notificará a la lista de espera."
        confirmLabel="Confirmar cancelación"
        loading={cancelBookingMutation.isPending}
      />

      <ConfirmDialog
        open={cancelLessonConfirmId !== null}
        onClose={() => setCancelLessonConfirmId(null)}
        onConfirm={() =>
          cancelLessonConfirmId && cancelLessonMutation.mutate(cancelLessonConfirmId)
        }
        title="Cancelar clase completa"
        description="La clase pasará a estado cancelado en la agenda y no permitirá nuevas reservas."
        confirmLabel="Sí, cancelar clase"
        loading={cancelLessonMutation.isPending}
      />

      <InstructorScheduleExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        instructorsList={instructorsData?.instructors || []}
      />
    </div>
  );
};
