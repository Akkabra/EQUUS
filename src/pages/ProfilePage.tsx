import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Save, Shield, Smartphone, UserCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  getBrowserPushEnvironment,
  registerFcmForCurrentUser,
  unregisterFcmForCurrentUser,
} from '../lib/fcm.ts';
import { isSafeImageUrl, ROLE_LABELS } from '../lib/formatters.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import {
  FeedbackBanner,
  PageHeader,
  PhotoUploadField,
  ProfileMonogram,
  SurfaceCard,
} from '../components/UI.tsx';

interface SettingsPrefsResponse {
  notificationPreferences: {
    emailEnabled: boolean;
    inAppEnabled: boolean;
    pushEnabled: boolean;
    lessonReminders: boolean;
    paymentAlerts: boolean;
    healthAlerts: boolean;
  } | null;
}

interface PushStatusResponse {
  vapidConfigured: boolean;
  vapidPublicKey: string | null;
  fcmWebConfig: {
    apiKey: string;
    projectId: string;
    messagingSenderId: string;
    appId: string;
  } | null;
  serviceAccountConfigured?: boolean;
  activeDevicesCount: number;
  pushEnabled: boolean;
}

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Panel general',
  students: 'Estudiantes',
  guardians: 'Acudientes',
  horses: 'Caballos',
  instructors: 'Instructores',
  schedule: 'Agenda y clases',
  attendance: 'Asistencia',
  packages: 'Paquetes y planes',
  payments: 'Pagos e ingresos',
  evaluations: 'Evaluaciones',
  reports: 'Reportes',
  settings: 'Configuración',
  audit: 'Auditoría',
};

export const ProfilePage: React.FC = () => {
  const { me, refreshMe } = useAuth();
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [form, setForm] = useState({
    fullName: me?.profile.fullName || '',
    phone: me?.profile.phone || '',
    avatarUrl: me?.profile.avatarUrl || '',
  });

  useEffect(() => {
    if (me?.profile) {
      setForm({
        fullName: me.profile.fullName || '',
        phone: me.profile.phone || '',
        avatarUrl: me.profile.avatarUrl || '',
      });
    }
  }, [me]);

  const { data: settingsData } = useQuery<SettingsPrefsResponse>({
    queryKey: ['settings'],
    queryFn: () => apiRequest<SettingsPrefsResponse>('/api/settings'),
  });

  const { data: pushStatus } = useQuery<PushStatusResponse>({
    queryKey: ['push-status'],
    queryFn: () => apiRequest<PushStatusResponse>('/api/push/status'),
  });

  const [pushEnv, setPushEnv] = useState<{
    supported: boolean;
    permission: NotificationPermission | 'unsupported';
  }>({ supported: false, permission: 'unsupported' });

  useEffect(() => {
    void getBrowserPushEnvironment().then(setPushEnv);
  }, []);

  const saveProfileMutation = useMutation({
    mutationFn: () => {
      if (form.avatarUrl.trim() && !isSafeImageUrl(form.avatarUrl)) {
        throw new Error('La fotografía debe ser una imagen válida del dispositivo o una URL segura.');
      }
      return apiRequest('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          avatarUrl: form.avatarUrl.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      setFeedback({ msg: 'Perfil personal actualizado.', type: 'success' });
      refreshMe();
      queryClient.invalidateQueries({ queryKey: ['me'] });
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
      queryClient.invalidateQueries({ queryKey: ['push-status'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const enablePushMutation = useMutation({
    mutationFn: () =>
      registerFcmForCurrentUser(pushStatus?.vapidPublicKey, pushStatus?.fcmWebConfig),
    onSuccess: async () => {
      setPushEnv(await getBrowserPushEnvironment());
      queryClient.invalidateQueries({ queryKey: ['push-status'] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      setFeedback({
        msg: 'Notificaciones push activadas en este dispositivo.',
        type: 'success',
      });
    },
    onError: async (err: Error) => {
      setPushEnv(await getBrowserPushEnvironment());
      setFeedback({ msg: err.message, type: 'error' });
    },
  });

  const disablePushMutation = useMutation({
    mutationFn: () => unregisterFcmForCurrentUser(pushStatus?.fcmWebConfig),
    onSuccess: async () => {
      setPushEnv(await getBrowserPushEnvironment());
      queryClient.invalidateQueries({ queryKey: ['push-status'] });
      setFeedback({
        msg: 'Notificaciones push desactivadas en este dispositivo.',
        type: 'success',
      });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const testPushMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; pushSent: number; inAppSent: number; pushError?: string }>(
        '/api/push/test',
        {
          method: 'POST',
        }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      if (res.pushError) {
        setFeedback({ msg: res.pushError, type: 'error' });
        return;
      }
      setFeedback({
        msg:
          res.pushSent > 0
            ? `Notificación de prueba enviada (${res.pushSent} dispositivo(s) FCM).`
            : 'Aviso de prueba registrado en tu campana de notificaciones.',
        type: 'success',
      });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  if (!me) return null;

  const isUnlinkedScoped =
    (me.role === 'instructor' && !me.linkedEntities?.instructor) ||
    (me.role === 'guardian' && !me.linkedEntities?.guardian) ||
    (me.role === 'student' && (me.linkedEntities?.students?.length ?? 0) === 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mi Perfil y Acceso"
        subtitle="Administra tus datos personales, verifica tus fichas vinculadas y consulta tus permisos dentro de la escuela."
        action={
          (me.role === 'owner' || me.role === 'admin') && (
            <Link
              to="/usuarios"
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-md border border-[#173C32]/25 bg-white px-4 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap"
            >
              <span>Gestionar usuarios y roles →</span>
            </Link>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Personal Info Form */}
        <SurfaceCard className="lg:col-span-7 p-4 sm:p-6 space-y-5">
          <div className="flex items-center gap-4 pb-4 border-b border-[#173C32]/14">
            <ProfileMonogram
              name={form.fullName || me.profile.fullName}
              photoUrl={isSafeImageUrl(form.avatarUrl) ? form.avatarUrl : me.profile.avatarUrl}
              size="lg"
            />
            <div className="min-w-0">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] truncate">
                {me.profile.fullName}
              </h2>
              <p className="text-xs text-[#465850] truncate">
                {me.profile.email} · {ROLE_LABELS[me.role] || me.role}
              </p>
              <p className="text-[11px] text-[#465850] mt-0.5 truncate">{me.school.name}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Nombre completo *
              </label>
              <input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+57 300 000 0000"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
              />
            </div>
            <div className="sm:col-span-2">
              <PhotoUploadField
                value={form.avatarUrl}
                onChange={(val) => setForm({ ...form, avatarUrl: val })}
                nameForPreview={form.fullName || me.profile.fullName}
                label="Fotografía de perfil"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={form.fullName.trim().length < 2 || saveProfileMutation.isPending}
            onClick={() => saveProfileMutation.mutate()}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-5 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
          >
            <Save className="w-4 h-4 text-[#D4B46A]" />
            <span>{saveProfileMutation.isPending ? 'Guardando...' : 'Guardar perfil'}</span>
          </button>
        </SurfaceCard>

        {/* Linked Dossier & Notification Preferences */}
        <div className="lg:col-span-5 space-y-5 sm:space-y-6">
          <SurfaceCard className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#102B25]">
              <UserCheck className="w-4 h-4 text-[#7A5E26]" />
              <h3 className="font-serif text-xl font-semibold">Vinculación en la escuela</h3>
            </div>

            {me.role === 'owner' || me.role === 'admin' ? (
              <div className="text-xs text-[#252A28] space-y-1.5">
                <p className="flex items-center gap-1.5 text-[#173C32] font-medium">
                  <CheckCircle2 className="w-4 h-4 text-[#173C32]" />
                  <span>Cuenta con acceso administrativo en {me.school.name}</span>
                </p>
                <p className="text-[#465850]">
                  Puedes gestionar estudiantes, acudientes, caballeriza, agenda, pagos y accesos.
                </p>
              </div>
            ) : isUnlinkedScoped ? (
              <div className="rounded-md border border-[#B89A5A]/50 bg-[#EFE9DA]/70 p-4 text-xs space-y-1.5">
                <p className="font-semibold text-[#102B25]">Cuenta pendiente de vinculación</p>
                <p className="text-[#252A28] leading-relaxed">
                  Tu cuenta (<span className="font-medium">{me.profile.email}</span>) está activa con
                  rol <strong className="text-[#102B25]">{ROLE_LABELS[me.role]}</strong>, pero aún no
                  ha sido asociada a tu ficha institucional. Solicita al administrador de la escuela
                  vincular tu correo desde el módulo de Usuarios.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {me.linkedEntities?.instructor && (
                  <div className="border-b border-[#173C32]/10 pb-2">
                    <p className="text-[#465850]">Ficha de instructor vinculada</p>
                    <p className="font-medium text-[#102B25] mt-0.5">
                      {me.linkedEntities.instructor.firstName} {me.linkedEntities.instructor.lastName}
                    </p>
                  </div>
                )}
                {me.linkedEntities?.guardian && (
                  <div className="border-b border-[#173C32]/10 pb-2">
                    <p className="text-[#465850]">Ficha de acudiente vinculada</p>
                    <p className="font-medium text-[#102B25] mt-0.5">
                      {me.linkedEntities.guardian.firstName} {me.linkedEntities.guardian.lastName} ·{' '}
                      {me.linkedEntities.guardian.phone}
                    </p>
                  </div>
                )}
                {me.linkedEntities?.students && me.linkedEntities.students.length > 0 && (
                  <div>
                    <p className="text-[#465850] mb-1">Estudiante(s) bajo tu acceso</p>
                    <div className="space-y-1">
                      {me.linkedEntities.students.map((s) => (
                        <p key={s.id} className="font-medium text-[#102B25]">
                          {s.firstName} {s.lastName} · Nivel {s.level}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </SurfaceCard>

          {(() => {
            const prefs = settingsData?.notificationPreferences ?? {
              emailEnabled: true,
              inAppEnabled: true,
              pushEnabled: true,
              lessonReminders: true,
              paymentAlerts: true,
              healthAlerts: true,
            };
            const hasVapidKey = Boolean(
              (typeof import.meta.env.VITE_FIREBASE_VAPID_KEY === 'string' &&
                import.meta.env.VITE_FIREBASE_VAPID_KEY.trim()) ||
                pushStatus?.vapidConfigured
            );
            const activeDevices = pushStatus?.activeDevicesCount ?? 0;

            return (
              <SurfaceCard className="p-4 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-[#102B25]">
                  <BellRing className="w-4 h-4 text-[#7A5E26]" />
                  <h3 className="font-serif text-xl font-semibold">
                    Notificaciones personales
                  </h3>
                </div>

                <div>
                  {(
                    [
                      ['inAppEnabled', 'Avisos dentro de EQUUS'],
                      ['pushEnabled', 'Notificaciones push en tiempo real (FCM)'],
                      ['lessonReminders', 'Cambios en calendario, clases y evaluaciones'],
                      ['paymentAlerts', 'Alertas de pagos y vencimientos'],
                      ['healthAlerts', 'Avisos sanitarios de caballeriza'],
                    ] as Array<[keyof NonNullable<SettingsPrefsResponse['notificationPreferences']>, string]>
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className="flex items-center justify-between gap-3 text-xs py-2.5 min-h-[44px] border-b border-[#173C32]/10 last:border-b-0 cursor-pointer"
                    >
                      <span className="text-[#252A28]">{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(prefs[field])}
                        onChange={(e) => savePrefsMutation.mutate({ [field]: e.target.checked })}
                        className="h-4 w-4 accent-[#173C32] shrink-0"
                      />
                    </label>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#173C32]/14 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#102B25]">
                      Alertas push en este navegador
                    </span>
                    <span className="text-[#465850] tabular-nums">
                      {activeDevices} dispositivo(s)
                    </span>
                  </div>

                  <p className="text-[11px] text-[#465850] leading-relaxed">
                    Estado del permiso:{' '}
                    <strong className="text-[#102B25]">
                      {!pushEnv.supported
                        ? 'No compatible con este navegador'
                        : pushEnv.permission === 'granted'
                          ? 'Permitido'
                          : pushEnv.permission === 'denied'
                            ? 'Bloqueado en el navegador'
                            : 'Pendiente de autorización'}
                    </strong>
                    . Recibirás avisos inmediatos cuando cambie tu calendario o se registre una nueva evaluación.
                  </p>

                  {!hasVapidKey && (
                    <p className="text-[11px] text-[#7A5E26] bg-[#EFE9DA]/60 rounded-md px-3 py-2 leading-relaxed">
                      Para habilitar notificaciones push fuera de línea en el navegador, agrega la clave pública Web Push (<code className="font-mono">VITE_FIREBASE_VAPID_KEY</code>) en los secretos del entorno. Los avisos internos en la campana siguen activos.
                    </p>
                  )}

                  {pushEnv.permission === 'denied' && (
                    <p className="text-[11px] text-[#8F3A2B] leading-relaxed">
                      Las notificaciones están bloqueadas en la configuración del navegador. Habilítalas desde el icono del candado junto a la dirección web y vuelve a intentar.
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                    {pushEnv.supported &&
                      pushEnv.permission !== 'denied' &&
                      hasVapidKey &&
                      (pushEnv.permission !== 'granted' || activeDevices === 0) && (
                        <button
                          type="button"
                          disabled={enablePushMutation.isPending}
                          onClick={() => enablePushMutation.mutate()}
                          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center rounded-md bg-[#173C32] px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
                        >
                          {enablePushMutation.isPending
                            ? 'Activando...'
                            : 'Activar push en este dispositivo'}
                        </button>
                      )}

                    {activeDevices > 0 && (
                      <button
                        type="button"
                        disabled={disablePushMutation.isPending}
                        onClick={() => disablePushMutation.mutate()}
                        className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center rounded-md border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] disabled:opacity-50"
                      >
                        {disablePushMutation.isPending
                          ? 'Desactivando...'
                          : 'Desactivar este dispositivo'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={testPushMutation.isPending}
                      onClick={() => testPushMutation.mutate()}
                      className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center rounded-md border border-[#B89A5A]/55 bg-[#FAF8F3] px-3.5 py-2 text-xs font-medium text-[#7A5E26] hover:bg-[#EFE9DA] disabled:opacity-50"
                    >
                      {testPushMutation.isPending ? 'Enviando...' : 'Enviar prueba'}
                    </button>
                  </div>
                </div>
              </SurfaceCard>
            );
          })()}

          <SurfaceCard className="p-4 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#102B25]">
              <Smartphone className="w-4 h-4 text-[#7A5E26]" />
              <h3 className="font-serif text-xl font-semibold">App móvil EQUUS</h3>
            </div>
            <p className="text-xs text-[#465850] leading-relaxed">
              Descarga e instala EQUUS en tu teléfono Android o iPhone para abrirla en pantalla
              completa desde tu inicio, navegar más rápido y recibir notificaciones en tiempo real.
            </p>
            <div className="pt-1">
              <PWAInstallButton variant="card-action" />
            </div>
          </SurfaceCard>
        </div>
      </div>

      {/* Effective Permissions Summary */}
      <SurfaceCard className="p-4 sm:p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#102B25]">
          <Shield className="w-4 h-4 text-[#7A5E26]" />
          <h3 className="font-serif text-xl font-semibold">
            Permisos efectivos de tu rol ({ROLE_LABELS[me.role] || me.role})
          </h3>
        </div>
        {me.role === 'owner' ? (
          <p className="text-xs text-[#465850]">
            Como Propietario cuentas con acceso completo sobre todos los módulos, configuración
            institucional, administración de usuarios y auditoría.
          </p>
        ) : me.permissions.length === 0 ? (
          <p className="text-xs text-[#465850]">
            Permisos configurados según políticas estándar de tu rol.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#173C32]/14 text-[#465850]">
                  <th className="py-2 pr-4 font-semibold">Módulo</th>
                  <th className="py-2 px-3 font-semibold text-center">Consultar</th>
                  <th className="py-2 px-3 font-semibold text-center">Crear</th>
                  <th className="py-2 px-3 font-semibold text-center">Editar</th>
                  <th className="py-2 px-3 font-semibold text-center">Exportar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#173C32]/10">
                {me.permissions.map((p) => (
                  <tr key={p.module}>
                    <td className="py-2 pr-4 font-medium text-[#102B25]">
                      {MODULE_LABELS[p.module] || p.module}
                    </td>
                    <td className="py-2 px-3 text-center">{p.canRead ? 'Sí' : '—'}</td>
                    <td className="py-2 px-3 text-center">{p.canCreate ? 'Sí' : '—'}</td>
                    <td className="py-2 px-3 text-center">{p.canUpdate ? 'Sí' : '—'}</td>
                    <td className="py-2 px-3 text-center">{p.canExport ? 'Sí' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};
