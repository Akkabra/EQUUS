import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth, type EquusRole } from './context/AuthContext.tsx';
import { EquusSignInGate } from './components/EquusSignInGate.tsx';
import { AppShell } from './components/AppShell.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { StudentsPage } from './pages/StudentsPage.tsx';
import { GuardiansPage } from './pages/GuardiansPage.tsx';
import { HorsesPage } from './pages/HorsesPage.tsx';
import { InstructorsPage } from './pages/InstructorsPage.tsx';
import { SchedulePage } from './pages/SchedulePage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { PackagesPage } from './pages/PackagesPage.tsx';
import { PaymentsPage } from './pages/PaymentsPage.tsx';
import { EvaluationsPage } from './pages/EvaluationsPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { QrCheckInPage } from './pages/QrCheckInPage.tsx';
import { BackupsPage } from './pages/BackupsPage.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 25_000,
      refetchOnWindowFocus: false,
    },
  },
});

const RoleGate: React.FC<{ allowed: EquusRole[]; children: React.ReactNode }> = ({
  allowed,
  children,
}) => {
  const { me } = useAuth();
  if (!me || !allowed.includes(me.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AuthenticatedRouter: React.FC = () => {
  const { firebaseUser, authReady, me, meLoading } = useAuth();

  if (!authReady || (firebaseUser && meLoading && !me)) {
    return (
      <div className="min-h-screen bg-[#102B25] flex flex-col items-center justify-center p-6">
        <div className="equus-page-enter flex flex-col items-center">
          <img
            src="/equus-isotipo-ivory.png"
            alt="EQUUS"
            className="h-16 w-auto object-contain"
          />
          <p className="mt-4 font-serif text-xl tracking-[0.02em] text-[#FAF8F3]">
            Cargando entorno institucional EQUUS...
          </p>
          <span
            aria-hidden="true"
            className="mt-4 w-5 h-5 rounded-full border-2 border-[#B89A5A]/30 border-t-[#D4B46A] animate-spin"
          />
        </div>
      </div>
    );
  }

  if (!firebaseUser || !me) {
    return <EquusSignInGate />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/estudiantes" element={<StudentsPage />} />
        <Route
          path="/acudientes"
          element={
            <RoleGate allowed={['owner', 'admin', 'guardian']}>
              <GuardiansPage />
            </RoleGate>
          }
        />
        <Route
          path="/caballos"
          element={
            <RoleGate allowed={['owner', 'admin', 'instructor']}>
              <HorsesPage />
            </RoleGate>
          }
        />
        <Route
          path="/instructores"
          element={
            <RoleGate allowed={['owner', 'admin', 'instructor']}>
              <InstructorsPage />
            </RoleGate>
          }
        />
        <Route path="/agenda" element={<SchedulePage />} />
        <Route
          path="/asistencia"
          element={
            <RoleGate allowed={['owner', 'admin', 'instructor']}>
              <AttendancePage />
            </RoleGate>
          }
        />
        <Route path="/asistencia-qr" element={<QrCheckInPage />} />
        <Route
          path="/paquetes"
          element={
            <RoleGate allowed={['owner', 'admin', 'student', 'guardian']}>
              <PackagesPage />
            </RoleGate>
          }
        />
        <Route
          path="/pagos"
          element={
            <RoleGate allowed={['owner', 'admin', 'student', 'guardian']}>
              <PaymentsPage />
            </RoleGate>
          }
        />
        <Route path="/evaluaciones" element={<EvaluationsPage />} />
        <Route
          path="/reportes"
          element={
            <RoleGate allowed={['owner', 'admin']}>
              <ReportsPage />
            </RoleGate>
          }
        />
        <Route
          path="/usuarios"
          element={
            <RoleGate allowed={['owner', 'admin']}>
              <UsersPage />
            </RoleGate>
          }
        />
        <Route
          path="/respaldos"
          element={
            <RoleGate allowed={['owner', 'admin']}>
              <ErrorBoundary>
                <BackupsPage />
              </ErrorBoundary>
            </RoleGate>
          }
        />
        <Route path="/mi-perfil" element={<ProfilePage />} />
        <Route path="/configuracion" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AuthenticatedRouter />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
