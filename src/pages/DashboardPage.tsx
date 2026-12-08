import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Plus,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatCurrency, formatDate, formatTime } from '../lib/formatters.ts';
import {
  FeedbackBanner,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';
import { DashboardSummaryWidgets } from '../components/DashboardSummaryWidgets.tsx';
import { DashboardAttendanceQR } from '../components/DashboardAttendanceQR.tsx';

interface DashboardResponse {
  kpis: {
    activeStudents: number;
    totalHorses: number;
    availableHorses: number;
    restingHorses?: number;
    medicalLeaveHorses?: number;
    todayLessons: number;
    todayScheduledLessons?: number;
    todayCompletedLessons?: number;
    todayCancelledLessons?: number;
    activeInstructors: number;
    confirmedBookingsToday: number;
    pendingPaymentsCount: number;
    pendingPaymentsTotalCents: number;
    overduePaymentsCount?: number;
    overduePaymentsTotalCents?: number;
    monthlyRevenueCents: number;
    alertsCount: number;
  };
  todaySchedule: Array<{
    id: number;
    title: string;
    startAt: string;
    endAt: string;
    durationMin: number;
    capacity: number;
    requiredLevel: string;
    status: string;
    instructorName: string;
    arenaName: string;
    lessonTypeName: string;
  }>;
  upcomingLessons: Array<{
    id: number;
    title: string;
    startAt: string;
    instructorName: string;
    arenaName: string;
  }>;
  alerts: Array<{
    id: string;
    severity: 'high' | 'medium';
    category: string;
    title: string;
    detail: string;
    href: string;
  }>;
  revenueSeries: Array<{ month: string; revenue: number; pending: number }>;
  attendanceSummary: Array<{ status: string; count: number }>;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function formatLongToday(): string {
  return new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function formatCompactMoney(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${Math.round(val / 1_000)}k`;
  return `$${val}`;
}

export const DashboardPage: React.FC = () => {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [seedFeedback, setSeedFeedback] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery<DashboardResponse>({
    queryKey: ['dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/api/dashboard'),
  });

  const seedMutation = useMutation({
    mutationFn: () => apiRequest('/api/settings/seed-sample', { method: 'POST' }),
    onSuccess: () => {
      setSeedFeedback('Datos de muestra institucionales registrados en la base de datos.');
      queryClient.invalidateQueries();
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="pb-6 border-b border-[#173C32]/15">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#102B25]">
            Panel General
          </h1>
          <p className="mt-1 text-sm text-[#465850]">
            Sincronizando indicadores operativos y financieros...
          </p>
        </div>
        <SkeletonRows rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <div className="pb-6 border-b border-[#173C32]/15">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#102B25]">
            Panel General
          </h1>
        </div>
        <FeedbackBanner message={(error as Error)?.message || 'No se pudo cargar el panel.'} />
      </div>
    );
  }

  const { kpis, todaySchedule, upcomingLessons, alerts, revenueSeries } = data;
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const isStaff = me?.scope.isStaff ?? false;
  const isEmptyInstallation =
    kpis.activeStudents === 0 && kpis.totalHorses === 0 && me?.role === 'owner';
  const firstName = me?.profile.fullName.split(' ')[0] || 'Equipo';
  const currency = me?.settings?.currency || 'COP';

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Executive Welcome Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-5 pb-5 sm:pb-6 border-b border-[#173C32]/15">
        <div>
          <p className="text-xs font-medium text-[#465850] capitalize">
            {me?.school.name || 'EQUUS'} · {formatLongToday()}
          </p>
          <h1 className="mt-1 font-serif text-2xl sm:text-4xl font-semibold tracking-tight text-[#102B25] text-balance leading-tight">
            {getGreeting()}, {firstName}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#252A28]">
            Resumen ejecutivo de la operación en escuela, caballeriza y administración.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isAdmin && (
            <Link
              to="/estudiantes"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg border border-[#173C32]/25 bg-white px-4 py-2.5 text-sm font-medium text-[#102B25] hover:bg-[#EFE9DA] hover:border-[#173C32]/40 transition-all duration-150 active:scale-[0.98] whitespace-nowrap min-h-[44px]"
            >
              <UserPlus className="w-4 h-4 text-[#7A5E26]" />
              <span>Nuevo estudiante</span>
            </Link>
          )}
          <Link
            to="/agenda"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-all duration-150 active:scale-[0.98] whitespace-nowrap min-h-[44px] shadow-xs"
          >
            <Plus className="w-4 h-4 text-[#D4B46A]" />
            <span>{isAdmin ? 'Programar clase' : 'Ver agenda'}</span>
          </Link>
        </div>
      </header>

      {seedFeedback && (
        <FeedbackBanner
          message={seedFeedback}
          type="success"
          onDismiss={() => setSeedFeedback(null)}
        />
      )}

      {seedMutation.isError && (
        <FeedbackBanner message={(seedMutation.error as Error).message} />
      )}

      {((me?.role === 'student' && (me.scope.studentIds?.length ?? 0) === 0) ||
        (me?.role === 'guardian' && !me.scope.guardianId) ||
        (me?.role === 'instructor' && !me.scope.instructorId)) && (
        <SurfaceCard className="p-5 border-[#B89A5A]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#102B25]">
              Tu cuenta está activa y pendiente de vinculación
            </p>
            <p className="text-xs text-[#465850] leading-relaxed">
              Solicita al administrador de {me?.school.name} asociar tu correo ({me?.profile.email})
              con tu ficha institucional para visualizar tus reservas, horarios y progreso.
            </p>
          </div>
          <Link
            to="/mi-perfil"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap shrink-0"
          >
            <span>Ver mi perfil</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </SurfaceCard>
      )}

      {/* Refined Onboarding Card for Fresh Installations */}
      {isEmptyInstallation && (
        <SurfaceCard className="p-6 sm:p-7 border-[#B89A5A]/50">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#7A5E26]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Puesta en marcha de la escuela</span>
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#102B25]">
                Tu entorno EQUUS está listo para recibir registros reales
              </h2>
              <p className="text-sm text-[#465850] leading-relaxed">
                Las modalidades de clase, planes y criterios de evaluación ya están
                inicializados. Comienza registrando alumnos y ejemplares, o carga una muestra
                completa para revisar todos los reportes e indicadores de inmediato.
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-[#465850]">
                <Link to="/estudiantes" className="hover:text-[#102B25] font-medium">
                  1. Registrar estudiantes →
                </Link>
                <Link to="/caballos" className="hover:text-[#102B25] font-medium">
                  2. Configurar caballeriza →
                </Link>
                <Link to="/agenda" className="hover:text-[#102B25] font-medium">
                  3. Programar primera clase →
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => seedMutation.mutate()}
                disabled={seedMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-[#173C32] px-5 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors disabled:opacity-60 min-h-[44px] cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#D4B46A]" />
                <span>
                  {seedMutation.isPending ? 'Cargando muestra...' : 'Explorar con datos de muestra'}
                </span>
              </button>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* Manager Summary Widgets: Daily Operations Snapshot */}
      <DashboardSummaryWidgets
        kpis={kpis}
        todaySchedule={todaySchedule}
        currency={currency}
        canViewFinancials={me?.role !== 'instructor'}
      />

      {/* Dark Deep-Forest Operational Pulse Strip */}
      <section
        style={{ '--stagger-index': 3 } as React.CSSProperties}
        className="equus-stagger-item rounded-xl bg-[#102B25] text-[#FAF8F3] px-4 sm:px-6 py-4 border border-[#B89A5A]/30 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 lg:gap-0 lg:divide-x lg:divide-[#B89A5A]/20"
      >
        <div className="lg:pr-4">
          <p className="text-xs text-[#D4B46A]">Estudiantes activos</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[#FAF8F3]">
            {kpis.activeStudents}
          </p>
        </div>
        <div className="lg:px-4">
          <p className="text-xs text-[#D4B46A]">Instructores activos</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[#FAF8F3]">
            {kpis.activeInstructors}
          </p>
        </div>
        {me?.role !== 'instructor' ? (
          <div className="pt-3 border-t border-[#B89A5A]/20 lg:border-t-0 lg:pt-0 lg:px-4">
            <p className="text-xs text-[#D4B46A]">Ingresos del mes</p>
            <p className="mt-1 text-base sm:text-lg font-semibold tabular-nums text-[#FAF8F3] truncate">
              {formatCurrency(kpis.monthlyRevenueCents, currency)}
            </p>
          </div>
        ) : (
          <div className="pt-3 border-t border-[#B89A5A]/20 lg:border-t-0 lg:pt-0 lg:px-4">
            <p className="text-xs text-[#D4B46A]">Reservas confirmadas hoy</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-[#FAF8F3]">
              {kpis.confirmedBookingsToday}
            </p>
          </div>
        )}
        <div className="pt-3 border-t border-[#B89A5A]/20 lg:border-t-0 lg:pt-0 lg:pl-4">
          <p className="text-xs text-[#D4B46A]">Alertas operativas</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[#FAF8F3]">
            {kpis.alertsCount}{' '}
            <span className="text-xs font-normal text-[#FAF8F3]/75">
              {kpis.alertsCount === 1 ? 'aviso activo' : 'avisos activos'}
            </span>
          </p>
        </div>
      </section>

      {/* Staff QR Code Attendance Generator */}
      {isStaff && (
        <section
          style={{ '--stagger-index': 4 } as React.CSSProperties}
          className="equus-stagger-item"
        >
          <DashboardAttendanceQR
            todaySchedule={todaySchedule}
            schoolName={me?.school.name || 'EQUUS'}
          />
        </section>
      )}

      {/* Main Content Split: Today's Schedule + Operational Alerts */}
      <section
        style={{ '--stagger-index': 5 } as React.CSSProperties}
        className="equus-stagger-item grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start"
      >
        <SurfaceCard className="lg:col-span-7 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[#173C32]/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#102B25]">
                Agenda del día
              </h2>
              <p className="text-xs text-[#465850]">
                Sesiones programadas para hoy · {formatDate(new Date())}
              </p>
            </div>
            <Link
              to="/agenda"
              className="text-xs font-medium text-[#173C32] hover:underline inline-flex items-center gap-1 whitespace-nowrap min-h-[36px]"
            >
              <span>Ver calendario</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {todaySchedule.length === 0 ? (
            <div className="px-4 sm:px-6 py-10 sm:py-12 text-center space-y-3">
              <p className="text-sm text-[#465850]">
                No hay sesiones programadas para la jornada de hoy.
              </p>
              <Link
                to="/agenda"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#173C32] hover:underline"
              >
                <span>Ir a la agenda para programar una clase</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#173C32]/10">
              {todaySchedule.map((lesson) => (
                <div
                  key={lesson.id}
                  className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center gap-3.5 sm:gap-4 hover:bg-[#EFE9DA]/60 transition-colors"
                >
                  <div className="w-[4.5rem] sm:w-20 shrink-0 rounded-lg bg-[#EFE9DA]/80 border border-[#173C32]/15 px-2 py-2 text-center">
                    <p className="text-sm font-semibold text-[#102B25] tabular-nums">
                      {formatTime(lesson.startAt)}
                    </p>
                    <p className="text-[11px] text-[#465850] tabular-nums">
                      {lesson.durationMin} min
                    </p>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#102B25] truncate">
                      {lesson.lessonTypeName || lesson.title}
                    </p>
                    <p className="text-xs text-[#465850] mt-0.5 truncate">
                      {lesson.instructorName}
                      <span className="sm:hidden"> · Cupo {lesson.capacity}</span>
                    </p>
                  </div>

                  <div className="text-right shrink-0 hidden sm:block">
                    <p className="text-xs font-medium text-[#252A28]">
                      {lesson.requiredLevel}
                    </p>
                    <p className="text-xs text-[#465850] tabular-nums">
                      Cupo máx. {lesson.capacity}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-5 overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[#173C32]/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#102B25]">
                Alertas y vencimientos
              </h2>
              <p className="text-xs text-[#465850]">
                Controles de paquetes, cartera y caballeriza
              </p>
            </div>
            {me?.role !== 'instructor' && (
              <Link
                to="/pagos"
                className="text-xs font-medium text-[#173C32] hover:underline whitespace-nowrap min-h-[36px] inline-flex items-center"
              >
                Ver pagos
              </Link>
            )}
          </div>

          {alerts.length === 0 ? (
            <div className="px-4 sm:px-6 py-10 sm:py-12 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-[#173C32]/75 mx-auto" />
              <p className="text-sm font-medium text-[#102B25]">Operación al día</p>
              <p className="text-xs text-[#465850]">
                Sin paquetes por vencer, pagos vencidos ni controles sanitarios pendientes.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#173C32]/10">
              {alerts.map((alert) => (
                <Link
                  key={alert.id}
                  to={alert.href}
                  className="group px-4 sm:px-6 py-3.5 flex items-start gap-3 hover:bg-[#EFE9DA]/60 transition-colors min-h-[52px]"
                >
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      alert.severity === 'high' ? 'text-[#9E2A2B]' : 'text-[#7A5E26]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#465850]">{alert.category}</p>
                    <p className="text-sm font-medium text-[#102B25] truncate">{alert.title}</p>
                    <p className="text-xs text-[#465850] mt-0.5 tabular-nums">{alert.detail}</p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#465850] shrink-0 mt-1 transition-transform duration-150 group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
          )}
        </SurfaceCard>
      </section>

      {/* Revenue Chart + Upcoming Events */}
      <section
        style={{ '--stagger-index': 5 } as React.CSSProperties}
        className="equus-stagger-item grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start"
      >
        {me?.role !== 'instructor' && (
          <SurfaceCard className="lg:col-span-7 p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                  Evolución de ingresos y cartera
                </h2>
                <p className="text-xs text-[#465850]">
                  Recaudo confirmado frente a saldo pendiente mensual
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#465850] shrink-0">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#173C32]" />
                  <span>Recaudado</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#B89A5A]" />
                  <span>Pendiente</span>
                </span>
              </div>
            </div>

            {revenueSeries.length === 0 ? (
              <div className="h-60 flex flex-col items-center justify-center text-center space-y-2 border border-dashed border-[#173C32]/20 rounded-lg">
                <CreditCard className="w-5 h-5 text-[#7A5E26]" />
                <p className="text-sm text-[#465850]">
                  Aún no existen movimientos financieros registrados.
                </p>
                <Link
                  to="/pagos"
                  className="text-xs font-medium text-[#173C32] hover:underline"
                >
                  Registrar primer pago →
                </Link>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueSeries} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(23,60,50,0.12)" />
                    <XAxis
                      dataKey="month"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#465850' }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatCompactMoney}
                      tick={{ fontSize: 11, fill: '#465850' }}
                      width={56}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(184, 154, 90, 0.14)' }}
                      contentStyle={{
                        backgroundColor: '#102B25',
                        borderColor: 'rgba(212, 180, 106, 0.35)',
                        borderRadius: '0.5rem',
                        color: '#FAF8F3',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#D4B46A' }}
                      labelStyle={{ color: '#FAF8F3', fontWeight: 600, marginBottom: '4px' }}
                      formatter={(value) => formatCurrency(Number(value ?? 0) * 100, currency)}
                    />
                    <Bar dataKey="revenue" name="Recaudado" fill="#173C32" radius={[4, 4, 0, 0]} maxBarSize={36} />
                    <Bar dataKey="pending" name="Pendiente" fill="#B89A5A" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </SurfaceCard>
        )}

        <SurfaceCard className={me?.role !== 'instructor' ? 'lg:col-span-5 overflow-hidden' : 'lg:col-span-12 overflow-hidden'}>
          <div className="px-4 sm:px-6 py-4 border-b border-[#173C32]/12 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#102B25]">
                Próximos 7 días
              </h2>
              <p className="text-xs text-[#465850]">Calendario de sesiones próximas</p>
            </div>
            <Link
              to="/agenda"
              className="text-xs font-medium text-[#173C32] hover:underline whitespace-nowrap min-h-[36px] inline-flex items-center"
            >
              Agenda completa
            </Link>
          </div>

          {upcomingLessons.length === 0 ? (
            <div className="px-4 sm:px-6 py-10 sm:py-12 text-center text-sm text-[#465850]">
              No hay clases programadas para los próximos 7 días.
            </div>
          ) : (
            <div className="divide-y divide-[#173C32]/10">
              {upcomingLessons.map((ev) => (
                <div key={ev.id} className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#EFE9DA]/60 transition-colors">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#102B25] truncate">{ev.title}</p>
                    <p className="text-xs text-[#465850] truncate">
                      {ev.instructorName}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#252A28] tabular-nums shrink-0">
                    {formatDate(ev.startAt)} · {formatTime(ev.startAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </section>
    </div>
  );
};
