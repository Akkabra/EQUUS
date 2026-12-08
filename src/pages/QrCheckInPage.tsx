import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Shield,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatTime } from '../lib/formatters.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Button } from '../ui/components.tsx';
import { FeedbackBanner, SurfaceCard } from '../components/UI.tsx';

interface CandidateBooking {
  bookingId: number;
  lessonId: number;
  lessonTitle: string;
  lessonTypeName: string;
  startAt: string;
  endAt: string;
  durationMin: number;
  arenaName: string;
  instructorName: string;
  studentId: number;
  studentName: string;
  horseId: number | null;
  horseName: string | null;
  attendanceStatus: string | null;
  attendanceRecordedAt: string | null;
}

interface PreviewResponse {
  valid: boolean;
  mode: 'staff_preview' | 'unlinked_profile' | 'student_checkin';
  session: {
    id: number;
    lessonId: number | null;
    sessionDate: string;
    expiresAt: string;
  };
  lesson: {
    id: number;
    title: string;
    startAt: string;
    arenaName: string;
    instructorName: string;
    lessonTypeName: string;
  } | null;
  candidates: CandidateBooking[];
}

interface CheckInOutcome {
  alreadyRecorded: boolean;
  attendance: {
    id: number;
    status: string;
    recordedAt: string;
  };
  booking: CandidateBooking;
}

export const QrCheckInPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const { me } = useAuth();
  const queryClient = useQueryClient();

  const autoSubmittedRef = useRef<string | null>(null);
  const [confirmedResult, setConfirmedResult] = useState<CheckInOutcome | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const previewQuery = useQuery<PreviewResponse>({
    queryKey: ['qr-checkin-preview', token],
    queryFn: () =>
      apiRequest<PreviewResponse>(
        `/api/attendance/qr-checkin/preview?token=${encodeURIComponent(token)}`
      ),
    enabled: token.length >= 16,
    retry: false,
  });

  const checkInMutation = useMutation({
    mutationFn: (payload: { token: string; bookingId?: number }) =>
      apiRequest<CheckInOutcome>('/api/attendance/qr-checkin', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setSubmitError(null);
      setConfirmedResult(res);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['lessons-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-qr-session'] });
    },
    onError: (err: Error) => {
      setSubmitError(err.message);
    },
  });

  useEffect(() => {
    const data = previewQuery.data;
    if (!data || data.mode !== 'student_checkin' || !token) return;
    if (confirmedResult) return;

    if (data.candidates.length === 1) {
      const only = data.candidates[0];
      if (only.attendanceStatus === 'present' || only.attendanceStatus === 'late') {
        setConfirmedResult({
          alreadyRecorded: true,
          attendance: {
            id: only.bookingId,
            status: only.attendanceStatus,
            recordedAt: only.attendanceRecordedAt || new Date().toISOString(),
          },
          booking: only,
        });
        return;
      }

      const key = `${token}:${only.bookingId}`;
      if (autoSubmittedRef.current !== key && !checkInMutation.isPending) {
        autoSubmittedRef.current = key;
        checkInMutation.mutate({ token, bookingId: only.bookingId });
      }
    }
  }, [previewQuery.data, token, confirmedResult, checkInMutation]);

  if (!token) {
    return (
      <div className="max-w-lg mx-auto py-4 space-y-5">
        <SurfaceCard className="p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#9E2A2B]/10 text-[#9E2A2B] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
            Código QR no especificado
          </h1>
          <p className="text-sm text-[#465850] leading-relaxed">
            Escanea nuevamente el código QR visible en la escuela o en el Panel del instructor usando la cámara de tu teléfono.
          </p>
          <div className="pt-2 flex justify-center">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg bg-[#173C32] px-5 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver al Panel</span>
            </Link>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-2 sm:py-4 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#465850] hover:text-[#102B25] min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver al Panel</span>
        </Link>
        <span className="text-xs text-[#465850]">{me?.school.name || 'EQUUS'}</span>
      </div>

      {submitError && (
        <FeedbackBanner message={submitError} onDismiss={() => setSubmitError(null)} />
      )}

      {previewQuery.isLoading && (
        <SurfaceCard className="p-8 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#173C32] mx-auto animate-spin" />
          <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
            Verificando código de asistencia...
          </h1>
          <p className="text-sm text-[#465850]">
            Validando tu reserva confirmada en {me?.school.name || 'la escuela'}.
          </p>
        </SurfaceCard>
      )}

      {previewQuery.isError && (
        <SurfaceCard className="p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#9E2A2B]/10 text-[#9E2A2B] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
            No se pudo validar el código QR
          </h1>
          <p className="text-sm text-[#465850] leading-relaxed">
            {(previewQuery.error as Error)?.message ||
              'El código expiró o no es válido para esta institución.'}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <Link
              to="/agenda"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-5 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[44px]"
            >
              <CalendarDays className="w-4 h-4 text-[#D4B46A]" />
              <span>Ver mi agenda</span>
            </Link>
          </div>
        </SurfaceCard>
      )}

      {/* Confirmed Check-In Success State */}
      {confirmedResult && (
        <SurfaceCard className="overflow-hidden border-[#173C32]/25">
          <div className="bg-[#102B25] text-[#FAF8F3] px-6 py-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-[#173C32] border border-[#B89A5A]/60 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-[#D4B46A]" />
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold">
              {confirmedResult.alreadyRecorded
                ? 'Asistencia ya registrada'
                : '¡Asistencia confirmada!'}
            </h1>
            <p className="text-xs text-[#E8D49E]">
              {confirmedResult.booking.studentName} · Registrado a las{' '}
              {formatTime(confirmedResult.attendance.recordedAt)}
            </p>
          </div>

          <div className="p-6 space-y-4">
            <div className="divide-y divide-[#173C32]/12 rounded-lg border border-[#173C32]/14 bg-[#EFE9DA]/45">
              <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#465850]">Clase</span>
                <span className="font-semibold text-[#102B25] text-right">
                  {confirmedResult.booking.lessonTypeName || confirmedResult.booking.lessonTitle}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#465850]">Horario</span>
                <span className="font-medium text-[#102B25] tabular-nums text-right">
                  {formatDate(confirmedResult.booking.startAt)} ·{' '}
                  {formatTime(confirmedResult.booking.startAt)}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#465850]">Instructor</span>
                <span className="font-medium text-[#102B25] text-right">
                  {confirmedResult.booking.instructorName}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#465850]">Pista</span>
                <span className="font-medium text-[#102B25] text-right">
                  {confirmedResult.booking.arenaName}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-[#465850]">Caballo asignado</span>
                <span className="font-medium text-[#102B25] text-right">
                  {confirmedResult.booking.horseName || 'Por asignar en pista'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Link
                to="/agenda"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-4 py-3 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[48px]"
              >
                <CalendarDays className="w-4 h-4 text-[#D4B46A]" />
                <span>Ver mi agenda</span>
              </Link>
              <Link
                to="/"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-[#173C32]/25 bg-white px-4 py-3 text-sm font-medium text-[#102B25] hover:bg-[#EFE9DA] min-h-[48px]"
              >
                <span>Ir al Panel</span>
              </Link>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* Staff Testing Preview Mode */}
      {!confirmedResult && previewQuery.data?.mode === 'staff_preview' && (
        <SurfaceCard className="p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#EFE9DA] text-[#173C32] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
                Código QR válido y activo
              </h1>
              <p className="mt-1 text-sm text-[#465850] leading-relaxed">
                Iniciaste sesión con perfil de personal ({me?.role}). Cuando un estudiante o acudiente escanee este mismo QR desde su móvil, su asistencia se registrará automáticamente en su reserva confirmada de hoy.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/50 p-4 text-xs text-[#252A28] space-y-1 tabular-nums">
            <p>
              <strong className="text-[#102B25]">Alcance:</strong>{' '}
              {previewQuery.data.lesson
                ? `${previewQuery.data.lesson.lessonTypeName} · ${formatTime(previewQuery.data.lesson.startAt)}`
                : 'Todas las clases confirmadas de hoy'}
            </p>
            <p>
              <strong className="text-[#102B25]">Vigencia:</strong>{' '}
              {formatDate(previewQuery.data.session.sessionDate)} hasta las{' '}
              {formatTime(previewQuery.data.session.expiresAt)}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <Link
              to="/asistencia"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-4 py-3 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[48px]"
            >
              <span>Abrir Control de Asistencia</span>
            </Link>
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-[#173C32]/25 bg-white px-4 py-3 text-sm font-medium text-[#102B25] hover:bg-[#EFE9DA] min-h-[48px]"
            >
              <span>Volver al Panel</span>
            </Link>
          </div>
        </SurfaceCard>
      )}

      {/* Unlinked Profile State */}
      {!confirmedResult && previewQuery.data?.mode === 'unlinked_profile' && (
        <SurfaceCard className="p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#B89A5A]/15 text-[#7A5E26] flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
            Cuenta pendiente de vinculación
          </h1>
          <p className="text-sm text-[#465850] leading-relaxed">
            Tu correo ({me?.profile.email}) aún no está asociado a una ficha de estudiante en {me?.school.name}. Solicita al administrador vincular tu ficha para usar el check-in por QR.
          </p>
          <div className="pt-1 flex justify-center">
            <Link
              to="/mi-perfil"
              className="inline-flex items-center justify-center rounded-lg bg-[#173C32] px-5 py-3 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[48px]"
            >
              Ver mi perfil
            </Link>
          </div>
        </SurfaceCard>
      )}

      {/* Student/Guardian Booking List or Empty State */}
      {!confirmedResult && previewQuery.data?.mode === 'student_checkin' && (
        <>
          {previewQuery.data.candidates.length === 0 ? (
            <SurfaceCard className="p-6 sm:p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#EFE9DA] text-[#173C32] flex items-center justify-center mx-auto">
                <CalendarDays className="w-6 h-6" />
              </div>
              <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
                Sin reservas confirmadas para hoy
              </h1>
              <p className="text-sm text-[#465850] leading-relaxed">
                {previewQuery.data.lesson
                  ? `No encontramos una reserva confirmada tuya para "${previewQuery.data.lesson.lessonTypeName}" (${formatTime(previewQuery.data.lesson.startAt)}).`
                  : 'No encontramos clases confirmadas a tu nombre para la jornada de hoy.'}
              </p>
              <div className="pt-1 flex flex-col sm:flex-row gap-2.5 justify-center">
                <Link
                  to="/agenda"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-5 py-3 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] min-h-[48px]"
                >
                  <CalendarDays className="w-4 h-4 text-[#D4B46A]" />
                  <span>Ir a la Agenda</span>
                </Link>
              </div>
            </SurfaceCard>
          ) : previewQuery.data.candidates.length === 1 && checkInMutation.isPending ? (
            <SurfaceCard className="p-8 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#173C32] mx-auto animate-spin" />
              <h1 className="font-serif text-2xl font-semibold text-[#102B25]">
                Registrando tu asistencia...
              </h1>
              <p className="text-sm text-[#465850]">
                Confirmando ingreso para {previewQuery.data.candidates[0].studentName}.
              </p>
            </SurfaceCard>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#102B25]">
                  Confirmar asistencia
                </h1>
                <p className="text-sm text-[#465850]">
                  Selecciona la clase correspondiente para registrar tu llegada mediante código QR.
                </p>
              </div>

              <div className="space-y-3">
                {previewQuery.data.candidates.map((cand) => {
                  const alreadyDone =
                    cand.attendanceStatus === 'present' || cand.attendanceStatus === 'late';
                  return (
                    <SurfaceCard key={cand.bookingId} className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#7A5E26]">
                            {cand.studentName}
                          </p>
                          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#102B25]">
                            {cand.lessonTypeName || cand.lessonTitle}
                          </h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#465850] tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#7A5E26]" />
                              {formatTime(cand.startAt)} ({cand.durationMin} min)
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#7A5E26]" />
                              {cand.arenaName}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#465850]">
                            Instructor: {cand.instructorName}
                            {cand.horseName ? ` · Caballo: ${cand.horseName}` : ''}
                          </p>
                        </div>
                      </div>

                      {alreadyDone ? (
                        <div className="rounded-lg bg-[#173C32]/10 border border-[#173C32]/25 px-4 py-3 text-xs font-medium text-[#102B25] flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#173C32] shrink-0" />
                          <span>Asistencia ya registrada para esta sesión.</span>
                        </div>
                      ) : (
                        <Button
                          variant="primary"
                          size="lg"
                          fullWidth
                          loading={checkInMutation.isPending}
                          onClick={() =>
                            checkInMutation.mutate({ token, bookingId: cand.bookingId })
                          }
                          leftIcon={<CheckCircle2 className="w-4 h-4 text-[#D4B46A]" />}
                        >
                          Registrar asistencia ahora
                        </Button>
                      )}
                    </SurfaceCard>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
