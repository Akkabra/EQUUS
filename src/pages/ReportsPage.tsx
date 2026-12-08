import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  ATTENDANCE_STATUS_LABELS,
  exportRowsToCSV,
  exportRowsToExcel,
  exportTableToPDF,
  formatCurrency,
  formatDate,
  HORSE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  toLocalDateInput,
} from '../lib/formatters.ts';
import { FeedbackBanner, PageHeader, SkeletonRows, StatCell, SurfaceCard } from '../components/UI.tsx';

interface ReportSummaryResponse {
  range: { from: string; to: string };
  summary: {
    totalStudents: number;
    totalLessons: number;
    occupancyRate: number;
    paidRevenueCents: number;
    pendingCents: number;
  };
  studentsReport: Array<{ id: number; name: string; level: string; status: string; enrolledAt: string }>;
  instructorLoad: Array<{ instructorId: number; instructorName: string; lessonsCount: number; totalMinutes: number }>;
  horseUtilization: Array<{ horseId: number; horseName: string; breed: string; status: string; totalMinutes: number; sessionsCount: number }>;
  paymentsReport: Array<{ id: number; studentName: string; concept: string; paymentDate: string; paymentMethod: string; amountCents: number; status: string }>;
  packagesReport: Array<{ id: number; studentName: string; planName: string; totalSessions: number; usedSessions: number; remainingSessions: number; expiresAt: string; status: string }>;
  attendanceCounts?: Array<{ status: string; count: number }>;
}

type ReportTab = 'payments' | 'horses' | 'instructors' | 'packages' | 'students';

export const ReportsPage: React.FC = () => {
  const { me } = useAuth();
  const currency = me?.settings?.currency || 'COP';
  const now = new Date();
  const firstOfMonth = toLocalDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
  const today = toLocalDateInput(now);

  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(today);
  const [activeTab, setActiveTab] = useState<ReportTab>('payments');

  const { data, isLoading, isError, error } = useQuery<ReportSummaryResponse>({
    queryKey: ['reports-summary', from, to],
    queryFn: () => apiRequest(`/api/reports/summary?from=${from}&to=${to}`),
    enabled: Boolean(from && to),
  });

  const applyPreset = (preset: 'this_month' | 'prev_month' | 'last_90') => {
    const base = new Date();
    if (preset === 'this_month') {
      setFrom(toLocalDateInput(new Date(base.getFullYear(), base.getMonth(), 1)));
      setTo(toLocalDateInput(base));
    } else if (preset === 'prev_month') {
      const startPrev = new Date(base.getFullYear(), base.getMonth() - 1, 1);
      const endPrev = new Date(base.getFullYear(), base.getMonth(), 0);
      setFrom(toLocalDateInput(startPrev));
      setTo(toLocalDateInput(endPrev));
    } else {
      const start90 = new Date(base);
      start90.setDate(start90.getDate() - 90);
      setFrom(toLocalDateInput(start90));
      setTo(toLocalDateInput(base));
    }
  };

  const getExportDataset = () => {
    if (!data) return { title: '', headers: [] as string[], rows: [] as Array<Array<string | number>> };
    switch (activeTab) {
      case 'payments':
        return {
          title: 'Reporte de Pagos e Ingresos',
          headers: ['Fecha', 'Estudiante', 'Concepto', 'Método', 'Estado', 'Valor'],
          rows: data.paymentsReport.map((p) => [
            p.paymentDate,
            p.studentName,
            p.concept,
            PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod,
            PAYMENT_STATUS_LABELS[p.status] || p.status,
            formatCurrency(p.amountCents, currency),
          ]),
        };
      case 'horses':
        return {
          title: 'Utilización de Caballos',
          headers: ['Caballo', 'Raza', 'Estado', 'Sesiones', 'Horas Totales'],
          rows: data.horseUtilization.map((h) => [
            h.horseName,
            h.breed,
            HORSE_STATUS_LABELS[h.status] || h.status,
            h.sessionsCount,
            (h.totalMinutes / 60).toFixed(1),
          ]),
        };
      case 'instructors':
        return {
          title: 'Carga de Instructores',
          headers: ['Instructor', 'Clases Programadas', 'Horas Totales'],
          rows: data.instructorLoad.map((i) => [
            i.instructorName,
            i.lessonsCount,
            (i.totalMinutes / 60).toFixed(1),
          ]),
        };
      case 'packages':
        return {
          title: 'Paquetes y Vencimientos',
          headers: ['Estudiante', 'Plan', 'Usadas', 'Disponibles', 'Vencimiento', 'Estado'],
          rows: data.packagesReport.map((p) => [
            p.studentName,
            p.planName,
            p.usedSessions,
            p.remainingSessions,
            p.expiresAt,
            p.status,
          ]),
        };
      case 'students':
        return {
          title: 'Directorio de Estudiantes',
          headers: ['Nombre', 'Nivel', 'Estado', 'Fecha Ingreso'],
          rows: data.studentsReport.map((s) => [s.name, s.level, s.status, s.enrolledAt]),
        };
    }
  };

  const handleExport = (format: 'pdf' | 'excel' | 'csv') => {
    const dataset = getExportDataset();
    const baseName = `equus-${activeTab}-${from}-${to}`;
    if (format === 'csv') {
      exportRowsToCSV(baseName, dataset.headers, dataset.rows);
    } else if (format === 'excel') {
      exportRowsToExcel(baseName, dataset.title, dataset.headers, dataset.rows);
    } else {
      exportTableToPDF(
        baseName,
        dataset.title,
        `Período: ${formatDate(from)} al ${formatDate(to)}`,
        dataset.headers,
        dataset.rows
      );
    }
  };

  const attendanceCounts = data?.attendanceCounts || [];
  const totalAttendanceRecords = attendanceCounts.reduce((acc, row) => acc + row.count, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes e Informes"
        subtitle="Análisis operativo y financiero calculado desde PostgreSQL con exportación a PDF, Excel y CSV."
        action={
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={!data}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#D4B46A]" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('excel')}
              disabled={!data}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#7A5E26]" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={!data}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#7A5E26]" />
              <span>CSV</span>
            </button>
          </div>
        }
      />

      {isError && (
        <FeedbackBanner
          message={(error as Error)?.message || 'No se pudo generar el reporte.'}
          type="error"
        />
      )}

      {/* Date Range Filters & Quick Presets */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 sm:gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs">
            <span className="text-[#465850] font-medium">Desde:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-1.5 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs">
            <span className="text-[#465850] font-medium">Hasta:</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-1.5 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('this_month')}
            className="min-h-[38px] sm:min-h-0 rounded-md border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap transition-colors"
          >
            Este mes
          </button>
          <button
            type="button"
            onClick={() => applyPreset('prev_month')}
            className="min-h-[38px] sm:min-h-0 rounded-md border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap transition-colors"
          >
            Mes anterior
          </button>
          <button
            type="button"
            onClick={() => applyPreset('last_90')}
            className="min-h-[38px] sm:min-h-0 rounded-md border border-[#173C32]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap transition-colors"
          >
            Últimos 90 días
          </button>
        </div>
      </div>

      {isLoading || !data ? (
        <SkeletonRows rows={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <StatCell label="Estudiantes" value={data.summary.totalStudents} />
            <StatCell label="Clases período" value={data.summary.totalLessons} />
            <StatCell label="Ocupación" value={`${data.summary.occupancyRate}%`} tone="accent" />
            <StatCell
              label="Ingresos pagados"
              value={formatCurrency(data.summary.paidRevenueCents, currency)}
              tone="accent"
            />
            <div className="col-span-2 lg:col-span-1">
              <StatCell
                label="Saldo pendiente"
                value={formatCurrency(data.summary.pendingCents, currency)}
                tone={data.summary.pendingCents > 0 ? 'alert' : 'default'}
              />
            </div>
          </div>

          {totalAttendanceRecords > 0 && (
            <SurfaceCard className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#102B25]">
                  Distribución acumulada de asistencia
                </p>
                <p className="text-[11px] text-[#465850]">
                  {totalAttendanceRecords} registros confirmados en la escuela
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-6">
                {attendanceCounts.map((item) => (
                  <div key={item.status} className="text-xs">
                    <span className="text-[#465850]">
                      {ATTENDANCE_STATUS_LABELS[item.status] || item.status}:{' '}
                    </span>
                    <span className="font-semibold text-[#102B25] tabular-nums">{item.count}</span>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          <div className="flex flex-nowrap overflow-x-auto max-w-full equus-scrollbar-none gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/80 w-full sm:w-fit">
            {(
              [
                ['payments', 'Pagos e ingresos'],
                ['horses', 'Caballos'],
                ['instructors', 'Instructores'],
                ['packages', 'Paquetes y vencimientos'],
                ['students', 'Estudiantes'],
              ] as Array<[ReportTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'bg-[#173C32] text-[#FAF8F3]'
                    : 'text-[#465850] hover:text-[#102B25]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <SurfaceCard className="overflow-x-auto">
            {(() => {
              const ds = getExportDataset();
              return (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#173C32]/14 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                      {ds.headers.map((h) => (
                        <th key={h} className="py-3.5 px-3.5 sm:px-5 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#173C32]/10">
                    {ds.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={ds.headers.length}
                          className="py-8 text-center text-xs text-[#465850]"
                        >
                          No existen datos para el rango seleccionado.
                        </td>
                      </tr>
                    ) : (
                      ds.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-[#EFE9DA]/55 transition-colors">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="py-3 px-3.5 sm:px-5 text-xs text-[#252A28] tabular-nums">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              );
            })()}
          </SurfaceCard>
        </>
      )}
    </div>
  );
};
