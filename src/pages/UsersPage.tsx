import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, MailPlus, Pencil, Search, Shield, Trash2, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDate, ROLE_LABELS } from '../lib/formatters.ts';
import {
  ConfirmDialog,
  EmptyState,
  EquusModal,
  FeedbackBanner,
  PageHeader,
  PhotoUploadField,
  ProfileMonogram,
  SkeletonRows,
  StatCell,
  SurfaceCard,
} from '../components/UI.tsx';

interface UserRow {
  membershipId: number;
  profileId: number;
  fullName: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  role: string;
  status: string;
  createdAt: string;
  linkedInstructor: { id: number; name: string } | null;
  linkedGuardian: { id: number; name: string } | null;
  linkedStudents: Array<{ id: number; name: string; level: string }>;
}

interface InvitationRow {
  id: number;
  email: string;
  fullName: string | null;
  role: string;
  linkedEntityType: string | null;
  linkedEntityId: number | null;
  status: string;
  createdAt: string;
  acceptedAt: string | null;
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

interface UsersResponse {
  users: UserRow[];
  permissions: RolePermissionRow[];
  invitations: InvitationRow[];
  linkableEntities: {
    instructors: Array<{ id: number; name: string; email: string | null; profileId: number | null }>;
    students: Array<{ id: number; name: string; email: string | null; level: string; profileId: number | null }>;
    guardians: Array<{ id: number; name: string; email: string | null; profileId: number | null }>;
  };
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

const INVITATION_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente de ingreso',
  accepted: 'Aceptada',
  revoked: 'Revocada',
};

export const UsersPage: React.FC = () => {
  const { me, refreshMe } = useAuth();
  const queryClient = useQueryClient();
  const isOwner = me?.role === 'owner';

  const [tab, setTab] = useState<'users' | 'invitations' | 'permissions'>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [permRoleFilter, setPermRoleFilter] = useState<'admin' | 'instructor' | 'student' | 'guardian'>('instructor');
  const [feedback, setFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [registerOpen, setRegisterOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'register' | 'invite'>('register');
  const [registerForm, setRegisterForm] = useState({
    email: '',
    fullName: '',
    phone: '',
    role: 'student' as 'admin' | 'instructor' | 'student' | 'guardian',
    avatarUrl: '',
    linkedEntityId: '',
  });

  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [editProfileForm, setEditProfileForm] = useState({
    fullName: '',
    phone: '',
    avatarUrl: '',
  });

  const [linkingUser, setLinkingUser] = useState<UserRow | null>(null);
  const [linkForm, setLinkForm] = useState({
    instructorId: '',
    guardianId: '',
    studentIds: [] as number[],
  });

  const [revokeInvTarget, setRevokeInvTarget] = useState<InvitationRow | null>(null);

  const { data, isLoading, isError, error } = useQuery<UsersResponse>({
    queryKey: ['settings-users'],
    queryFn: () => apiRequest<UsersResponse>('/api/settings/users'),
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
      setFeedback({ msg: 'Acceso y rol del usuario actualizados.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const registerOrInviteMutation = useMutation({
    mutationFn: () => {
      const entityType =
        registerForm.role === 'instructor' ||
        registerForm.role === 'student' ||
        registerForm.role === 'guardian'
          ? registerForm.role
          : null;

      if (modalMode === 'register') {
        return apiRequest('/api/settings/users', {
          method: 'POST',
          body: JSON.stringify({
            email: registerForm.email.trim(),
            fullName: registerForm.fullName.trim(),
            phone: registerForm.phone.trim() || null,
            avatarUrl: registerForm.avatarUrl.trim() || null,
            role: registerForm.role,
            linkedEntityType: registerForm.linkedEntityId && entityType ? entityType : null,
            linkedEntityId: registerForm.linkedEntityId ? Number(registerForm.linkedEntityId) : null,
          }),
        });
      }

      return apiRequest('/api/settings/users/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: registerForm.email.trim(),
          fullName: registerForm.fullName.trim() || null,
          role: registerForm.role,
          linkedEntityType: registerForm.linkedEntityId && entityType ? entityType : null,
          linkedEntityId: registerForm.linkedEntityId ? Number(registerForm.linkedEntityId) : null,
        }),
      });
    },
    onSuccess: () => {
      const wasRegister = modalMode === 'register';
      setRegisterOpen(false);
      setRegisterForm({
        email: '',
        fullName: '',
        phone: '',
        role: 'student',
        avatarUrl: '',
        linkedEntityId: '',
      });
      setFeedback({
        msg: wasRegister
          ? 'Usuario registrado en el directorio con su rol y fotografía. Cuando ingrese con Google conservará este perfil.'
          : 'Invitación registrada. Al iniciar sesión con Google con ese correo se aplicarán su rol y ficha.',
        type: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
      setTab(wasRegister ? 'users' : 'invitations');
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const editProfileMutation = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error('Usuario no seleccionado.');
      return apiRequest(`/api/settings/users/${editingUser.membershipId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editProfileForm.fullName.trim(),
          phone: editProfileForm.phone.trim() || null,
          avatarUrl: editProfileForm.avatarUrl.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      const updatedSelf = editingUser?.profileId === me?.profile.id;
      setEditingUser(null);
      setFeedback({ msg: 'Perfil y fotografía del usuario actualizados.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
      if (updatedSelf) {
        queryClient.invalidateQueries({ queryKey: ['me'] });
        refreshMe();
      }
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/settings/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRevokeInvTarget(null);
      setFeedback({ msg: 'Invitación revocada.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
    },
    onError: (err: Error) => {
      setRevokeInvTarget(null);
      setFeedback({ msg: err.message, type: 'error' });
    },
  });

  const linkMutation = useMutation({
    mutationFn: () => {
      if (!linkingUser) throw new Error('Usuario no seleccionado.');
      return apiRequest(`/api/settings/users/${linkingUser.membershipId}/link`, {
        method: 'PATCH',
        body: JSON.stringify({
          instructorId: linkForm.instructorId ? Number(linkForm.instructorId) : null,
          guardianId: linkForm.guardianId ? Number(linkForm.guardianId) : null,
          studentIds: linkForm.studentIds,
        }),
      });
    },
    onSuccess: () => {
      setLinkingUser(null);
      setFeedback({ msg: 'Vinculación de fichas actualizada.', type: 'success' });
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
      setFeedback({ msg: 'Permiso de rol actualizado.', type: 'success' });
      queryClient.invalidateQueries({ queryKey: ['settings-users'] });
    },
    onError: (err: Error) => setFeedback({ msg: err.message, type: 'error' }),
  });

  const users = data?.users || [];
  const invitations = data?.invitations || [];
  const linkable = data?.linkableEntities;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.phone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const activeUsersCount = users.filter((u) => u.status === 'active').length;
  const pendingInvitesCount = invitations.filter((i) => i.status === 'pending').length;
  const unlinkedScopedCount = users.filter(
    (u) =>
      (u.role === 'instructor' && !u.linkedInstructor) ||
      (u.role === 'guardian' && !u.linkedGuardian) ||
      (u.role === 'student' && u.linkedStudents.length === 0)
  ).length;

  const describeLinkedSummary = (u: UserRow): { text: string; needsAttention: boolean } => {
    const parts: string[] = [];
    if (u.linkedInstructor) parts.push(`Instructor: ${u.linkedInstructor.name}`);
    if (u.linkedGuardian) parts.push(`Acudiente: ${u.linkedGuardian.name}`);
    if (u.linkedStudents.length > 0) {
      parts.push(`Estudiante: ${u.linkedStudents.map((s) => s.name).join(', ')}`);
    }
    if (parts.length > 0) {
      return { text: parts.join(' · '), needsAttention: false };
    }
    if (u.role === 'owner' || u.role === 'admin') {
      return { text: 'Acceso administrativo global', needsAttention: false };
    }
    return { text: 'Pendiente de vincular ficha', needsAttention: true };
  };

  const describeInvitedEntity = (inv: InvitationRow): string => {
    if (!inv.linkedEntityType || !inv.linkedEntityId || !linkable) return 'Sin pre-vinculación';
    if (inv.linkedEntityType === 'instructor') {
      const f = linkable.instructors.find((i) => i.id === inv.linkedEntityId);
      return f ? `Instructor: ${f.name}` : `Instructor #${inv.linkedEntityId}`;
    }
    if (inv.linkedEntityType === 'guardian') {
      const f = linkable.guardians.find((g) => g.id === inv.linkedEntityId);
      return f ? `Acudiente: ${f.name}` : `Acudiente #${inv.linkedEntityId}`;
    }
    if (inv.linkedEntityType === 'student') {
      const f = linkable.students.find((s) => s.id === inv.linkedEntityId);
      return f ? `Estudiante: ${f.name}` : `Estudiante #${inv.linkedEntityId}`;
    }
    return 'Sin pre-vinculación';
  };

  const openLinkModal = (u: UserRow) => {
    setLinkingUser(u);
    setLinkForm({
      instructorId: u.linkedInstructor ? String(u.linkedInstructor.id) : '',
      guardianId: u.linkedGuardian ? String(u.linkedGuardian.id) : '',
      studentIds: u.linkedStudents.map((s) => s.id),
    });
  };

  const openEditProfileModal = (u: UserRow) => {
    setEditingUser(u);
    setEditProfileForm({
      fullName: u.fullName,
      phone: u.phone || '',
      avatarUrl: u.avatarUrl || '',
    });
  };

  const canSubmitRegisterOrInvite =
    registerForm.email.includes('@') &&
    (modalMode === 'invite' || registerForm.fullName.trim().length >= 2) &&
    !registerOrInviteMutation.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios, Roles y Accesos"
        subtitle="Registra o pre-autoriza cuentas con foto desde el dispositivo, asigna roles institucionales, vincula fichas y controla permisos por módulo."
        action={
          <button
            type="button"
            onClick={() => {
              setModalMode('register');
              setRegisterForm({
                email: '',
                fullName: '',
                phone: '',
                role: 'student',
                avatarUrl: '',
                linkedEntityId: '',
              });
              setRegisterOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors whitespace-nowrap shadow-xs"
          >
            <UserPlus className="w-4 h-4 text-[#D4B46A]" />
            <span>Registrar usuario</span>
          </button>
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
        <FeedbackBanner
          message={(error as Error)?.message || 'No se pudo cargar el directorio de usuarios.'}
          type="error"
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCell label="Usuarios registrados" value={users.length} />
        <StatCell label="Cuentas activas" value={activeUsersCount} tone="accent" />
        <StatCell label="Invitaciones pendientes" value={pendingInvitesCount} />
        <StatCell
          label="Cuentas sin ficha vinculada"
          value={unlinkedScopedCount}
          tone={unlinkedScopedCount > 0 ? 'alert' : 'default'}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-nowrap overflow-x-auto max-w-full equus-scrollbar-none gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/80 w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
            tab === 'users'
              ? 'bg-[#173C32] text-[#FAF8F3] shadow-xs'
              : 'text-[#465850] hover:text-[#102B25]'
          }`}
        >
          Directorio ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('invitations')}
          className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
            tab === 'invitations'
              ? 'bg-[#173C32] text-[#FAF8F3] shadow-xs'
              : 'text-[#465850] hover:text-[#102B25]'
          }`}
        >
          Invitaciones ({pendingInvitesCount} pendientes)
        </button>
        <button
          type="button"
          onClick={() => setTab('permissions')}
          className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
            tab === 'permissions'
              ? 'bg-[#173C32] text-[#FAF8F3] shadow-xs'
              : 'text-[#465850] hover:text-[#102B25]'
          }`}
        >
          Matriz de permisos
        </button>
      </div>

      {isLoading ? (
        <SkeletonRows rows={6} />
      ) : tab === 'users' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#465850] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, correo o teléfono..."
                className="w-full min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white pl-9 pr-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
              />
            </div>
            <div className="grid grid-cols-2 sm:flex gap-2.5 sm:gap-3">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="">Todos los roles</option>
                <option value="owner">Propietario</option>
                <option value="admin">Administrador</option>
                <option value="instructor">Instructor</option>
                <option value="student">Estudiante</option>
                <option value="guardian">Acudiente</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] focus:outline-none focus:border-[#173C32]"
              >
                <option value="">Todos los estados</option>
                <option value="active">Activos</option>
                <option value="suspended">Suspendidos</option>
              </select>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <EmptyState
              title="Sin usuarios coincidentes"
              description="Ajusta los filtros o registra un nuevo usuario en el directorio."
            />
          ) : (
            <SurfaceCard className="overflow-hidden">
              {/* Mobile Users Directory Cards */}
              <div className="md:hidden divide-y divide-[#173C32]/12">
                {filteredUsers.map((u) => {
                  const isSelf = u.profileId === me?.profile.id;
                  const canManageTarget =
                    !isSelf && (isOwner || (u.role !== 'owner' && u.role !== 'admin'));
                  const canEditProfile =
                    isSelf || isOwner || (u.role !== 'owner' && u.role !== 'admin');
                  const summary = describeLinkedSummary(u);

                  return (
                    <div key={u.membershipId} className="p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <ProfileMonogram
                          name={u.fullName}
                          photoUrl={u.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium text-sm text-[#102B25] truncate">
                              {u.fullName}
                              {isSelf ? ' (Tú)' : ''}
                            </p>
                            <span className="text-[11px] text-[#465850] tabular-nums shrink-0">
                              {formatDate(u.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[#465850] truncate">
                            {u.email}
                            {u.phone ? ` · ${u.phone}` : ''}
                          </p>
                          <p
                            className={`text-xs mt-1 ${
                              summary.needsAttention ? 'text-[#9E2A2B] font-medium' : 'text-[#252A28]'
                            }`}
                          >
                            {summary.text}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {canManageTarget ? (
                          <select
                            value={u.role}
                            disabled={updateRoleMutation.isPending}
                            onChange={(e) =>
                              updateRoleMutation.mutate({
                                membershipId: u.membershipId,
                                role: e.target.value,
                                status: u.status as 'active' | 'suspended',
                              })
                            }
                            className="min-h-[40px] rounded-md border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F]"
                          >
                            {isOwner && <option value="owner">Propietario</option>}
                            {isOwner && <option value="admin">Administrador</option>}
                            <option value="instructor">Instructor</option>
                            <option value="student">Estudiante</option>
                            <option value="guardian">Acudiente</option>
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-[#102B25] flex items-center">
                            {ROLE_LABELS[u.role] || u.role}
                          </span>
                        )}

                        {canManageTarget ? (
                          <select
                            value={u.status}
                            disabled={updateRoleMutation.isPending}
                            onChange={(e) =>
                              updateRoleMutation.mutate({
                                membershipId: u.membershipId,
                                role: u.role,
                                status: e.target.value as 'active' | 'suspended',
                              })
                            }
                            className="min-h-[40px] rounded-md border border-[#252A28]/25 bg-white px-2.5 py-1.5 text-xs text-[#1B221F]"
                          >
                            <option value="active">Activo</option>
                            <option value="suspended">Suspendido</option>
                          </select>
                        ) : (
                          <span
                            className={`text-xs font-semibold flex items-center justify-end ${
                              u.status === 'active' ? 'text-[#173C32]' : 'text-[#9E2A2B]'
                            }`}
                          >
                            {u.status === 'active' ? 'Activo' : 'Suspendido'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canEditProfile && (
                          <button
                            type="button"
                            onClick={() => openEditProfileModal(u)}
                            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] active:scale-[0.98]"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#7A5E26]" />
                            <span>Editar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openLinkModal(u)}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-md border border-[#173C32]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#102B25] active:scale-[0.98]"
                        >
                          <Link2 className="w-3.5 h-3.5 text-[#173C32]" />
                          <span>Vincular ficha</span>
                        </button>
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
                    <th className="py-3.5 px-5 font-semibold">Rol institucional</th>
                    <th className="py-3.5 px-5 font-semibold">Estado</th>
                    <th className="py-3.5 px-5 font-semibold">Ficha vinculada</th>
                    <th className="py-3.5 px-5 font-semibold">Ingreso</th>
                    <th className="py-3.5 px-5 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#173C32]/10">
                  {filteredUsers.map((u) => {
                    const isSelf = u.profileId === me?.profile.id;
                    const canManageTarget =
                      !isSelf && (isOwner || (u.role !== 'owner' && u.role !== 'admin'));
                    const canEditProfile =
                      isSelf || isOwner || (u.role !== 'owner' && u.role !== 'admin');
                    const summary = describeLinkedSummary(u);

                    return (
                      <tr key={u.membershipId} className="hover:bg-[#EFE9DA]/55 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <ProfileMonogram
                              name={u.fullName}
                              photoUrl={u.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-[#102B25] truncate">
                                {u.fullName}
                                {isSelf ? ' (Tú)' : ''}
                              </p>
                              <p className="text-xs text-[#465850] truncate">
                                {u.email}
                                {u.phone ? ` · ${u.phone}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-xs">
                          {canManageTarget ? (
                            <select
                              value={u.role}
                              disabled={updateRoleMutation.isPending}
                              onChange={(e) =>
                                updateRoleMutation.mutate({
                                  membershipId: u.membershipId,
                                  role: e.target.value,
                                  status: u.status as 'active' | 'suspended',
                                })
                              }
                              className="rounded border border-[#252A28]/25 bg-white px-2.5 py-1 text-xs text-[#1B221F]"
                            >
                              {isOwner && <option value="owner">Propietario</option>}
                              {isOwner && <option value="admin">Administrador</option>}
                              <option value="instructor">Instructor</option>
                              <option value="student">Estudiante</option>
                              <option value="guardian">Acudiente</option>
                            </select>
                          ) : (
                            <span className="font-medium text-[#102B25]">
                              {ROLE_LABELS[u.role] || u.role}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs">
                          {canManageTarget ? (
                            <select
                              value={u.status}
                              disabled={updateRoleMutation.isPending}
                              onChange={(e) =>
                                updateRoleMutation.mutate({
                                  membershipId: u.membershipId,
                                  role: u.role,
                                  status: e.target.value as 'active' | 'suspended',
                                })
                              }
                              className="rounded border border-[#252A28]/25 bg-white px-2.5 py-1 text-xs text-[#1B221F]"
                            >
                              <option value="active">Activo</option>
                              <option value="suspended">Suspendido</option>
                            </select>
                          ) : (
                            <span
                              className={
                                u.status === 'active'
                                  ? 'text-[#173C32] font-semibold'
                                  : 'text-[#9E2A2B] font-semibold'
                              }
                            >
                              {u.status === 'active' ? 'Activo' : 'Suspendido'}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs max-w-[260px]">
                          <p
                            className={`truncate ${
                              summary.needsAttention ? 'text-[#9E2A2B] font-medium' : 'text-[#252A28]'
                            }`}
                            title={summary.text}
                          >
                            {summary.text}
                          </p>
                        </td>
                        <td className="py-3.5 px-5 text-xs text-[#465850] tabular-nums whitespace-nowrap">
                          {formatDate(u.createdAt)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {canEditProfile && (
                              <button
                                type="button"
                                onClick={() => openEditProfileModal(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#173C32]/20 bg-white px-2.5 py-1 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] hover:border-[#173C32] whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#7A5E26]" />
                                <span>Editar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openLinkModal(u)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#173C32]/20 bg-white px-2.5 py-1 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] hover:border-[#173C32] whitespace-nowrap"
                            >
                              <Link2 className="w-3.5 h-3.5 text-[#173C32]" />
                              <span>Vincular ficha</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </SurfaceCard>
          )}
        </div>
      ) : tab === 'invitations' ? (
        <SurfaceCard className="overflow-hidden">
          {invitations.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <MailPlus className="w-6 h-6 text-[#7A5E26] mx-auto" />
              <p className="text-sm font-medium text-[#102B25]">Sin invitaciones registradas</p>
              <p className="text-xs text-[#465850]">
                Pre-autoriza correos de instructores, acudientes, estudiantes o administradores para
                que ingresen directamente con su rol y ficha asignados.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Invitations Cards */}
              <div className="md:hidden divide-y divide-[#173C32]/12">
                {invitations.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-[#102B25] truncate">{inv.email}</p>
                        {inv.fullName && <p className="text-[#252A28] mt-0.5">{inv.fullName}</p>}
                      </div>
                      <span
                        className={`shrink-0 ${
                          inv.status === 'accepted'
                            ? 'text-[#173C32] font-semibold'
                            : inv.status === 'revoked'
                            ? 'text-[#465850]'
                            : 'text-[#7A5E26] font-semibold'
                        }`}
                      >
                        {INVITATION_STATUS_LABELS[inv.status] || inv.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#465850]">
                      <span>
                        {ROLE_LABELS[inv.role] || inv.role} · {describeInvitedEntity(inv)}
                      </span>
                      <span className="tabular-nums">{formatDate(inv.createdAt)}</span>
                    </div>

                    {inv.status === 'pending' && (isOwner || inv.role !== 'admin') && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setRevokeInvTarget(inv)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-md border border-[#9E2A2B]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#9E2A2B] active:scale-[0.98]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Revocar invitación</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Invitations Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#173C32]/15 bg-[#EFE9DA]/45 text-xs text-[#465850]">
                      <th className="py-3.5 px-5 font-semibold">Correo invitado</th>
                      <th className="py-3.5 px-5 font-semibold">Nombre</th>
                      <th className="py-3.5 px-5 font-semibold">Rol asignado</th>
                      <th className="py-3.5 px-5 font-semibold">Ficha pre-vinculada</th>
                      <th className="py-3.5 px-5 font-semibold">Estado</th>
                      <th className="py-3.5 px-5 font-semibold">Fecha</th>
                      <th className="py-3.5 px-5 font-semibold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#173C32]/10">
                    {invitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[#EFE9DA]/55">
                        <td className="py-3.5 px-5 font-medium text-[#102B25]">{inv.email}</td>
                        <td className="py-3.5 px-5 text-xs text-[#252A28]">{inv.fullName || '—'}</td>
                        <td className="py-3.5 px-5 text-xs text-[#252A28]">
                          {ROLE_LABELS[inv.role] || inv.role}
                        </td>
                        <td className="py-3.5 px-5 text-xs text-[#465850]">
                          {describeInvitedEntity(inv)}
                        </td>
                        <td className="py-3.5 px-5 text-xs">
                          <span
                            className={
                              inv.status === 'accepted'
                                ? 'text-[#173C32] font-semibold'
                                : inv.status === 'revoked'
                                ? 'text-[#465850]'
                                : 'text-[#7A5E26] font-semibold'
                            }
                          >
                            {INVITATION_STATUS_LABELS[inv.status] || inv.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-xs text-[#465850] tabular-nums whitespace-nowrap">
                          {formatDate(inv.createdAt)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          {inv.status === 'pending' && (isOwner || inv.role !== 'admin') ? (
                            <button
                              type="button"
                              onClick={() => setRevokeInvTarget(inv)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#9E2A2B] hover:underline whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Revocar</span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#465850]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </SurfaceCard>
      ) : (
        <SurfaceCard className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#173C32]/15 pb-3">
            <div className="flex items-start gap-2.5">
              <Shield className="w-4 h-4 text-[#7A5E26] mt-1 shrink-0" />
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#102B25]">
                  Matriz de permisos por rol
                </h2>
                <p className="text-xs text-[#465850]">
                  {isOwner
                    ? 'Configura qué puede consultar, crear, editar, eliminar o exportar cada rol.'
                    : 'Solo el Propietario puede modificar los permisos de la matriz.'}
                </p>
              </div>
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
                <tr className="border-b border-[#173C32]/15 text-[#465850]">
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
                  const row = (data?.permissions || []).find(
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
      )}

      {/* Registrar o Invitar Usuario Modal */}
      <EquusModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Registrar o invitar usuario"
        subtitle="Crea un perfil inmediato con fotografía desde tu dispositivo o envía una pre-autorización."
      >
        <div className="space-y-4">
          <div className="flex gap-1 p-1 rounded-md border border-[#173C32]/15 bg-[#EFE9DA]/70">
            <button
              type="button"
              onClick={() => setModalMode('register')}
              className={`flex-1 min-h-[40px] sm:min-h-0 py-2 sm:py-1.5 px-2 text-xs font-medium rounded transition-colors ${
                modalMode === 'register'
                  ? 'bg-[#173C32] text-[#FAF8F3]'
                  : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Registro completo
            </button>
            <button
              type="button"
              onClick={() => setModalMode('invite')}
              className={`flex-1 min-h-[40px] sm:min-h-0 py-2 sm:py-1.5 px-2 text-xs font-medium rounded transition-colors ${
                modalMode === 'invite'
                  ? 'bg-[#173C32] text-[#FAF8F3]'
                  : 'text-[#465850] hover:text-[#102B25]'
              }`}
            >
              Pre-autorizar correo
            </button>
          </div>

          {modalMode === 'register' && (
            <PhotoUploadField
              value={registerForm.avatarUrl}
              onChange={(val) => setRegisterForm({ ...registerForm, avatarUrl: val })}
              nameForPreview={registerForm.fullName || registerForm.email || 'Usuario'}
              label="Fotografía del usuario (desde dispositivo)"
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={modalMode === 'invite' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Nombre completo {modalMode === 'register' ? '*' : '(opcional)'}
              </label>
              <input
                value={registerForm.fullName}
                onChange={(e) => setRegisterForm({ ...registerForm, fullName: e.target.value })}
                placeholder="Ej. Laura Restrepo"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
              />
            </div>
            {modalMode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[#465850] mb-1">
                  Teléfono (opcional)
                </label>
                <input
                  value={registerForm.phone}
                  onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                  placeholder="+57 300 000 0000"
                  className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Correo electrónico de Google *
              </label>
              <input
                type="email"
                value={registerForm.email}
                onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                placeholder="usuario@correo.com"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Rol institucional *
              </label>
              <select
                value={registerForm.role}
                onChange={(e) =>
                  setRegisterForm({
                    ...registerForm,
                    role: e.target.value as 'admin' | 'instructor' | 'student' | 'guardian',
                    linkedEntityId: '',
                  })
                }
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                {isOwner && <option value="admin">Administrador</option>}
                <option value="instructor">Instructor</option>
                <option value="student">Estudiante</option>
                <option value="guardian">Acudiente</option>
              </select>
            </div>
          </div>

          {registerForm.role !== 'admin' && linkable && (
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Vincular a ficha existente (opcional)
              </label>
              <select
                value={registerForm.linkedEntityId}
                onChange={(e) =>
                  setRegisterForm({ ...registerForm, linkedEntityId: e.target.value })
                }
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="">Vincular más adelante</option>
                {registerForm.role === 'instructor' &&
                  linkable.instructors.map((inst) => (
                    <option key={inst.id} value={inst.id} disabled={Boolean(inst.profileId)}>
                      {inst.name} {inst.profileId ? '(ya tiene cuenta vinculada)' : ''}
                    </option>
                  ))}
                {registerForm.role === 'student' &&
                  linkable.students.map((stu) => (
                    <option key={stu.id} value={stu.id} disabled={Boolean(stu.profileId)}>
                      {stu.name} ({stu.level}) {stu.profileId ? '(ya vinculado)' : ''}
                    </option>
                  ))}
                {registerForm.role === 'guardian' &&
                  linkable.guardians.map((g) => (
                    <option key={g.id} value={g.id} disabled={Boolean(g.profileId)}>
                      {g.name} {g.profileId ? '(ya vinculado)' : ''}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <p className="text-[11px] text-[#465850] leading-relaxed">
            {modalMode === 'register'
              ? 'El usuario queda activo en el directorio inmediatamente. Al iniciar sesión con Google usando ese mismo correo heredará este rol, su fotografía y su ficha.'
              : 'Cuando la persona inicie sesión con Google usando este correo electrónico, recibirá automáticamente el rol y la ficha configurada.'}
          </p>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRegisterOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canSubmitRegisterOrInvite}
              onClick={() => registerOrInviteMutation.mutate()}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
            >
              {registerOrInviteMutation.isPending
                ? 'Guardando...'
                : modalMode === 'register'
                  ? 'Registrar usuario'
                  : 'Registrar invitación'}
            </button>
          </div>
        </div>
      </EquusModal>

      {/* Editar Perfil y Fotografía Modal */}
      <EquusModal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={editingUser ? `Editar usuario — ${editingUser.fullName}` : 'Editar usuario'}
      >
        {editingUser && (
          <div className="space-y-4">
            <PhotoUploadField
              value={editProfileForm.avatarUrl}
              onChange={(val) => setEditProfileForm({ ...editProfileForm, avatarUrl: val })}
              nameForPreview={editProfileForm.fullName || editingUser.email}
              label="Fotografía del usuario"
            />
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Nombre completo *
              </label>
              <input
                value={editProfileForm.fullName}
                onChange={(e) => setEditProfileForm({ ...editProfileForm, fullName: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">Teléfono</label>
              <input
                value={editProfileForm.phone}
                onChange={(e) => setEditProfileForm({ ...editProfileForm, phone: e.target.value })}
                placeholder="+57 300 000 0000"
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F] placeholder:text-[#55665E]"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={editProfileForm.fullName.trim().length < 2 || editProfileMutation.isPending}
                onClick={() => editProfileMutation.mutate()}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50"
              >
                {editProfileMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        )}
      </EquusModal>

      {/* Vincular Ficha Modal */}
      <EquusModal
        open={Boolean(linkingUser)}
        onClose={() => setLinkingUser(null)}
        title={linkingUser ? `Vincular fichas — ${linkingUser.fullName}` : 'Vincular fichas'}
      >
        {linkingUser && linkable && (
          <div className="space-y-4">
            <p className="text-xs text-[#465850]">
              Rol actual:{' '}
              <strong className="text-[#102B25]">{ROLE_LABELS[linkingUser.role] || linkingUser.role}</strong> ·{' '}
              {linkingUser.email}
            </p>

            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Ficha de Instructor (para vista de instructor)
              </label>
              <select
                value={linkForm.instructorId}
                onChange={(e) => setLinkForm({ ...linkForm, instructorId: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="">Sin ficha de instructor</option>
                {linkable.instructors.map((inst) => (
                  <option
                    key={inst.id}
                    value={inst.id}
                    disabled={Boolean(inst.profileId && inst.profileId !== linkingUser.profileId)}
                  >
                    {inst.name}{' '}
                    {inst.profileId && inst.profileId !== linkingUser.profileId
                      ? '(vinculado a otra cuenta)'
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Ficha de Acudiente (para portal de acudiente)
              </label>
              <select
                value={linkForm.guardianId}
                onChange={(e) => setLinkForm({ ...linkForm, guardianId: e.target.value })}
                className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-sm text-[#1B221F]"
              >
                <option value="">Sin ficha de acudiente</option>
                {linkable.guardians.map((g) => (
                  <option
                    key={g.id}
                    value={g.id}
                    disabled={Boolean(g.profileId && g.profileId !== linkingUser.profileId)}
                  >
                    {g.name}{' '}
                    {g.profileId && g.profileId !== linkingUser.profileId
                      ? '(vinculado a otra cuenta)'
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#465850] mb-1">
                Ficha(s) de Estudiante (para portal del jinete)
              </label>
              <div className="max-h-44 overflow-y-auto rounded-md border border-[#252A28]/25 bg-white divide-y divide-[#173C32]/10">
                {linkable.students.length === 0 ? (
                  <p className="p-3 text-xs text-[#465850]">No hay estudiantes registrados.</p>
                ) : (
                  linkable.students.map((stu) => {
                    const checked = linkForm.studentIds.includes(stu.id);
                    const takenByOther = Boolean(
                      stu.profileId && stu.profileId !== linkingUser.profileId
                    );
                    return (
                      <label
                        key={stu.id}
                        className={`flex items-center justify-between px-3 py-2.5 min-h-[44px] text-xs ${
                          takenByOther ? 'opacity-50' : 'cursor-pointer hover:bg-[#EFE9DA]/60'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={takenByOther}
                            onChange={(e) => {
                              setLinkForm((prev) => ({
                                ...prev,
                                studentIds: e.target.checked
                                  ? [...prev.studentIds, stu.id]
                                  : prev.studentIds.filter((id) => id !== stu.id),
                              }));
                            }}
                            className="h-4 w-4 accent-[#173C32]"
                          />
                          <span className="font-medium text-[#102B25]">{stu.name}</span>
                        </span>
                        <span className="text-[#465850]">
                          {takenByOther ? 'Otra cuenta' : stu.level}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLinkingUser(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm rounded-md border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={linkMutation.isPending}
                onClick={() => linkMutation.mutate()}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-md bg-[#173C32] text-[#FAF8F3] hover:bg-[#102B25] disabled:opacity-50 whitespace-nowrap"
              >
                {linkMutation.isPending ? 'Guardando...' : 'Guardar vinculación'}
              </button>
            </div>
          </div>
        )}
      </EquusModal>

      <ConfirmDialog
        open={Boolean(revokeInvTarget)}
        title="Revocar invitación"
        description={
          revokeInvTarget
            ? `¿Revocar la invitación pendiente para ${revokeInvTarget.email}?`
            : ''
        }
        confirmLabel="Sí, revocar"
        danger
        loading={revokeInviteMutation.isPending}
        onClose={() => setRevokeInvTarget(null)}
        onConfirm={() => {
          if (revokeInvTarget) revokeInviteMutation.mutate(revokeInvTarget.id);
        }}
      />
    </div>
  );
};
