import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertCircle,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { apiDownloadBlob, apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  exportRowsToCSV,
  exportRowsToExcel,
  formatDate,
  formatTime,
  toLocalDateInput,
} from '../lib/formatters.ts';
import { Select } from '../ui/components.tsx';
import { EquusModal, FeedbackBanner, SkeletonRows } from './UI.tsx';

export interface InstructorScheduleBooking {
  id: number;
  status: string;
  studentId: number;
  studentName: string;
  studentLevel: string;
  studentPhone: string | null;
  isMinor: boolean;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  medicalNotes: string | null;
  horseId: number | null;
  horseName: string | null;
  horseBreed: string | null;
  horseCoatColor: string | null;
  horseObservations: string | null;
  attendanceStatus: string | null;
  horseRestrictions: string[];
}

export interface InstructorScheduleLesson {
  id: number;
  title: string;
  lessonTypeName: string;
  modality: string;
  startAt: string;
  endAt: string;
  durationMin: number;
  capacity: number;
  requiredLevel: string;
  status: string;
  notes: string | null;
  confirmedCount: number;
  waitlistCount: number;
  bookings: InstructorScheduleBooking[];
  lessonNotes: Array<{
    id: number;
    summary: string;
    horseNotes: string | null;
    createdAt: string;
  }>;
}

export interface InstructorScheduleExportResponse {
  instructor: {
    id: number;
    fullName: string;
    email: string | null;
    phone: string | null;
    specialties: string | null;
  };
  school: {
    name: string;
    address: string | null;
    city: string | null;
    phone: string | null;
  };
  timezone: string;
  lessons: InstructorScheduleLesson[];
  summary: {
    totalLessons: number;
    activeLessons: number;
    totalMinutes: number;
    totalConfirmedRiders: number;
    totalWaitlistRiders: number;
  };
}

interface Props {
  open: boolean;
  onClose: () => void;
  initialInstructorId?: number | null;
  instructorsList?: Array<{ id: number; firstName: string; lastName: string }>;
}

const LESSON_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Programada',
  in_progress: 'En curso',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

function getRangePreset(preset: 'week' | 'next30' | 'month' | 'all'): { from: string; to: string } {
  const now = new Date();
  if (preset === 'week') {
    const day = now.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = new Date(now);
    start.setDate(now.getDate() + diffToMon);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: toLocalDateInput(start), to: toLocalDateInput(end) };
  }
  if (preset === 'next30') {
    const end = new Date(now);
    end.setDate(now.getDate() + 30);
    return { from: toLocalDateInput(now), to: toLocalDateInput(end) };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toLocalDateInput(start), to: toLocalDateInput(end) };
  }
  return { from: '', to: '' };
}

function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'instructor'
  );
}

export const InstructorScheduleExportModal: React.FC<Props> = ({
  open,
  onClose,
  initialInstructorId,
  instructorsList = [],
}) => {
  const { me } = useAuth();
  const isInstructorRole = me?.role === 'instructor';

  const initialPreset = getRangePreset('next30');
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('');
  const [preset, setPreset] = useState<'week' | 'next30' | 'month' | 'all' | 'custom'>('next30');
  const [fromDate, setFromDate] = useState(initialPreset.from);
  const [toDate, setToDate] = useState(initialPreset.to);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [icsDownloading, setIcsDownloading] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setExportFeedback(null);
    if (isInstructorRole) {
      setSelectedInstructorId(me?.scope.instructorId ? String(me.scope.instructorId) : '');
    } else if (initialInstructorId) {
      setSelectedInstructorId(String(initialInstructorId));
    } else if (instructorsList.length > 0 && !selectedInstructorId) {
      setSelectedInstructorId(String(instructorsList[0].id));
    }
  }, [open, isInstructorRole, me?.scope.instructorId, initialInstructorId, instructorsList, selectedInstructorId]);

  const applyPreset = (p: 'week' | 'next30' | 'month' | 'all') => {
    setPreset(p);
    const range = getRangePreset(p);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const queryParams = new URLSearchParams();
  if (fromDate) queryParams.set('from', fromDate);
  if (toDate) queryParams.set('to', toDate);
  if (includeCancelled) queryParams.set('includeCancelled', 'true');
  const queryString = queryParams.toString();

  const effectiveInstructorId = isInstructorRole
    ? me?.scope.instructorId || null
    : selectedInstructorId
      ? Number(selectedInstructorId)
      : null;

  const { data, isLoading, isError, error } = useQuery<InstructorScheduleExportResponse>({
    queryKey: ['instructor-schedule-export', effectiveInstructorId, queryString],
    queryFn: () =>
      apiRequest<InstructorScheduleExportResponse>(
        `/api/instructors/${effectiveInstructorId}/schedule${queryString ? `?${queryString}` : ''}`
      ),
    enabled: open && Boolean(effectiveInstructorId),
  });

  const buildSpreadsheetRows = (payload: InstructorScheduleExportResponse) => {
    const headers = [
      'Fecha',
      'Inicio',
      'Fin',
      'Duración (min)',
      'Tipo de clase',
      'Modalidad',
      'Nivel requerido',
      'Estado',
      'Cupos',
      'Alumnos y contactos',
      'Caballos y restricciones',
      'Notas operativas y bitácora',
    ];

    const rows: Array<Array<string | number>> = payload.lessons.map((l) => {
      const studentsDetail =
        l.bookings.length === 0
          ? 'Sin reservas'
          : l.bookings
              .map((b) => {
                const tags: string[] = [b.studentLevel];
                if (b.status === 'waitlist') tags.push('Lista de espera');
                if (b.studentPhone) tags.push(`Tel: ${b.studentPhone}`);
                if (b.medicalNotes) tags.push(`Alerta médica: ${b.medicalNotes}`);
                if (b.isMinor && (b.emergencyContactName || b.emergencyContactPhone)) {
                  tags.push(
                    `Emergencia: ${b.emergencyContactName || 'Acudiente'} ${
                      b.emergencyContactPhone || ''
                    }`.trim()
                  );
                }
                return `${b.studentName} (${tags.join(' | ')})`;
              })
              .join('\n');

      const horsesDetail =
        l.bookings.length === 0
          ? '—'
          : l.bookings
              .map((b) => {
                if (!b.horseName) return `${b.studentName}: Por asignar`;
                const extras: string[] = [];
                if (b.horseBreed) extras.push(b.horseBreed);
                if (b.horseRestrictions.length > 0) {
                  extras.push(`Restricciones: ${b.horseRestrictions.join('; ')}`);
                }
                if (b.horseObservations) extras.push(b.horseObservations);
                return `${b.studentName} -> ${b.horseName}${
                  extras.length > 0 ? ` (${extras.join(' | ')})` : ''
                }`;
              })
              .join('\n');

      const combinedNotes = [
        l.notes ? `Operativa: ${l.notes}` : '',
        ...l.lessonNotes.map(
          (n) => `Bitácora: ${n.summary}${n.horseNotes ? ` (Caballos: ${n.horseNotes})` : ''}`
        ),
      ]
        .filter(Boolean)
        .join('\n');

      return [
        formatDate(l.startAt),
        formatTime(l.startAt),
        formatTime(l.endAt),
        l.durationMin,
        l.lessonTypeName || l.title,
        l.modality === 'group' ? 'Grupal' : 'Individual',
        l.requiredLevel,
        LESSON_STATUS_LABELS[l.status] || l.status,
        `${l.confirmedCount}/${l.capacity}${l.waitlistCount > 0 ? ` (+${l.waitlistCount} esp.)` : ''}`,
        studentsDetail,
        horsesDetail,
        combinedNotes || '—',
      ];
    });

    return { headers, rows };
  };

  const handleDownloadPDF = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFillColor(23, 60, 50);
    doc.rect(0, 0, 297, 28, 'F');
    doc.setTextColor(244, 240, 230);
    doc.setFontSize(15);
    doc.text(`${data.school.name} — Calendario de Clases Asignadas`, 14, 12);
    doc.setFontSize(10);
    doc.text(
      `Instructor: ${data.instructor.fullName}${
        data.instructor.specialties ? ` · ${data.instructor.specialties}` : ''
      }`,
      14,
      20
    );

    const periodText =
      fromDate || toDate
        ? `Período: ${fromDate ? formatDate(fromDate) : 'Inicio'} al ${
            toDate ? formatDate(toDate) : 'Sin límite'
          }`
        : 'Período: Todas las clases registradas';
    const summaryText = `Clases activas: ${data.summary.activeLessons} · Horas totales: ${(
      data.summary.totalMinutes / 60
    ).toFixed(1)}h · Alumnos confirmados: ${data.summary.totalConfirmedRiders}`;

    doc.setTextColor(37, 42, 40);
    doc.setFontSize(9);
    doc.text(periodText, 14, 35);
    doc.text(summaryText, 14, 40);

    const head = [
      [
        'Fecha y horario',
        'Clase / Nivel',
        'Cupos',
        'Alumnos, contactos y alertas médicas',
        'Caballos asignados y restricciones',
        'Notas operativas',
      ],
    ];

    const body = data.lessons.map((l) => {
      const timeRange = `${formatDate(l.startAt)}\n${formatTime(l.startAt)} - ${formatTime(
        l.endAt
      )} (${l.durationMin} min)`;
      const classInfo = `${l.lessonTypeName || l.title}\n${
        l.modality === 'group' ? 'Grupal' : 'Individual'
      } · Nivel ${l.requiredLevel}\n${LESSON_STATUS_LABELS[l.status] || l.status}`;
      const slots = `${l.confirmedCount}/${l.capacity}${
        l.waitlistCount > 0 ? `\n+${l.waitlistCount} espera` : ''
      }`;
      const studentsText =
        l.bookings.length === 0
          ? 'Sin reservas'
          : l.bookings
              .map((b) => {
                const lines = [`• ${b.studentName} (${b.studentLevel})`];
                if (b.status === 'waitlist') lines[0] += ' [Espera]';
                if (b.studentPhone) lines.push(`  Tel: ${b.studentPhone}`);
                if (b.medicalNotes) lines.push(`  Médica: ${b.medicalNotes}`);
                if (b.isMinor && b.emergencyContactPhone) {
                  lines.push(
                    `  Emergencia: ${b.emergencyContactName || ''} ${b.emergencyContactPhone}`.trim()
                  );
                }
                return lines.join('\n');
              })
              .join('\n');
      const horsesText =
        l.bookings.length === 0
          ? '—'
          : l.bookings
              .map((b) => {
                if (!b.horseName) return `• ${b.studentName}: Por asignar`;
                const extra = [
                  b.horseBreed,
                  b.horseRestrictions.length > 0 ? `Restr: ${b.horseRestrictions.join('; ')}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return `• ${b.horseName}${extra ? ` (${extra})` : ''}`;
              })
              .join('\n');
      const notesText =
        [
          l.notes || '',
          ...l.lessonNotes.map(
            (n) => `${n.summary}${n.horseNotes ? ` (${n.horseNotes})` : ''}`
          ),
        ]
          .filter(Boolean)
          .join('\n') || '—';

      return [timeRange, classInfo, slots, studentsText, horsesText, notesText];
    });

    autoTable(doc, {
      startY: 45,
      head,
      body:
        body.length > 0
          ? body
          : [['—', 'Sin clases en este período', '—', '—', '—', '—']],
      headStyles: { fillColor: [23, 60, 50], textColor: [244, 240, 230], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [37, 42, 40], valign: 'top' },
      alternateRowStyles: { fillColor: [250, 248, 243] },
      styles: { cellPadding: 2.5, overflow: 'linebreak' },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 38 },
        2: { cellWidth: 18 },
        3: { cellWidth: 72 },
        4: { cellWidth: 62 },
        5: { cellWidth: 45 },
      },
    });

    doc.save(`calendario-${slugify(data.instructor.fullName)}.pdf`);
    setExportFeedback({ msg: 'Calendario descargado en formato PDF.', type: 'success' });
  };

  const handleDownloadICS = async () => {
    if (!effectiveInstructorId || !data) return;
    try {
      setIcsDownloading(true);
      setExportFeedback(null);
      await apiDownloadBlob(
        `/api/instructors/${effectiveInstructorId}/schedule.ics${
          queryString ? `?${queryString}` : ''
        }`,
        `calendario-${slugify(data.instructor.fullName)}.ics`
      );
      setExportFeedback({
        msg: 'Archivo .ics descargado. Puedes importarlo en Google Calendar, Apple Calendar u Outlook.',
        type: 'success',
      });
    } catch (err: unknown) {
      setExportFeedback({
        msg: (err as Error)?.message || 'No se pudo descargar el archivo .ics.',
        type: 'error',
      });
    } finally {
      setIcsDownloading(false);
    }
  };

  const handleDownloadExcel = () => {
    if (!data) return;
    const { headers, rows } = buildSpreadsheetRows(data);
    exportRowsToExcel(
      `calendario-${slugify(data.instructor.fullName)}`,
      `Clases ${data.instructor.fullName}`,
      headers,
      rows
    );
    setExportFeedback({ msg: 'Calendario exportado a Excel (.xlsx).', type: 'success' });
  };

  const handleDownloadCSV = () => {
    if (!data) return;
    const { headers, rows } = buildSpreadsheetRows(data);
    exportRowsToCSV(`calendario-${slugify(data.instructor.fullName)}`, headers, rows);
    setExportFeedback({ msg: 'Calendario exportado a CSV.', type: 'success' });
  };

  return (
    <EquusModal
      open={open}
      onClose={onClose}
      title="Descargar calendario de clases asignadas"
      subtitle="Exporta horarios, alumnos inscritos, contactos de emergencia, alertas médicas, caballos asignados y notas operativas."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {exportFeedback && (
          <FeedbackBanner
            message={exportFeedback.msg}
            type={exportFeedback.type}
            onDismiss={() => setExportFeedback(null)}
          />
        )}

        {isInstructorRole && !me?.scope.instructorId ? (
          <div className="rounded-lg border border-[#9E2A2B]/30 bg-[#FAF8F3] p-4 flex items-start gap-3 text-sm text-[#252A28]">
            <AlertCircle className="w-5 h-5 text-[#9E2A2B] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#102B25]">
                Tu cuenta aún no está vinculada a un perfil docente
              </p>
              <p className="text-xs text-[#465850] mt-1">
                Solicita al administrador asociar tu usuario con tu ficha en el módulo de
                Instructores para poder descargar tus clases asignadas.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Instructor selection (for admins/owners) + Period Filter */}
            <div className="space-y-4">
              {!isInstructorRole && (
                <Select
                  label="Instructor"
                  value={selectedInstructorId}
                  onChange={(e) => setSelectedInstructorId(e.target.value)}
                  placeholder="Seleccionar instructor..."
                  options={instructorsList.map((inst) => ({
                    value: inst.id,
                    label: `${inst.firstName} ${inst.lastName}`,
                  }))}
                />
              )}

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#465850]">
                  Rango del calendario
                </span>
                <div className="flex overflow-x-auto max-w-full equus-scrollbar-none sm:flex-wrap items-center gap-1.5 pb-0.5">
                  {(
                    [
                      ['week', 'Esta semana'],
                      ['next30', 'Próximos 30 días'],
                      ['month', 'Este mes'],
                      ['all', 'Todas las fechas'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyPreset(key)}
                      className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        preset === key
                          ? 'bg-[#173C32] text-[#FAF8F3]'
                          : 'border border-[#173C32]/20 bg-white text-[#252A28] hover:bg-[#EFE9DA]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Desde
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setPreset('custom');
                      setFromDate(e.target.value);
                    }}
                    className="w-full min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Hasta
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setPreset('custom');
                      setToDate(e.target.value);
                    }}
                    className="w-full min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] focus:outline-none focus:border-[#173C32]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 min-h-[40px] text-xs text-[#252A28] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCancelled}
                  onChange={(e) => setIncludeCancelled(e.target.checked)}
                  className="h-4 w-4 accent-[#173C32]"
                />
                <span>Incluir clases canceladas en la descarga</span>
              </label>
            </div>

            {/* Preview & Summary */}
            <div className="border-t border-[#173C32]/12 pt-4 space-y-3">
              {isLoading ? (
                <SkeletonRows rows={3} />
              ) : isError ? (
                <FeedbackBanner
                  message={(error as Error)?.message || 'No se pudo consultar el calendario.'}
                  type="error"
                />
              ) : data ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#465850] tabular-nums">
                    <span className="font-semibold text-[#102B25]">
                      {data.instructor.fullName}
                    </span>
                    <span>
                      {data.summary.activeLessons}{' '}
                      {data.summary.activeLessons === 1 ? 'clase activa' : 'clases activas'} ·{' '}
                      {(data.summary.totalMinutes / 60).toFixed(1)} h ·{' '}
                      {data.summary.totalConfirmedRiders} alumnos inscritos
                    </span>
                  </div>

                  {data.lessons.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#173C32]/20 py-8 text-center text-xs text-[#465850]">
                      No hay clases asignadas en el rango de fechas seleccionado.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y divide-[#173C32]/10 border border-[#173C32]/15 rounded-lg bg-white">
                      {data.lessons.map((l) => (
                        <div key={l.id} className="px-4 py-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-[#102B25] truncate">
                              {l.lessonTypeName || l.title} · {l.requiredLevel}
                            </p>
                            <span className="text-[#465850] tabular-nums shrink-0">
                              {formatDate(l.startAt)} · {formatTime(l.startAt)}–{formatTime(l.endAt)}
                            </span>
                          </div>
                          <p className="text-[#465850] tabular-nums">
                            Cupos: {l.confirmedCount}/{l.capacity}
                            {l.waitlistCount > 0 ? ` · ${l.waitlistCount} en espera` : ''} ·{' '}
                            {LESSON_STATUS_LABELS[l.status] || l.status}
                          </p>
                          {l.bookings.length > 0 && (
                            <p className="text-[#252A28] leading-relaxed">
                              {l.bookings
                                .map(
                                  (b) =>
                                    `${b.studentName} (${b.horseName || 'Caballo por asignar'})`
                                )
                                .join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Export Action Buttons */}
            <div className="border-t border-[#173C32]/12 pt-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
              <p className="text-xs text-[#465850]">
                Elige el formato de descarga para tu dispositivo o app de calendario:
              </p>
              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!data || isLoading}
                  onClick={handleDownloadPDF}
                  className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#D4B46A]" />
                  <span>PDF completo</span>
                </button>
                <button
                  type="button"
                  disabled={!data || isLoading || icsDownloading}
                  onClick={handleDownloadICS}
                  className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#7A5E26]" />
                  <span>{icsDownloading ? 'Generando...' : 'Calendario (.ics)'}</span>
                </button>
                <button
                  type="button"
                  disabled={!data || isLoading}
                  onClick={handleDownloadExcel}
                  className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#173C32]" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  disabled={!data || isLoading}
                  onClick={handleDownloadCSV}
                  className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#465850]" />
                  <span>CSV</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </EquusModal>
  );
};
