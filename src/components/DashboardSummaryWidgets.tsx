import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  Shield,
  Wallet,
} from 'lucide-react';
import { formatCurrency, formatTime } from '../lib/formatters.ts';

export interface SummaryWidgetKpis {
  totalHorses: number;
  availableHorses: number;
  restingHorses?: number;
  medicalLeaveHorses?: number;
  todayLessons: number;
  todayScheduledLessons?: number;
  todayCompletedLessons?: number;
  todayCancelledLessons?: number;
  confirmedBookingsToday: number;
  pendingPaymentsCount: number;
  pendingPaymentsTotalCents: number;
  overduePaymentsCount?: number;
  overduePaymentsTotalCents?: number;
}

export interface SummaryScheduleItem {
  id: number;
  startAt: string;
  status: string;
}

interface DashboardSummaryWidgetsProps {
  kpis: SummaryWidgetKpis;
  todaySchedule: SummaryScheduleItem[];
  currency: string;
  canViewFinancials: boolean;
}

export const DashboardSummaryWidgets: React.FC<DashboardSummaryWidgetsProps> = ({
  kpis,
  todaySchedule,
  currency,
  canViewFinancials,
}) => {
  const nowMs = Date.now();
  const nextLesson = todaySchedule.find(
    (lesson) =>
      lesson.status !== 'cancelled' &&
      lesson.status !== 'completed' &&
      new Date(lesson.startAt).getTime() >= nowMs
  );

  const restingCount = kpis.restingHorses ?? 0;
  const medicalLeaveCount = kpis.medicalLeaveHorses ?? 0;
  const scheduledCount = kpis.todayScheduledLessons ?? kpis.todayLessons;
  const completedCount = kpis.todayCompletedLessons ?? 0;
  const cancelledCount = kpis.todayCancelledLessons ?? 0;
  const overdueCount = kpis.overduePaymentsCount ?? 0;
  const overdueTotalCents = kpis.overduePaymentsTotalCents ?? 0;

  return (
    <section aria-label="Resumen operativo del día" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xs font-semibold tracking-wider uppercase text-[#465850]">
          Resumen operativo del día
        </h2>
        <span className="text-xs text-[#465850] tabular-nums">
          Estado en tiempo real de escuela, caballeriza y cartera
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* 1. Clases de hoy */}
        <Link
          to="/agenda"
          style={{ '--stagger-index': 0 } as React.CSSProperties}
          className="group equus-stagger-item flex flex-col justify-between rounded-xl border border-[#173C32]/15 bg-[#FAF8F3] p-5 shadow-[0_1px_3px_rgba(16,43,37,0.06)] hover:border-[#B89A5A] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(16,43,37,0.18)] active:scale-[0.99] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-[#252A28]">
                Clases de hoy
              </span>
              <span className="w-9 h-9 rounded-lg bg-[#EFE9DA] flex items-center justify-center text-[#173C32] group-hover:bg-[#173C32] group-hover:text-[#FAF8F3] transition-colors shrink-0">
                <CalendarDays className="w-4 h-4" />
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-2.5">
              <p className="font-serif text-3xl sm:text-[2.25rem] font-semibold text-[#102B25] tabular-nums leading-none">
                {kpis.todayLessons}
              </p>
              <span className="text-xs font-medium text-[#465850] tabular-nums">
                {kpis.confirmedBookingsToday}{' '}
                {kpis.confirmedBookingsToday === 1 ? 'alumno inscrito' : 'alumnos inscritos'}
              </span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#465850] tabular-nums truncate">
              <Clock className="w-3.5 h-3.5 text-[#7A5E26] shrink-0" />
              {kpis.todayLessons === 0 ? (
                <span>Sin sesiones programadas hoy</span>
              ) : nextLesson ? (
                <span>
                  Próxima a las {formatTime(nextLesson.startAt)} · {scheduledCount}{' '}
                  {scheduledCount === 1 ? 'activa' : 'activas'}
                </span>
              ) : (
                <span>
                  {completedCount} completadas
                  {cancelledCount > 0 ? ` · ${cancelledCount} canceladas` : ''}
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#173C32] shrink-0 group-hover:underline">
              <span>Ver agenda</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </div>
        </Link>

        {/* 2. Caballos disponibles */}
        <Link
          to="/caballos"
          style={{ '--stagger-index': 1 } as React.CSSProperties}
          className="group equus-stagger-item flex flex-col justify-between rounded-xl border border-[#173C32]/15 bg-[#FAF8F3] p-5 shadow-[0_1px_3px_rgba(16,43,37,0.06)] hover:border-[#B89A5A] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(16,43,37,0.18)] active:scale-[0.99] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-[#252A28]">
                Caballos disponibles
              </span>
              <span className="w-9 h-9 rounded-lg bg-[#EFE9DA] flex items-center justify-center text-[#173C32] group-hover:bg-[#173C32] group-hover:text-[#FAF8F3] transition-colors shrink-0">
                <Shield className="w-4 h-4" />
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <p className="font-serif text-3xl sm:text-[2.25rem] font-semibold text-[#102B25] tabular-nums leading-none">
                {kpis.availableHorses}
              </p>
              <span className="text-xs font-medium text-[#465850] tabular-nums">
                / {kpis.totalHorses} en caballeriza
              </span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-2 text-xs">
            {kpis.totalHorses === 0 ? (
              <span className="text-[#465850]">Sin caballos registrados</span>
            ) : restingCount === 0 && medicalLeaveCount === 0 ? (
              <span className="inline-flex items-center gap-1.5 text-[#173C32] font-medium truncate">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Todos los ejemplares listos</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#7A5E26] font-medium tabular-nums truncate">
                <AlertCircle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    medicalLeaveCount > 0 ? 'text-[#9E2A2B]' : 'text-[#7A5E26]'
                  }`}
                />
                <span>
                  {restingCount} en descanso · {medicalLeaveCount} reposo sanitario
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-medium text-[#173C32] shrink-0 group-hover:underline">
              <span>Caballeriza</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </div>
        </Link>

        {/* 3. Pagos pendientes */}
        {canViewFinancials ? (
          <Link
            to="/pagos"
            style={{ '--stagger-index': 2 } as React.CSSProperties}
            className="group equus-stagger-item flex flex-col justify-between rounded-xl border border-[#173C32]/15 bg-[#FAF8F3] p-5 shadow-[0_1px_3px_rgba(16,43,37,0.06)] hover:border-[#B89A5A] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(16,43,37,0.18)] active:scale-[0.99] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#252A28]">
                  Pagos pendientes
                </span>
                <span className="w-9 h-9 rounded-lg bg-[#EFE9DA] flex items-center justify-center text-[#173C32] group-hover:bg-[#173C32] group-hover:text-[#FAF8F3] transition-colors shrink-0">
                  <Wallet className="w-4 h-4" />
                </span>
              </div>

              <div className="mt-3 flex items-baseline gap-2.5 flex-wrap">
                <p className="font-serif text-3xl sm:text-[2.25rem] font-semibold text-[#102B25] tabular-nums leading-none">
                  {formatCurrency(kpis.pendingPaymentsTotalCents, currency)}
                </p>
                <span className="text-xs font-medium text-[#465850] tabular-nums">
                  {kpis.pendingPaymentsCount}{' '}
                  {kpis.pendingPaymentsCount === 1 ? 'cobro pendiente' : 'cobros pendientes'}
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#173C32]/10 flex items-center justify-between gap-2 text-xs">
              {kpis.pendingPaymentsCount === 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#173C32] font-medium truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Cartera al día</span>
                </span>
              ) : overdueCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#9E2A2B] font-medium tabular-nums truncate">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {overdueCount} {overdueCount === 1 ? 'vencido' : 'vencidos'} (
                    {formatCurrency(overdueTotalCents, currency)})
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#7A5E26] font-medium truncate">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Al corriente · Sin mora</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-medium text-[#173C32] shrink-0 group-hover:underline">
                <span>Ver pagos</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        ) : (
          <div
            style={{ '--stagger-index': 2 } as React.CSSProperties}
            className="equus-stagger-item flex flex-col justify-between rounded-xl border border-[#173C32]/15 bg-[#FAF8F3] p-5 shadow-[0_1px_3px_rgba(16,43,37,0.06)]"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#252A28]">
                  Pagos pendientes
                </span>
                <span className="w-9 h-9 rounded-lg bg-[#EFE9DA] flex items-center justify-center text-[#465850] shrink-0">
                  <Lock className="w-4 h-4" />
                </span>
              </div>
              <p className="mt-3 font-serif text-2xl font-semibold text-[#465850] leading-none">
                Acceso restringido
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-[#173C32]/10 text-xs text-[#465850]">
              Los saldos financieros requieren perfil administrativo
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
