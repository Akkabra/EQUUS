import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Search, ShieldAlert, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ATTENDANCE_STATUS_LABELS, formatDateTime, toLocalDateInput } from '../lib/formatters.ts';
import {
  EmptyState,
  FeedbackBanner,
  PageHeader,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

interface LessonForAttendance {
  id: number;
  title: string;
  startAt: string;
  arenaName: string;
  instructorName: string;
  status: string;
  bookings: Array<{
    id: number;
    studentId: number;
    studentName: string;
    horseName: string | null;
    status: string;
    attendanceStatus: string | null;
    attendanceObservations: string | null;
  }>;
}

export const AttendancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<'today' | 'week' | 'all'>('all');
  const [search, setSearch] = useState('');
  const [observationsMap, setObservationsMap] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const { data, isLoading, isError, error } = useQuery<{ lessons: LessonForAttendance[] }>({
    queryKey: ['lessons-attendance'],
    queryFn: () => apiRequest('/api/lessons'),
  });

  const markMutation = useMutation({
    mutationFn: (payload: { bookingId: number; status: string; observations?: string }) =>
      apiRequest('/api/attendance', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Asistencia actualizada correctamente.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const todayStr = toLocalDateInput();
  const weekAhead = new Date();
  weekAhead.setDate(weekAhead.getDate() + 7);
  const weekAheadStr = toLocalDateInput(weekAhead);

  const activeLessons = (data?.lessons || []).filter(
    (l) => l.bookings.some((b) => b.status === 'confirmed') && l.status !== 'cancelled'
  );

  const todayCount = activeLessons.filter(
    (l) => toLocalDateInput(new Date(l.startAt)) === todayStr
  ).length;

  const weekCount = activeLessons.filter((l) => {
    const d = toLocalDateInput(new Date(l.startAt));
    return d >= todayStr && d <= weekAheadStr;
  }).length;

  const filteredLessons = activeLessons.filter((l) => {
    const d = toLocalDateInput(new Date(l.startAt));
    if (period === 'today' && d !== todayStr) return false;
    if (period === 'week' && (d < todayStr || d > weekAheadStr)) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.title.toLowerCase().includes(q) ||
      l.instructorName.toLowerCase().includes(q) ||
      l.bookings.some(
        (b) => b.status === 'confirmed' && b.studentName.toLowerCase().includes(q)
      )
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control de Asistencia"
        subtitle="Registro táctil optimizado para dispositivos móviles, con registro automático de actividad equina."
      />

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {isError && (
        <FeedbackBanner message={(error as Error)?.message || 'Error al cargar asistencia.'} type="error" />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/80 max-w-full overflow-x-auto equus-scrollbar-none">
          <button
            type="button"
            onClick={() => setPeriod('today')}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              period === 'today' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
            }`}
          >
            Hoy ({todayCount})
          </button>
          <button
            type="button"
            onClick={() => setPeriod('week')}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              period === 'week' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
            }`}
          >
            Próximos 7 días ({weekCount})
          </button>
          <button
            type="button"
            onClick={() => setPeriod('all')}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              period === 'all' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
            }`}
          >
            Todas ({activeLessons.length})
          </button>
        </div>

        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por estudiante o instructor..."
            className="w-full min-h-[44px] rounded-lg border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : filteredLessons.length === 0 ? (
        <EmptyState
          title="Sin reservas para el filtro actual"
          description="Cambia el rango de fechas o verifica que existan clases con reservas confirmadas en la agenda."
        />
      ) : (
        <div className="space-y-5">
          {filteredLessons.map((lesson) => (
            <SurfaceCard key={lesson.id} className="overflow-hidden">
              <div className="px-5 py-4 border-b border-[#173C32]/14 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#EFE9DA]/55">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                    {lesson.title}
                  </h2>
                  <p className="text-xs text-[#465850]">
                    {formatDateTime(lesson.startAt)} · {lesson.instructorName}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#173C32]/10">
                {lesson.bookings
                  .filter((b) => b.status === 'confirmed')
                  .map((b) => {
                    const currentStatus = b.attendanceStatus;
                    const obsValue =
                      observationsMap[b.id] !== undefined
                        ? observationsMap[b.id]
                        : b.attendanceObservations || '';
                    const obsChanged =
                      observationsMap[b.id] !== undefined &&
                      observationsMap[b.id] !== (b.attendanceObservations || '');

                    return (
                      <div key={b.id} className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-[#102B25]">{b.studentName}</p>
                            <p className="text-xs text-[#465850]">
                              Caballo: {b.horseName || 'Sin caballo asignado'}
                              {currentStatus
                                ? ` · Estado: ${ATTENDANCE_STATUS_LABELS[currentStatus] || currentStatus}`
                                : ' · Pendiente'}
                            </p>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2">
                            <button
                              type="button"
                              disabled={markMutation.isPending}
                              onClick={() =>
                                markMutation.mutate({
                                  bookingId: b.id,
                                  status: 'present',
                                  observations: obsValue,
                                })
                              }
                              className={`min-h-[46px] sm:min-h-[44px] px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                                currentStatus === 'present'
                                  ? 'bg-[#173C32] text-[#FAF8F3] border-[#173C32]'
                                  : 'bg-white border-[#252A28]/20 text-[#252A28] hover:border-[#173C32] hover:bg-[#EFE9DA]/50'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Asistió</span>
                            </button>
                            <button
                              type="button"
                              disabled={markMutation.isPending}
                              onClick={() =>
                                markMutation.mutate({
                                  bookingId: b.id,
                                  status: 'late',
                                  observations: obsValue,
                                })
                              }
                              className={`min-h-[46px] sm:min-h-[44px] px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                                currentStatus === 'late'
                                  ? 'bg-[#B89A5A] text-[#102B25] border-[#B89A5A] font-semibold'
                                  : 'bg-white border-[#252A28]/20 text-[#252A28] hover:border-[#173C32] hover:bg-[#EFE9DA]/50'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>Tarde</span>
                            </button>
                            <button
                              type="button"
                              disabled={markMutation.isPending}
                              onClick={() =>
                                markMutation.mutate({
                                  bookingId: b.id,
                                  status: 'excused',
                                  observations: obsValue,
                                })
                              }
                              className={`min-h-[46px] sm:min-h-[44px] px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                                currentStatus === 'excused'
                                  ? 'bg-[#465850] text-[#FAF8F3] border-[#465850]'
                                  : 'bg-white border-[#252A28]/20 text-[#252A28] hover:border-[#173C32] hover:bg-[#EFE9DA]/50'
                              }`}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Excusa</span>
                            </button>
                            <button
                              type="button"
                              disabled={markMutation.isPending}
                              onClick={() =>
                                markMutation.mutate({
                                  bookingId: b.id,
                                  status: 'absent',
                                  observations: obsValue,
                                })
                              }
                              className={`min-h-[46px] sm:min-h-[44px] px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                                currentStatus === 'absent'
                                  ? 'bg-[#9E2A2B] text-[#FAF8F3] border-[#9E2A2B]'
                                  : 'bg-white border-[#252A28]/20 text-[#252A28] hover:border-[#173C32] hover:bg-[#EFE9DA]/50'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Falta</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={obsValue}
                            onChange={(e) =>
                              setObservationsMap((prev) => ({ ...prev, [b.id]: e.target.value }))
                            }
                            placeholder="Observación rápida de la sesión (opcional)..."
                            className="flex-1 min-h-[42px] rounded-lg border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
                          />
                          {currentStatus && obsChanged && (
                            <button
                              type="button"
                              disabled={markMutation.isPending}
                              onClick={() =>
                                markMutation.mutate({
                                  bookingId: b.id,
                                  status: currentStatus,
                                  observations: obsValue,
                                })
                              }
                              className="min-h-[42px] rounded-lg bg-[#173C32] px-4 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] whitespace-nowrap"
                            >
                              Guardar nota
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
    </div>
  );
};
