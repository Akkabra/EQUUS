import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Plus, Save, Shield, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { type DirectPaymentConfig, useAuth } from '../context/AuthContext.tsx';
import { formatDate, formatDateTime, ROLE_LABELS } from '../lib/formatters.ts';
import {
  FeedbackBanner,
  PageHeader,
  PhotoUploadField,
  SkeletonRows,
  SurfaceCard,
} from '../components/UI.tsx';

interface SettingsResponse {
  school: {
    id: number;
    name: string;
    legalName: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    city: string | null;
    logoUrl: string | null;
  };
  settings: {
    timezone: string;
    currency: string;
    defaultLessonDurationMin: number;
    cancellationHoursNotice: number;
    allowWaitlist: boolean;
    cancellationPolicyText: string | null;
    paymentMethodsJson: string[] | null;
    directPaymentConfigJson?: DirectPaymentConfig | null;
    equestrianLevelsJson: string[] | null;
  };
  subscription: {
    planName: string;
    startsAt: string;
    endsAt: string;
    status: string;
    licenseKey: string;
  } | null;
  notificationPreferences: {
    emailEnabled: boolean;
    inAppEnabled: boolean;
    lessonReminders: boolean;
    paymentAlerts: boolean;
    healthAlerts: boolean;
  } | null;
}

interface RolePermissionRow {
  id: number;
  role: string;
  module: string;
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canExport: boolean;
}

const PERMISSION_MODULES: Array<{ key: string; label: string }> = [
  { key: 'dashboard', label: 'Panel general' },
  { key: 'students', label: 'Estudiantes' },
  { key: 'guardians', label: 'Acudientes' },
  { key: 'horses', label: 'Caballos' },
  { key: 'instructors', label: 'Instructores' },
  { key: 'schedule', label: 'Agenda y clases' },
  { key: 'attendance', label: 'Asistencia' },
  { key: 'packages', label: 'Paquetes y planes' },
  { key: 'payments', label: 'Pagos e ingresos' },
  { key: 'evaluations', label: 'Evaluaciones' },
  { key: 'reports', label: 'Reportes' },
  { key: 'settings', label: 'Configuración' },
  { key: 'audit', label: 'Auditoría' },
];

export const SettingsPage: React.FC = () => {
  const { me, refreshMe } = useAuth();
  const queryClient = useQueryClient();
  const isOwner = me?.role === 'owner';
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';

  const [tab, setTab] = useState<'school' | 'users' | 'audit' | 'prefs'>(
    isAdmin ? 'school' : 'prefs'
  );
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [newLevelText, setNewLevelText] = useState('');
  const [permRoleFilter, setPermRoleFilter] = useState<'admin' | 'instructor' | 'student' | 'guardian'>('instructor');

  const { data, isLoading, isError, error } = useQuery<SettingsResponse>({
    queryKey: ['settings'],
    queryFn: () => apiRequest('/api/settings'),
  });

  const { data: usersData, isError: usersIsError, error: usersError } = useQuery<{
    users: Array<{
      membershipId: number;
      profileId: number;
      fullName: string;
      email: string;
      role: string;
      status: string;
      createdAt: string;
    }>;
    permissions: RolePermissionRow[];
  }>({
    queryKey: ['settings-users'],
    queryFn: () => apiRequest('/api/settings/users'),
    enabled: isAdmin && tab === 'users',
  });

  const { data: auditData, isError: auditIsError, error: auditError } = useQuery<{
    logs: Array<{
      id: number;
      actorEmail: string | null;
      actorRole: string | null;
      action: string;
      entityType: string;
      entityId: string | null;
      createdAt: string;
    }>;
  }>({
    queryKey: ['audit-logs'],
    queryFn: () => apiRequest('/api/audit-logs'),
    enabled: isAdmin && tab === 'audit',
  });

  const [schoolForm, setSchoolForm] = useState({
    name: '',
    legalName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    timezone: 'America/Bogota',
    currency: 'COP',
    defaultLessonDurationMin: 60,
    cancellationHoursNotice: 12,
    allowWaitlist: true,
    cancellationPolicyText: '',
    equestrianLevelsJson: ['Iniciación', 'Básico', 'Intermedio', 'Avanzado', 'Competitivo'],
    directPaymentConfigJson: {
      nequiNumber: '',
      bancolombiaAccount: '',
      bancolombiaAccountType: 'Ahorros',
      brebKey: '',
      accountHolderName: '',
      accountHolderDocument: '',
      qrImageUrl: '',
      instructions: '',
    } as DirectPaymentConfig,
  });

  useEffect(() => {
    if (data?.school && data?.settings) {
      const dp = data.settings.directPaymentConfigJson;
      setSchoolForm({
        name: data.school.name || '',
        legalName: data.school.legalName || '',
        email: data.school.email || '',
        phone: data.school.phone || '',
        address: data.school.address || '',
        city: data.school.city || '',
        timezone: data.settings.timezone,
        currency: data.settings.currency,
        defaultLessonDurationMin: data.settings.defaultLessonDurationMin,
        cancellationHoursNotice: data.settings.cancellationHoursNotice,
        allowWaitlist: data.settings.allowWaitlist,
        cancellationPolicyText: data.settings.cancellationPolicyText || '',
        equestrianLevelsJson:
          data.settings.equestrianLevelsJson && data.settings.equestrianLevelsJson.length > 0
            ? data.settings.equestrianLevelsJson
            : ['Iniciación', 'Básico', 'Intermedio', 'Avanzado', 'Competitivo'],
        directPaymentConfigJson: {
          nequiNumber: dp?.nequiNumber || '',
          bancolombiaAccount: dp?.bancolombiaAccount || '',
          bancolombiaAccountType: dp?.bancolombiaAccountType || 'Ahorros',
          brebKey: dp?.brebKey || '',
          accountHolderName: dp?.accountHolderName || '',
          accountHolderDocument: dp?.accountHolderDocument || '',
          qrImageUrl: dp?.qrImageUrl || '',
          instructions: dp?.instructions || '',
        },
      });
    }
  }, [data]);

  const saveSchoolMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/settings/school', {
        method: 'PATCH',
        body: JSON.stringify(schoolForm),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Configuración institucional guardada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      refreshMe();
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({
      membershipId,
      role,
      status,
    }: {
      membershipId: number;
      role: string;
      status?: 'active' | 'suspended';
    }) =>
      apiRequest(`/api/settings/users/${membershipId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role, status }),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Acceso de usuario actualizado en el servidor.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const updatePermMutation = useMutation({
    mutationFn: (payload: {
      role: 'admin' | 'instructor' | 'student' | 'guardian';
      module: string;
      canRead: boolean;
      canCreate: boolean;
      canUpdate: boolean;
      canDelete: boolean;
      canExport: boolean;
    }) =>
      apiRequest('/api/settings/permissions', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Matriz de permisos actualizada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const savePrefsMutation = useMutation({
    mutationFn: (prefs: Record<string, boolean>) =>
      apiRequest('/api/settings/preferences', {
        method: 'PATCH',
        body: JSON.stringify(prefs),
      }),
    onSuccess: () => {
      setFeedback({ msg: 'Preferencias de notificación actualizadas.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const seedSampleMutation = useMutation({
    mutationFn: () => apiRequest<{ summary?: string }>('/api/settings/seed-sample', { method: 'POST' }),
    onSuccess: (res) => {
      setFeedback({
        msg: res?.summary || 'Perfiles y datos de demostración cargados correctamente.',
        type: 'success',
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  if (isLoading) return <SkeletonRows rows={6} />;

  const activeError =
    (isError && error) ||
    (tab === 'users' && usersIsError && usersError) ||
    (tab === 'audit' && auditIsError && auditError);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración y Seguridad"
        subtitle="Personalización institucional, niveles, políticas de cancelación, roles y auditoría."
      />

      {feedback && (
        <FeedbackBanner
          message={feedback.msg}
          type={feedback.type}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {activeError && (
        <FeedbackBanner
          message={(activeError as Error)?.message || 'Ocurrió un error al cargar la configuración.'}
          type="error"
        />
      )}

      <div className="flex flex-nowrap overflow-x-auto max-w-full equus-scrollbar-none gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/80 w-full sm:w-fit">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('school')}
              className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                tab === 'school' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Escuela y políticas
            </button>
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                tab === 'users' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Usuarios y roles
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                tab === 'audit' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Auditoría
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('prefs')}
          className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
            tab === 'prefs' ? 'bg-[#173C32] text-[#FAF8F3]' : 'text-[#465850] hover:text-[#102B25]'
          }`}
        >
          Notificaciones
        </button>
      </div>

      {tab === 'school' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          <SurfaceCard className="lg:col-span-8 p-4 sm:p-6 space-y-5">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25]">
              Datos de la escuela y operación
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Nombre comercial *</label>
                <input
                  value={schoolForm.name}
                  onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Razón social</label>
                <input
                  value={schoolForm.legalName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, legalName: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Correo institucional</label>
                <input
                  type="email"
                  value={schoolForm.email}
                  onChange={(e) => setSchoolForm({ ...schoolForm, email: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono</label>
                <input
                  value={schoolForm.phone}
                  onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Dirección física</label>
                <input
                  value={schoolForm.address}
                  onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Ciudad</label>
                <input
                  value={schoolForm.city}
                  onChange={(e) => setSchoolForm({ ...schoolForm, city: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Zona horaria</label>
                <input
                  value={schoolForm.timezone}
                  onChange={(e) => setSchoolForm({ ...schoolForm, timezone: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Moneda principal</label>
                <select
                  value={schoolForm.currency}
                  onChange={(e) => setSchoolForm({ ...schoolForm, currency: e.target.value })}
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                >
                  <option value="COP">COP — Peso colombiano</option>
                  <option value="USD">USD — Dólar estadounidense</option>
                  <option value="MXN">MXN — Peso mexicano</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="ARS">ARS — Peso argentino</option>
                  <option value="CLP">CLP — Peso chileno</option>
                  <option value="PEN">PEN — Sol peruano</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Duración base clase (min)</label>
                <input
                  type="number"
                  min={15}
                  max={180}
                  value={schoolForm.defaultLessonDurationMin}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, defaultLessonDurationMin: Number(e.target.value) })
                  }
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">Aviso cancelación (horas)</label>
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={schoolForm.cancellationHoursNotice}
                  onChange={(e) =>
                    setSchoolForm({ ...schoolForm, cancellationHoursNotice: Number(e.target.value) })
                  }
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-start sm:items-center gap-2.5 text-sm text-[#252A28] py-1 cursor-pointer">
              <input
                type="checkbox"
                checked={schoolForm.allowWaitlist}
                onChange={(e) => setSchoolForm({ ...schoolForm, allowWaitlist: e.target.checked })}
                className="h-4 w-4 mt-0.5 sm:mt-0 accent-[#173C32] shrink-0"
              />
              <span>Habilitar lista de espera automática cuando una clase alcance cupo máximo</span>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Política de cancelación</label>
              <textarea
                rows={2}
                value={schoolForm.cancellationPolicyText}
                onChange={(e) =>
                  setSchoolForm({ ...schoolForm, cancellationPolicyText: e.target.value })
                }
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>

            {/* Niveles Ecuestres */}
            <div className="border-t border-[#173C32]/14 pt-4 space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#102B25]">Niveles ecuestres de formación</p>
                <p className="text-[11px] text-[#465850]">
                  Define la progresión utilizada en estudiantes, clases y rúbricas de evaluación.
                </p>
              </div>
              <div className="divide-y divide-[#173C32]/10 border border-[#173C32]/15 rounded-md bg-white">
                {schoolForm.equestrianLevelsJson.map((lvl, idx) => (
                  <div key={`${lvl}-${idx}`} className="px-3 py-2.5 flex items-center justify-between text-xs min-h-[42px]">
                    <span className="font-medium text-[#102B25]">
                      {idx + 1}. {lvl}
                    </span>
                    <button
                      type="button"
                      disabled={schoolForm.equestrianLevelsJson.length <= 1}
                      onClick={() =>
                        setSchoolForm({
                          ...schoolForm,
                          equestrianLevelsJson: schoolForm.equestrianLevelsJson.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-[#9E2A2B] hover:underline disabled:opacity-30 inline-flex items-center gap-1 min-h-[34px] px-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar</span>
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newLevelText}
                  onChange={(e) => setNewLevelText(e.target.value)}
                  placeholder="Agregar nivel (ej. Pre-competitivo)"
                  className="flex-1 min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 sm:py-1.5 text-sm sm:text-xs text-[#1B221F] placeholder:text-[#55665E]"
                />
                <button
                  type="button"
                  disabled={!newLevelText.trim()}
                  onClick={() => {
                    const clean = newLevelText.trim();
                    if (!clean || schoolForm.equestrianLevelsJson.includes(clean)) return;
                    setSchoolForm({
                      ...schoolForm,
                      equestrianLevelsJson: [...schoolForm.equestrianLevelsJson, clean],
                    });
                    setNewLevelText('');
                  }}
                  className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-40 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Añadir nivel</span>
                </button>
              </div>
            </div>

            {/* Cuentas receptoras para pagos directos */}
            <div className="border-t border-[#173C32]/14 pt-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#102B25]">
                  Cuentas receptoras para pagos directos (Nequi / Bancolombia / Bre-B)
                </p>
                <p className="text-xs text-[#465850] mt-0.5">
                  Estos datos aparecerán cuando un estudiante o acudiente compre un paquete desde EQUUS para que transfiera sin comisiones y suba su comprobante.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Número de Nequi
                  </label>
                  <input
                    value={schoolForm.directPaymentConfigJson.nequiNumber || ''}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          nequiNumber: e.target.value,
                        },
                      })
                    }
                    placeholder="Ej. 300 123 4567"
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Llave Bre-B (opcional)
                  </label>
                  <input
                    value={schoolForm.directPaymentConfigJson.brebKey || ''}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          brebKey: e.target.value,
                        },
                      })
                    }
                    placeholder="Ej. @escuelaequus o celular"
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Cuenta Bancolombia
                  </label>
                  <input
                    value={schoolForm.directPaymentConfigJson.bancolombiaAccount || ''}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          bancolombiaAccount: e.target.value,
                        },
                      })
                    }
                    placeholder="Ej. 000-123456-78"
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Tipo de cuenta Bancolombia
                  </label>
                  <select
                    value={schoolForm.directPaymentConfigJson.bancolombiaAccountType || 'Ahorros'}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          bancolombiaAccountType: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  >
                    <option value="Ahorros">Cuenta de Ahorros</option>
                    <option value="Corriente">Cuenta Corriente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Nombre del titular
                  </label>
                  <input
                    value={schoolForm.directPaymentConfigJson.accountHolderName || ''}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          accountHolderName: e.target.value,
                        },
                      })
                    }
                    placeholder="Nombre completo o razón social"
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#465850] mb-1">
                    Cédula / NIT del titular
                  </label>
                  <input
                    value={schoolForm.directPaymentConfigJson.accountHolderDocument || ''}
                    onChange={(e) =>
                      setSchoolForm({
                        ...schoolForm,
                        directPaymentConfigJson: {
                          ...schoolForm.directPaymentConfigJson,
                          accountHolderDocument: e.target.value,
                        },
                      })
                    }
                    placeholder="Ej. 1.020.300.400"
                    className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                  />
                </div>
              </div>

              <PhotoUploadField
                value={schoolForm.directPaymentConfigJson.qrImageUrl || ''}
                onChange={(val) =>
                  setSchoolForm({
                    ...schoolForm,
                    directPaymentConfigJson: {
                      ...schoolForm.directPaymentConfigJson,
                      qrImageUrl: val,
                    },
                  })
                }
                nameForPreview="QR"
                label="Código QR de Nequi o Bancolombia (opcional)"
              />

              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">
                  Instrucciones para el pago (opcional)
                </label>
                <textarea
                  rows={2}
                  value={schoolForm.directPaymentConfigJson.instructions || ''}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      directPaymentConfigJson: {
                        ...schoolForm.directPaymentConfigJson,
                        instructions: e.target.value,
                      },
                    })
                  }
                  placeholder="Ej. Realiza la transferencia por el valor exacto del plan y adjunta la captura del comprobante."
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => saveSchoolMutation.mutate()}
              disabled={!schoolForm.name.trim() || saveSchoolMutation.isPending}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-5 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-[#D4B46A]" />
              <span>{saveSchoolMutation.isPending ? 'Guardando...' : 'Guardar cambios'}</span>
            </button>
          </SurfaceCard>

          <div className="lg:col-span-4 space-y-5 sm:space-y-6">
            <SurfaceCard className="p-4 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#102B25]">
                <Shield className="w-4 h-4 text-[#7A5E26]" />
                <h3 className="font-serif text-xl font-semibold">Licencia Anual EQUUS</h3>
              </div>
              {data?.subscription && (
                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-[#102B25]">{data.subscription.planName}</p>
                  <p className="text-[#465850] font-mono">Clave: {data.subscription.licenseKey}</p>
                  <p className="text-[#465850] tabular-nums">
                    Vigencia: {formatDate(data.subscription.startsAt)} — {formatDate(data.subscription.endsAt)}
                  </p>
                  <p className="text-[#173C32] font-semibold">Estado: Activa · Base de datos dedicada</p>
                </div>
              )}
            </SurfaceCard>

            {isAdmin && (
              <SurfaceCard className="p-4 sm:p-6 space-y-3">
                <div className="flex items-center gap-2 text-[#102B25]">
                  <Database className="w-4 h-4 text-[#7A5E26]" />
                  <h3 className="font-serif text-xl font-semibold">Datos y almacenamiento</h3>
                </div>
                <p className="text-xs text-[#465850] leading-relaxed">
                  Toda la información operativa (estudiantes, instructores, caballos, agenda, pagos,
                  evaluaciones y fotografías) se guarda en{' '}
                  <strong className="text-[#102B25]">PostgreSQL</strong>, con respaldos automáticos en la
                  nube y exportación integral.
                </p>
                <Link
                  to="/respaldos"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors"
                >
                  <span>Gestionar respaldos y exportación →</span>
                </Link>
                {isOwner && (
                  <button
                    type="button"
                    disabled={seedSampleMutation.isPending}
                    onClick={() => seedSampleMutation.mutate()}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50"
                  >
                    <span>
                      {seedSampleMutation.isPending
                        ? 'Cargando perfiles...'
                        : 'Cargar / completar perfiles de ejemplo'}
                    </span>
                  </button>
                )}
              </SurfaceCard>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && isAdmin && (
        <div className="space-y-6">
          <SurfaceCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#252A28]">
              Para invitar usuarios por correo, vincular fichas (instructor, acudiente o estudiante) y
              buscar miembros, utiliza el módulo completo de Usuarios.
            </p>
            <Link
              to="/usuarios"
              className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] whitespace-nowrap shrink-0"
            >
              <span>Abrir módulo de Usuarios →</span>
            </Link>
          </SurfaceCard>
          <SurfaceCard className="overflow-hidden">
            {/* Mobile Users List */}
            <div className="md:hidden divide-y divide-[#173C32]/12">
              {(usersData?.users || []).map((u) => {
                const isSelf = u.profileId === me?.profile.id;
                return (
                  <div key={u.membershipId} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-[#102B25] truncate">
                          {u.fullName}
                          {isSelf ? ' (Tú)' : ''}
                        </p>
                        <p className="text-xs text-[#465850] truncate">{u.email}</p>
                      </div>
                      <span className="text-[11px] text-[#465850] tabular-nums shrink-0">
                        {formatDate(u.createdAt)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {isOwner ? (
                        <select
                          value={u.role}
                          disabled={isSelf || updateRoleMutation.isPending}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              membershipId: u.membershipId,
                              role: e.target.value,
                              status: u.status as 'active' | 'suspended',
                            })
                          }
                          className="min-h-[40px] rounded-md border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F] disabled:opacity-60"
                        >
                          <option value="owner">Propietario</option>
                          <option value="admin">Administrador</option>
                          <option value="instructor">Instructor</option>
                          <option value="student">Estudiante</option>
                          <option value="guardian">Acudiente</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-[#102B25] flex items-center">
                          {ROLE_LABELS[u.role] || u.role}
                        </span>
                      )}

                      {isOwner ? (
                        <select
                          value={u.status}
                          disabled={isSelf || updateRoleMutation.isPending}
                          onChange={(e) =>
                            updateRoleMutation.mutate({
                              membershipId: u.membershipId,
                              role: u.role,
                              status: e.target.value as 'active' | 'suspended',
                            })
                          }
                          className="min-h-[40px] rounded-md border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F] disabled:opacity-60"
                        >
                          <option value="active">Activo</option>
                          <option value="suspended">Suspendido</option>
                        </select>
                      ) : (
                        <span className="text-xs text-[#465850] flex items-center justify-end">
                          {u.status === 'active' ? 'Activo' : 'Suspendido'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Users Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#173C32]/15 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                    <th className="py-3.5 px-5 font-semibold">Usuario</th>
                    <th className="py-3.5 px-5 font-semibold">Correo</th>
                    <th className="py-3.5 px-5 font-semibold">Rol asignado</th>
                    <th className="py-3.5 px-5 font-semibold">Estado</th>
                    <th className="py-3.5 px-5 font-semibold">Ingreso</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#173C32]/10">
                  {(usersData?.users || []).map((u) => {
                    const isSelf = u.profileId === me?.profile.id;
                    return (
                      <tr key={u.membershipId} className="hover:bg-[#EFE9DA]/55">
                        <td className="py-3.5 px-5 font-medium text-[#102B25]">
                          {u.fullName}
                          {isSelf ? ' (Tú)' : ''}
                        </td>
                        <td className="py-3.5 px-5 text-xs text-[#465850]">{u.email}</td>
                        <td className="py-3.5 px-5 text-xs">
                          {isOwner ? (
                            <select
                              value={u.role}
                              disabled={isSelf || updateRoleMutation.isPending}
                              onChange={(e) =>
                                updateRoleMutation.mutate({
                                  membershipId: u.membershipId,
                                  role: e.target.value,
                                  status: u.status as 'active' | 'suspended',
                                })
                              }
                              className="rounded border border-[#252A28]/25 bg-white px-2.5 py-1 text-xs text-[#1B221F] disabled:opacity-60"
                            >
                              <option value="owner">Propietario</option>
                              <option value="admin">Administrador</option>
                              <option value="instructor">Instructor</option>
                              <option value="student">Estudiante</option>
                              <option value="guardian">Acudiente</option>
                            </select>
                          ) : (
                            <span>{ROLE_LABELS[u.role] || u.role}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs">
                          {isOwner ? (
                            <select
                              value={u.status}
                              disabled={isSelf || updateRoleMutation.isPending}
                              onChange={(e) =>
                                updateRoleMutation.mutate({
                                  membershipId: u.membershipId,
                                  role: u.role,
                                  status: e.target.value as 'active' | 'suspended',
                                })
                              }
                              className="rounded border border-[#252A28]/25 bg-white px-2.5 py-1 text-xs text-[#1B221F] disabled:opacity-60"
                            >
                              <option value="active">Activo</option>
                              <option value="suspended">Suspendido</option>
                            </select>
                          ) : (
                            <span>{u.status === 'active' ? 'Activo' : 'Suspendido'}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs text-[#465850] tabular-nums">
                          {formatDate(u.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SurfaceCard>

          <SurfaceCard className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#173C32]/14 pb-3">
              <div>
                <h3 className="font-serif text-xl font-semibold text-[#102B25]">
                  Matriz de permisos por rol
                </h3>
                <p className="text-xs text-[#465850]">
                  {isOwner
                    ? 'Control granular por módulo. El rol Propietario mantiene acceso completo.'
                    : 'Solo el Propietario puede modificar los permisos granulares.'}
                </p>
              </div>
              <select
                value={permRoleFilter}
                onChange={(e) =>
                  setPermRoleFilter(e.target.value as 'admin' | 'instructor' | 'student' | 'guardian')
                }
                className="min-h-[42px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 sm:py-1.5 text-sm sm:text-xs font-medium text-[#102B25]"
              >
                <option value="admin">Administrador</option>
                <option value="instructor">Instructor</option>
                <option value="student">Estudiante</option>
                <option value="guardian">Acudiente</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#173C32]/14 text-[#465850]">
                    <th className="py-2.5 pr-4 font-semibold whitespace-nowrap">Módulo</th>
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold text-center whitespace-nowrap">Leer</th>
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold text-center whitespace-nowrap">Crear</th>
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold text-center whitespace-nowrap">Editar</th>
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold text-center whitespace-nowrap">Eliminar</th>
                    <th className="py-2.5 px-2.5 sm:px-3 font-semibold text-center whitespace-nowrap">Exportar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#173C32]/10">
                  {PERMISSION_MODULES.map((mod) => {
                    const row = (usersData?.permissions || []).find(
                      (p) => p.role === permRoleFilter && p.module === mod.key
                    ) || {
                      role: permRoleFilter,
                      module: mod.key,
                      canRead: false,
                      canCreate: false,
                      canUpdate: false,
                      canDelete: false,
                      canExport: false,
                    };

                    const toggleField = (
                      field: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete' | 'canExport'
                    ) => {
                      if (!isOwner) return;
                      updatePermMutation.mutate({
                        role: permRoleFilter,
                        module: mod.key,
                        canRead: field === 'canRead' ? !row.canRead : row.canRead,
                        canCreate: field === 'canCreate' ? !row.canCreate : row.canCreate,
                        canUpdate: field === 'canUpdate' ? !row.canUpdate : row.canUpdate,
                        canDelete: field === 'canDelete' ? !row.canDelete : row.canDelete,
                        canExport: field === 'canExport' ? !row.canExport : row.canExport,
                      });
                    };

                    return (
                      <tr key={mod.key} className="hover:bg-[#EFE9DA]/55">
                        <td className="py-2 pr-4 font-medium text-[#102B25] whitespace-nowrap">{mod.label}</td>
                        {(['canRead', 'canCreate', 'canUpdate', 'canDelete', 'canExport'] as const).map(
                          (f) => (
                            <td key={f} className="py-1.5 px-2 text-center">
                              <label className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={row[f]}
                                  disabled={!isOwner || updatePermMutation.isPending}
                                  onChange={() => toggleField(f)}
                                  className="h-4 w-4 accent-[#173C32]"
                                />
                              </label>
                            </td>
                          )
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>
      )}

      {tab === 'audit' && isAdmin && (
        <SurfaceCard className="overflow-hidden">
          {/* Mobile Audit Log List */}
          <div className="md:hidden divide-y divide-[#173C32]/12">
            {(auditData?.logs || []).length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#465850]">
                No existen registros de auditoría en esta escuela todavía.
              </div>
            ) : (
              (auditData?.logs || []).map((log) => (
                <div key={log.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono font-semibold text-[#102B25] break-all">{log.action}</p>
                    <span className="text-[11px] text-[#465850] tabular-nums shrink-0">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#252A28] truncate">
                    {log.actorEmail} ({ROLE_LABELS[log.actorRole || ''] || log.actorRole})
                  </p>
                  <p className="text-[11px] text-[#465850]">
                    {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* Desktop Audit Log Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#173C32]/15 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                  <th className="py-3.5 px-5 font-semibold">Fecha y hora</th>
                  <th className="py-3.5 px-5 font-semibold">Usuario</th>
                  <th className="py-3.5 px-5 font-semibold">Operación</th>
                  <th className="py-3.5 px-5 font-semibold">Entidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {(auditData?.logs || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-xs text-[#465850]">
                      No existen registros de auditoría en esta escuela todavía.
                    </td>
                  </tr>
                ) : (
                  (auditData?.logs || []).map((log) => (
                    <tr key={log.id} className="hover:bg-[#EFE9DA]/55">
                      <td className="py-3 px-5 text-xs text-[#465850] tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-5 text-xs text-[#252A28]">
                        {log.actorEmail} ({ROLE_LABELS[log.actorRole || ''] || log.actorRole})
                      </td>
                      <td className="py-3 px-5 text-xs font-mono text-[#102B25]">{log.action}</td>
                      <td className="py-3 px-5 text-xs text-[#465850]">
                        {log.entityType} {log.entityId ? `#${log.entityId}` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {tab === 'prefs' && data?.notificationPreferences && (
        <SurfaceCard className="p-4 sm:p-6 max-w-lg space-y-4">
          <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25]">
            Preferencias de notificación
          </h2>
          {(
            [
              ['inAppEnabled', 'Notificaciones dentro de la plataforma'],
              ['lessonReminders', 'Recordatorios de clases y cambios de horario'],
              ['paymentAlerts', 'Alertas de pagos pendientes o vencimientos'],
              ['healthAlerts', 'Avisos administrativos de control sanitario equino'],
            ] as Array<[keyof typeof data.notificationPreferences, string]>
          ).map(([field, label]) => (
            <label
              key={field}
              className="flex items-center justify-between gap-4 text-sm py-2.5 min-h-[44px] border-b border-[#173C32]/10 last:border-b-0 cursor-pointer"
            >
              <span className="text-[#252A28]">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(data.notificationPreferences?.[field])}
                onChange={(e) => savePrefsMutation.mutate({ [field]: e.target.checked })}
                className="h-4 w-4 accent-[#173C32] shrink-0"
              />
            </label>
          ))}
        </SurfaceCard>
      )}
    </div>
  );
};
