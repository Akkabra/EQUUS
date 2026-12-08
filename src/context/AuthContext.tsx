import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest } from '../lib/api.ts';

export type EquusRole = 'owner' | 'admin' | 'instructor' | 'student' | 'guardian';

export interface DirectPaymentConfig {
  nequiNumber?: string | null;
  bancolombiaAccount?: string | null;
  bancolombiaAccountType?: string | null;
  brebKey?: string | null;
  accountHolderName?: string | null;
  accountHolderDocument?: string | null;
  qrImageUrl?: string | null;
  instructions?: string | null;
}

export interface MePayload {
  profile: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    phone: string | null;
    avatarUrl: string | null;
  };
  role: EquusRole;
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
  } | null;
  subscription: {
    planName: string;
    startsAt: string;
    endsAt: string;
    status: string;
    licenseKey: string;
  } | null;
  permissions: Array<{
    module: string;
    canRead: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
    canExport: boolean;
  }>;
  unreadNotifications: number;
  scope: {
    isStaff: boolean;
    isAdmin: boolean;
    instructorId: number | null;
    studentIds: number[] | null;
    guardianId: number | null;
  };
  linkedEntities?: {
    instructor: { id: number; firstName: string; lastName: string; specialties: string | null } | null;
    guardian: { id: number; firstName: string; lastName: string; phone: string } | null;
    students: Array<{ id: number; firstName: string; lastName: string; level: string; status: string }>;
  };
}

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  me: MePayload | null;
  meLoading: boolean;
  meError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => void;
  hasPermission: (module: string, action?: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete' | 'canExport') => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authActionError, setAuthActionError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        queryClient.clear();
      }
    });
    return unsub;
  }, [queryClient]);

  const { data, isLoading, error, refetch } = useQuery<MePayload>({
    queryKey: ['me', firebaseUser?.uid],
    queryFn: () => apiRequest<MePayload>('/api/me'),
    enabled: authReady && !!firebaseUser,
    retry: 1,
  });

  const signInWithGoogle = async () => {
    setAuthActionError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      let friendlyMessage = e.message || 'No se pudo completar el inicio de sesión con Google.';

      if (e.code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        friendlyMessage = `El dominio actual (${host}) no está autorizado en Firebase Authentication. Agrégalo en Authentication → Settings → Authorized domains o recarga la aplicación tras autorizarlo.`;
      } else if (e.code === 'auth/popup-blocked') {
        friendlyMessage =
          'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para continuar.';
      } else if (e.code === 'auth/popup-closed-by-user') {
        friendlyMessage = 'Se cerró la ventana de inicio de sesión antes de completar el acceso.';
      }

      setAuthActionError(friendlyMessage);
      throw err;
    }
  };

  const logout = async () => {
    await signOut(auth);
    queryClient.clear();
  };

  const hasPermission = (
    module: string,
    action: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete' | 'canExport' = 'canRead'
  ) => {
    if (!data) return false;
    if (data.role === 'owner') return true;
    const found = data.permissions.find((p) => p.module === module);
    return Boolean(found && found[action]);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        me: data || null,
        meLoading: isLoading,
        meError: authActionError || (error ? (error as Error).message : null),
        signInWithGoogle,
        logout,
        refreshMe: () => refetch(),
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  return ctx;
}
