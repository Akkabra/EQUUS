import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Maximize2,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatTime, toLocalDateInput } from '../lib/formatters.ts';
import { Button, Select } from '../ui/components.tsx';
import { EquusModal, FeedbackBanner, SurfaceCard } from './UI.tsx';

export interface DashboardLessonOption {
  id: number;
  title: string;
  startAt: string;
  instructorName: string;
  arenaName: string;
  status: string;
  lessonTypeName?: string;
}

interface QrSessionResponse {
  session: {
    id: number;
    lessonId: number | null;
    token: string;
    sessionDate: string;
    expiresAt: string;
    scansCount: number;
    createdAt: string;
  };
  lesson: {
    id: number;
    title: string;
    startAt: string;
    instructorName: string;
    arenaName: string;
    lessonTypeName: string;
  } | null;
  recentCheckins: Array<{
    id: number;
    studentName: string;
    lessonTitle: string;
    recordedAt: string;
  }>;
}

export const DashboardAttendanceQR: React.FC<{
  todaySchedule: DashboardLessonOption[];
  schoolName?: string;
}> = ({ todaySchedule, schoolName = 'EQUUS' }) => {
  const queryClient = useQueryClient();
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [kioskOpen, setKioskOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeTodayLessons = useMemo(
    () => todaySchedule.filter((l) => l.status !== 'cancelled'),
    [todaySchedule]
  );

  const queryPath = selectedLessonId
    ? `/api/attendance/qr-session?lessonId=${encodeURIComponent(selectedLessonId)}`
    : '/api/attendance/qr-session';

  const { data, isLoading, isError, error } = useQuery<QrSessionResponse>({
    queryKey: ['attendance-qr-session', selectedLessonId || 'all'],
    queryFn: () => apiRequest<QrSessionResponse>(queryPath),
    refetchInterval: 45_000,
  });

  const rotateMutation = useMutation({
    mutationFn: () =>
      apiRequest<QrSessionResponse>('/api/attendance/qr-session', {
        method: 'POST',
        body: JSON.stringify({
          lessonId: selectedLessonId ? Number(selectedLessonId) : null,
        }),
      }),
    onSuccess: (nextData) => {
      setActionError(null);
      queryClient.setQueryData(['attendance-qr-session', selectedLessonId || 'all'], nextData);
    },
    onError: (err: Error) => {
      setActionError(err.message);
    },
  });

  const checkInUrl = useMemo(() => {
    if (!data?.session?.token || typeof window === 'undefined') return '';
    return `${window.location.origin}/asistencia-qr?token=${encodeURIComponent(data.session.token)}`;
  }, [data?.session?.token]);

  useEffect(() => {
    let cancelled = false;
    if (!checkInUrl) {
      setQrDataUrl('');
      return;
    }

    QRCode.toDataURL(checkInUrl, {
      width: 380,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#102B25',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setActionError('No se pudo renderizar la imagen del código QR.');
      });

    return () => {
      cancelled = true;
    };
  }, [checkInUrl]);

  const handleCopyLink = async () => {
    if (!checkInUrl) return;
    try {
      await navigator.clipboard.writeText(checkInUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setActionError('No se pudo copiar el enlace al portapapeles.');
    }
  };

  const handleDownloadPng = async () => {
    if (!checkInUrl) return;
    try {
      const highRes = await QRCode.toDataURL(checkInUrl, {
        width: 840,
        margin: 3,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#102B25',
          light: '#FFFFFF',
        },
      });
      const a = document.createElement('a');
      a.href = highRes;
      a.download = `equus-asistencia-qr-${data?.session.sessionDate || toLocalDateInput()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setActionError('No se pudo descargar la imagen QR.');
    }
  };

  const scopeLabel = data?.lesson
    ? `${data.lesson.lessonTypeName || data.lesson.title} · ${formatTime(data.lesson.startAt)}`
    : 'Todas las clases de hoy';

  return (
    <>
      <SurfaceCard className="overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#173C32]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-serif text-xl font-semibold text-[#102B25]">
              Asistencia móvil por código QR
            </h2>
            <p className="text-xs text-[#465850]">
              Código único para que los alumnos confirmen su llegada escaneando con la cámara de su teléfono
            </p>
          </div>
          {data?.session && (
            <button
              type="button"
              onClick={() => setKioskOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#173C32] hover:text-[#102B25] hover:underline whitespace-nowrap self-start sm:self-center min-h-[36px]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Vista amplia para recepción</span>
            </button>
          )}
        </div>

        {(actionError || isError) && (
          <div className="px-5 sm:px-6 pt-4">
            <FeedbackBanner
              message={actionError || (error as Error)?.message || 'No se pudo cargar el QR.'}
              onDismiss={() => setActionError(null)}
            />
          </div>
        )}

        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* QR Code Visual Frame */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[240px] aspect-square rounded-xl border border-[#173C32]/20 bg-white p-3.5 shadow-[0_6px_20px_-10px_rgba(16,43,37,0.18)] flex items-center justify-center">
              {isLoading || rotateMutation.isPending || !qrDataUrl ? (
                <div className="flex flex-col items-center gap-2 text-[#465850]">
                  <Loader2 className="w-7 h-7 text-[#173C32] animate-spin" />
                  <span className="text-xs">Generando código único...</span>
                </div>
              ) : (
                <img
                  src={qrDataUrl}
                  alt={`Código QR de asistencia ${scopeLabel}`}
                  className="w-full h-full object-contain select-none"
                  draggable={false}
                />
              )}
            </div>

            {data?.session && (
              <p className="mt-3 text-xs text-[#465850] text-center tabular-nums">
                {scopeLabel} · Vence {formatTime(data.session.expiresAt)} ·{' '}
                {data.session.scansCount}{' '}
                {data.session.scansCount === 1 ? 'registro' : 'registros'}
              </p>
            )}
          </div>

          {/* Controls, Scope & Recent Check-ins */}
          <div className="lg:col-span-7 space-y-4">
            <Select
              label="Alcance del código QR"
              value={selectedLessonId}
              onChange={(e) => setSelectedLessonId(e.target.value)}
              hint="En modo jornada completa, el sistema identifica automáticamente la clase confirmada del alumno hoy."
            >
              <option value="">Jornada completa de hoy (auto-detección de clase)</option>
              {activeTodayLessons.map((lesson) => (
                <option key={lesson.id} value={String(lesson.id)}>
                  {formatTime(lesson.startAt)} · {lesson.lessonTypeName || lesson.title} ({lesson.instructorName})
                </option>
              ))}
            </Select>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="md"
                loading={rotateMutation.isPending}
                onClick={() => rotateMutation.mutate()}
                leftIcon={<RefreshCw className="w-4 h-4 text-[#D4B46A]" />}
                className="flex-1 sm:flex-none"
              >
                Generar nuevo QR
              </Button>

              <Button
                variant="secondary"
                size="md"
                onClick={handleDownloadPng}
                disabled={!qrDataUrl}
                leftIcon={<Download className="w-4 h-4 text-[#173C32]" />}
                className="flex-1 sm:flex-none"
              >
                Descargar PNG
              </Button>

              <Button
                variant="outline"
                size="md"
                onClick={handleCopyLink}
                disabled={!checkInUrl}
                leftIcon={
                  copied ? (
                    <Check className="w-4 h-4 text-[#173C32]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#465850]" />
                  )
                }
                className="w-full sm:w-auto"
              >
                {copied ? 'Enlace copiado' : 'Copiar enlace'}
              </Button>
            </div>

            <div className="pt-3 border-t border-[#173C32]/12 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102B25]">
                  <Smartphone className="w-3.5 h-3.5 text-[#7A5E26]" />
                  <span>Últimos registros vía QR</span>
                </span>
                <span className="text-[11px] text-[#465850] tabular-nums">
                  {formatDate(new Date())}
                </span>
              </div>

              {data?.recentCheckins && data.recentCheckins.length > 0 ? (
                <div className="divide-y divide-[#173C32]/10 rounded-lg border border-[#173C32]/12 bg-[#EFE9DA]/40">
                  {data.recentCheckins.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#173C32] shrink-0" />
                        <span className="font-medium text-[#102B25] truncate">
                          {item.studentName}
                        </span>
                        <span className="text-[#465850] truncate hidden sm:inline">
                          · {item.lessonTitle}
                        </span>
                      </div>
                      <span className="text-[#465850] tabular-nums shrink-0">
                        {formatTime(item.recordedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#465850]">
                  Cuando un estudiante escanee el código con su móvil, su asistencia aparecerá aquí y en el módulo Asistencia.
                </p>
              )}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Fullscreen Kiosk / Reception Display Modal */}
      <EquusModal
        open={kioskOpen}
        onClose={() => setKioskOpen(false)}
        title="Punto de registro de asistencia"
        subtitle={`${schoolName} · ${scopeLabel}`}
        maxWidth="max-w-lg"
      >
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="w-full max-w-[300px] aspect-square rounded-2xl border border-[#173C32]/20 bg-white p-4 shadow-md flex items-center justify-center">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt={`Código QR de asistencia ${scopeLabel}`}
                className="w-full h-full object-contain select-none"
                draggable={false}
              />
            )}
          </div>

          <div className="space-y-1 max-w-sm">
            <p className="font-serif text-xl font-semibold text-[#102B25]">
              Escanea con la cámara de tu móvil
            </p>
            <p className="text-xs text-[#465850] leading-relaxed">
              Abre la cámara de tu teléfono, apunta al código QR y confirma tu asistencia en EQUUS para registrar tu ingreso a pista.
            </p>
          </div>

          {data?.session && (
            <p className="text-xs text-[#465850] tabular-nums">
              Vigencia hasta las {formatTime(data.session.expiresAt)} · {data.session.scansCount}{' '}
              {data.session.scansCount === 1 ? 'registro confirmado' : 'registros confirmados'}
            </p>
          )}

          <div className="w-full pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <Button
              variant="primary"
              onClick={() => rotateMutation.mutate()}
              loading={rotateMutation.isPending}
              leftIcon={<RefreshCw className="w-4 h-4 text-[#D4B46A]" />}
            >
              Regenerar código
            </Button>
            <Button
              variant="secondary"
              onClick={handleDownloadPng}
              leftIcon={<Download className="w-4 h-4 text-[#173C32]" />}
            >
              Descargar para imprimir
            </Button>
          </div>
        </div>
      </EquusModal>
    </>
  );
};
