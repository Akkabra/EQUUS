import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  CreditCard,
  DatabaseBackup,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  Shield,
  Users,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth, type EquusRole } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { ROLE_LABELS, formatDateTime } from '../lib/formatters.ts';
import { runAutoBackupIfDue } from '../lib/firestoreBackups.ts';
import {
  sanitizeActionUrl,
  subscribeForegroundFcm,
  syncExistingFcmTokenIfGranted,
  type ForegroundPushMessage,
} from '../lib/fcm.ts';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton.tsx';
import { ProfileMonogram } from './UI.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: EquusRole[];
  group: 'Operación' | 'Escuela' | 'Administración';
}

const NAV_GROUPS: Array<'Operación' | 'Escuela' | 'Administración'> = [
  'Operación',
  'Escuela',
  'Administración',
];

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Panel', icon: LayoutDashboard, roles: ['owner', 'admin', 'instructor', 'student', 'guardian'], group: 'Operación' },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays, roles: ['owner', 'admin', 'instructor', 'student', 'guardian'], group: 'Operación' },
  { to: '/asistencia', label: 'Asistencia', icon: CheckSquare, roles: ['owner', 'admin', 'instructor'], group: 'Operación' },
  { to: '/estudiantes', label: 'Estudiantes', icon: Users, roles: ['owner', 'admin', 'instructor', 'student', 'guardian'], group: 'Escuela' },
  { to: '/acudientes', label: 'Acudientes', icon: UserCheck, roles: ['owner', 'admin', 'guardian'], group: 'Escuela' },
  { to: '/caballos', label: 'Caballos', icon: Shield, roles: ['owner', 'admin', 'instructor'], group: 'Escuela' },
  { to: '/instructores', label: 'Instructores', icon: UserCheck, roles: ['owner', 'admin', 'instructor'], group: 'Escuela' },
  { to: '/paquetes', label: 'Planes y Paquetes', icon: Package, roles: ['owner', 'admin', 'student', 'guardian'], group: 'Administración' },
  { to: '/pagos', label: 'Pagos', icon: CreditCard, roles: ['owner', 'admin', 'student', 'guardian'], group: 'Administración' },
  { to: '/evaluaciones', label: 'Evaluaciones', icon: Award, roles: ['owner', 'admin', 'instructor', 'student', 'guardian'], group: 'Administración' },
  { to: '/reportes', label: 'Reportes', icon: BarChart3, roles: ['owner', 'admin'], group: 'Administración' },
  { to: '/usuarios', label: 'Usuarios', icon: UserCog, roles: ['owner', 'admin'], group: 'Administración' },
  { to: '/respaldos', label: 'Respaldos', icon: DatabaseBackup, roles: ['owner', 'admin'], group: 'Administración' },
  { to: '/configuracion', label: 'Configuración', icon: Settings, roles: ['owner', 'admin', 'instructor', 'student', 'guardian'], group: 'Administración' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { me, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [livePushToast, setLivePushToast] = useState<ForegroundPushMessage | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const role = me?.role || 'student';
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    setSearchOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        searchRef.current &&
        !searchRef.current.contains(target) &&
        (!mobileSearchRef.current || !mobileSearchRef.current.contains(target))
      ) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const { data: pushStatus } = useQuery<{
    vapidConfigured: boolean;
    vapidPublicKey: string | null;
    fcmWebConfig: {
      apiKey: string;
      projectId: string;
      messagingSenderId: string;
      appId: string;
    } | null;
    activeDevicesCount: number;
    pushEnabled: boolean;
  }>({
    queryKey: ['push-status'],
    queryFn: () => apiRequest('/api/push/status'),
    enabled: Boolean(me?.profile.id),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!me?.profile.id || !pushStatus?.pushEnabled) return;
    void syncExistingFcmTokenIfGranted(pushStatus.vapidPublicKey, pushStatus.fcmWebConfig);
  }, [
    me?.profile.id,
    pushStatus?.pushEnabled,
    pushStatus?.vapidPublicKey,
    pushStatus?.fcmWebConfig,
  ]);

  useEffect(() => {
    if (!me?.school.id || (role !== 'owner' && role !== 'admin')) return;
    let cancelled = false;
    void runAutoBackupIfDue({
      schoolId: me.school.id,
      schoolName: me.school.name,
      userName: me.profile.fullName,
    }).then((result) => {
      if (!cancelled && result.ran) {
        queryClient.invalidateQueries({ queryKey: ['cloud-backups', me.school.id] });
        queryClient.invalidateQueries({ queryKey: ['cloud-backup-config', me.school.id] });
        queryClient.invalidateQueries({ queryKey: ['backups-audit'] });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [me?.school.id, me?.school.name, me?.profile.fullName, role, queryClient]);

  useEffect(() => {
    if (!me?.profile.id) return;
    let dismissTimer: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = subscribeForegroundFcm((msg) => {
      setLivePushToast(msg);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['lessons'] });
      queryClient.invalidateQueries({ queryKey: ['evaluations'] });

      if (dismissTimer) clearTimeout(dismissTimer);
      dismissTimer = setTimeout(() => {
        setLivePushToast(null);
      }, 8000);
    }, pushStatus?.fcmWebConfig);

    return () => {
      if (dismissTimer) clearTimeout(dismissTimer);
      unsubscribe();
    };
  }, [me?.profile.id, pushStatus?.fcmWebConfig, queryClient]);

  const { data: searchData } = useQuery<{
    results: Array<{ type: string; id: number; title: string; subtitle: string; href: string }>;
  }>({
    queryKey: ['global-search', searchQuery],
    queryFn: () => apiRequest(`/api/search?q=${encodeURIComponent(searchQuery)}`),
    enabled: searchQuery.trim().length >= 2,
  });

  const { data: notifData } = useQuery<{
    notifications: Array<{
      id: number;
      title: string;
      message: string;
      category: string;
      isRead: boolean;
      createdAt: string;
      actionUrl: string | null;
    }>;
  }>({
    queryKey: ['notifications'],
    queryFn: () => apiRequest('/api/notifications'),
    enabled: notifOpen,
  });

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const handleNotificationClick = async (notification: {
    id: number;
    isRead: boolean;
    actionUrl: string | null;
  }) => {
    if (!notification.isRead) {
      try {
        await apiRequest(`/api/notifications/${notification.id}/read`, { method: 'PATCH' });
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['me'] });
      } catch {
        // Ignore non-blocking read error before navigation
      }
    }
    setNotifOpen(false);
    if (notification.actionUrl) {
      navigate(sanitizeActionUrl(notification.actionUrl));
    }
  };

  // Bottom thumb-zone tabs for mobile (max 4 primary destinations + drawer trigger)
  const mobileBottomTabs = visibleNav.slice(0, 4);

  return (
    <div className="min-h-screen bg-[#F4F0E6] text-[#252A28] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#102B25] text-[#FAF8F3] border-r border-[#173C32]">
        <div className="px-6 py-5 border-b border-[#FAF8F3]/15 flex items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-[#173C32] border border-[#B89A5A]/50 p-1.5 flex items-center justify-center shrink-0">
            <img
              src="/equus-isotipo-ivory.png"
              alt="EQUUS"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-lg font-semibold tracking-wide text-[#FAF8F3] leading-none">
              EQUUS
            </p>
            <p className="mt-1 text-[11px] text-[#E8D49E]/85 truncate">
              {me?.school.name || 'Gestión ecuestre'}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Navegación principal">
          {NAV_GROUPS.map((groupName) => {
            const items = visibleNav.filter((item) => item.group === groupName);
            if (items.length === 0) return null;
            return (
              <div key={groupName} className="space-y-1">
                <p className="px-3.5 text-[11px] font-medium text-[#D4B46A] tracking-wide">
                  {groupName}
                </p>
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3.5 py-2 rounded-lg text-[13.5px] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap ${
                          isActive
                            ? 'bg-[#173C32] text-[#FAF8F3] font-medium border border-[#B89A5A]/45 shadow-2xs'
                            : 'text-[#FAF8F3]/80 hover:text-[#FAF8F3] hover:bg-[#173C32]/55 hover:translate-x-0.5'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0 text-[#D4B46A]" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#FAF8F3]/15 space-y-3">
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center gap-3">
            <Link
              to="/mi-perfil"
              title="Mi perfil y acceso"
              className="flex items-center gap-3 min-w-0 flex-1 rounded-md p-1 -m-1 hover:bg-[#173C32]/60 transition-colors"
            >
              <ProfileMonogram
                name={me?.profile.fullName || 'Usuario'}
                photoUrl={me?.profile.avatarUrl}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#FAF8F3] truncate">
                  {me?.profile.fullName}
                </p>
                <p className="text-[11px] text-[#D4B46A] truncate">
                  {ROLE_LABELS[role] || role}
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={logout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="p-2 rounded-md text-[#FAF8F3]/75 hover:text-[#FAF8F3] hover:bg-[#173C32] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 pt-safe bg-[#FAF8F3]/95 backdrop-blur-md border-b border-[#173C32]/15">
          <div className="h-14 sm:h-16 px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-1.5 md:hidden min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-lg text-[#102B25] hover:bg-[#EFE9DA]/60 active:scale-95 transition-all"
                aria-label="Abrir menú"
              >
                <Menu className="w-5 h-5" />
              </button>
              <Link to="/" className="flex items-center gap-2 min-w-0">
                <span className="font-serif text-lg font-semibold text-[#102B25] whitespace-nowrap tracking-wide">
                  EQUUS
                </span>
              </Link>
            </div>

            {/* Global Search (Tablet/Desktop) */}
            <div ref={searchRef} className="relative flex-1 max-w-md hidden sm:block">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#465850] absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Buscar estudiantes, caballos, instructores..."
                  className="w-full rounded-md border border-[#252A28]/20 bg-white pl-9 pr-3 py-1.5 text-sm text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32] focus:ring-2 focus:ring-[#173C32]/15"
                />
              </div>
              {searchOpen && searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-lg border border-[#173C32]/20 bg-[#FAF8F3] shadow-lg z-40 divide-y divide-[#173C32]/10 max-h-80 overflow-y-auto equus-dropdown-enter">
                  {searchData?.results && searchData.results.length > 0 ? (
                    searchData.results.map((r) => (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(r.href);
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-[#EFE9DA] transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#102B25] truncate">{r.title}</p>
                          <p className="text-xs text-[#465850] truncate">{r.subtitle}</p>
                        </div>
                        <span className="text-xs font-medium text-[#7A5E26] shrink-0">{r.type}</span>
                      </button>
                    ))
                  ) : (
                    <p className="px-4 py-3 text-xs text-[#465850]">Sin coincidencias para "{searchQuery}".</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-3 ml-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-label="Buscar en EQUUS"
                aria-expanded={mobileSearchOpen}
                className={`sm:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border transition-all duration-150 active:scale-95 ${
                  mobileSearchOpen
                    ? 'border-[#173C32] bg-[#173C32] text-[#FAF8F3]'
                    : 'border-[#173C32]/20 bg-white text-[#102B25] hover:border-[#173C32]'
                }`}
              >
                {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>

              <PWAInstallButton variant="header" />

              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setMobileSearchOpen(false);
                  }}
                  aria-label="Notificaciones"
                  className="relative min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-lg border border-[#173C32]/20 bg-white text-[#252A28] hover:border-[#173C32] hover:bg-[#EFE9DA]/50 transition-all duration-150 active:scale-95"
                >
                  <Bell className="w-4 h-4 text-[#102B25]" />
                  {(me?.unreadNotifications ?? 0) > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#173C32] text-[#FAF8F3] text-[10px] font-medium flex items-center justify-center tabular-nums">
                      {me?.unreadNotifications}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[calc(3.75rem+env(safe-area-inset-top,0px))] sm:top-auto sm:mt-2 sm:w-96 rounded-xl border border-[#173C32]/20 bg-[#FAF8F3] shadow-xl z-40 equus-dropdown-enter overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#173C32]/14 flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#102B25]">Notificaciones</span>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-[#173C32] hover:text-[#102B25] underline-offset-2 hover:underline"
                    >
                      Marcar leídas
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#173C32]/10">
                    {notifData?.notifications && notifData.notifications.length > 0 ? (
                      notifData.notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleNotificationClick(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-[#EFE9DA]/60 transition-colors ${
                            n.isRead ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[#102B25]">{n.title}</p>
                            {!n.isRead && (
                              <span className="text-[10px] font-medium text-[#7A5E26] shrink-0">
                                Nueva
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#252A28] mt-0.5 leading-relaxed">{n.message}</p>
                          <p className="text-[11px] text-[#465850] mt-1">{formatDateTime(n.createdAt)}</p>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-xs text-center text-[#465850]">
                        No hay notificaciones pendientes.
                      </p>
                    )}
                  </div>
                  <div className="px-4 py-2.5 border-t border-[#173C32]/14 bg-[#EFE9DA]/40 flex items-center justify-between">
                    <span className="text-[11px] text-[#465850]">
                      {(pushStatus?.activeDevicesCount ?? 0) > 0
                        ? 'Avisos push activos'
                        : 'Push no activado en este equipo'}
                    </span>
                    <Link
                      to="/mi-perfil"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] font-semibold text-[#173C32] hover:text-[#102B25]"
                    >
                      Configurar →
                    </Link>
                  </div>
                  </div>
                )}
              </div>

            <Link
              to="/mi-perfil"
              title="Mi perfil"
              className="hidden md:flex items-center gap-2.5 pl-2 border-l border-[#173C32]/15 hover:opacity-85 transition-opacity"
            >
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-[#102B25] truncate max-w-[140px]">
                  {me?.profile.fullName}
                </p>
                <p className="text-[11px] text-[#465850] whitespace-nowrap">
                  {ROLE_LABELS[role] || role}
                </p>
              </div>
              <ProfileMonogram
                name={me?.profile.fullName || 'Usuario'}
                photoUrl={me?.profile.avatarUrl}
                size="sm"
              />
            </Link>
          </div>
          </div>

          {/* Mobile Expandable Search Panel */}
          {mobileSearchOpen && (
            <div
              ref={mobileSearchRef}
              className="sm:hidden px-3 pb-3 pt-1 border-t border-[#173C32]/10 bg-[#FAF8F3] equus-dropdown-enter"
            >
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#465850] absolute left-3 pointer-events-none" />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Buscar estudiantes, caballos, instructores..."
                  className="w-full min-h-[44px] rounded-lg border border-[#252A28]/20 bg-white pl-9 pr-3 py-2 text-base text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32] focus:ring-2 focus:ring-[#173C32]/15"
                />
              </div>
              {searchQuery.trim().length >= 2 && (
                <div className="mt-2 rounded-xl border border-[#173C32]/20 bg-white shadow-lg divide-y divide-[#173C32]/10 max-h-64 overflow-y-auto">
                  {searchData?.results && searchData.results.length > 0 ? (
                    searchData.results.map((r) => (
                      <button
                        key={`mobile-${r.type}-${r.id}`}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setMobileSearchOpen(false);
                          setSearchQuery('');
                          navigate(r.href);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-[#EFE9DA] transition-colors flex items-center justify-between gap-3 min-h-[48px]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#102B25] truncate">{r.title}</p>
                          <p className="text-xs text-[#465850] truncate">{r.subtitle}</p>
                        </div>
                        <span className="text-xs font-medium text-[#7A5E26] shrink-0">{r.type}</span>
                      </button>
                    ))
                  ) : (
                    <p className="px-4 py-3 text-xs text-[#465850]">Sin coincidencias para "{searchQuery}".</p>
                  )}
                </div>
              )}
            </div>
          )}
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-5 sm:py-8 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-10 max-w-7xl w-full mx-auto">
          <div key={location.pathname} className="equus-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#102B25]/55 backdrop-blur-xs equus-backdrop-enter"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#102B25] text-[#FAF8F3] flex flex-col h-full z-10 shadow-2xl equus-drawer-enter pt-safe">
            <div className="px-5 py-3.5 border-b border-[#FAF8F3]/15 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-[#173C32] border border-[#B89A5A]/50 p-1 flex items-center justify-center">
                  <img src="/equus-isotipo-ivory.png" alt="EQUUS" className="w-full h-full object-contain" />
                </div>
                <span className="font-serif text-xl font-semibold">EQUUS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#FAF8F3] hover:bg-[#173C32]/60"
                aria-label="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-4 py-3 rounded-lg text-sm min-h-[46px] transition-colors ${
                        isActive
                          ? 'bg-[#173C32] text-[#FAF8F3] font-medium border border-[#B89A5A]/40'
                          : 'text-[#FAF8F3]/85 hover:bg-[#173C32]/45'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 text-[#D4B46A] shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t border-[#FAF8F3]/15 space-y-2.5">
              <PWAInstallButton variant="sidebar" />
              <Link
                to="/mi-perfil"
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#173C32] py-2.5 px-3 text-sm text-[#FAF8F3] min-h-[44px]"
              >
                <span className="truncate">Mi perfil ({ROLE_LABELS[role] || role})</span>
              </Link>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#FAF8F3]/25 py-2.5 text-sm text-[#FAF8F3] min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation Bar (<= 15% viewport height) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[60px] pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom,0px))] bg-[#FAF8F3]/95 backdrop-blur-md border-t border-[#173C32]/15 grid grid-cols-5 items-center shadow-[0_-4px_16px_rgba(16,43,37,0.06)]"
      >
        {mobileBottomTabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center min-h-[48px] px-1 text-[10px] font-medium transition-all duration-150 active:scale-95 ${
                  isActive ? 'text-[#173C32] font-semibold' : 'text-[#465850]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 w-6 h-0.5 rounded-full bg-[#173C32]"
                    />
                  )}
                  <Icon className={`w-5 h-5 ${isActive ? 'text-[#173C32]' : 'text-[#465850]'}`} />
                  <span className="mt-0.5 truncate max-w-[64px] leading-tight">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center min-h-[48px] px-1 text-[10px] font-medium text-[#465850] transition-all duration-150 active:scale-95"
        >
          <Menu className="w-5 h-5" />
          <span className="mt-0.5 leading-tight">Más</span>
        </button>
      </nav>

      {livePushToast && (
        <div
          role="status"
          className="fixed top-20 right-4 sm:right-8 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#173C32]/30 bg-[#FAF8F3] p-4 shadow-lg equus-toast-enter"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[#7A5E26] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#102B25]">{livePushToast.title}</p>
                {livePushToast.body && (
                  <p className="text-xs text-[#252A28] mt-1 leading-relaxed">{livePushToast.body}</p>
                )}
                {livePushToast.actionUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const dest = sanitizeActionUrl(livePushToast.actionUrl);
                      setLivePushToast(null);
                      navigate(dest);
                    }}
                    className="mt-2 text-xs font-semibold text-[#173C32] hover:text-[#102B25] underline underline-offset-2"
                  >
                    Ver detalle →
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLivePushToast(null)}
              aria-label="Cerrar aviso"
              className="text-[#465850] hover:text-[#102B25] p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};
