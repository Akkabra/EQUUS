import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { ApiError, apiRequest, extractErrorMessage } from '../lib/api.ts';

function formatAuthError(err: unknown): string {
  const e = (err && typeof err === 'object' ? err : {}) as {
    code?: unknown;
    message?: unknown;
    customData?: { message?: unknown; originalError?: unknown };
  };
  const code = typeof e.code === 'string' ? e.code : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return `El dominio actual (${host}) no está autorizado en Firebase Authentication. Agrégalo en Authentication → Settings → Authorized domains o recarga la aplicación tras autorizarlo.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para continuar.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Se cerró la ventana de inicio de sesión antes de completar el acceso.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Ya hay una ventana de inicio de sesión abierta. Complétala o inténtalo de nuevo.';
  }
  if (code === 'auth/network-request-failed') {
    return 'No se pudo conectar con Google para iniciar sesión. Verifica tu conexión e inténtalo de nuevo.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'El inicio de sesión con Google no está habilitado en este proyecto de Firebase.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Tu navegador bloquea cookies o almacenamiento web necesarios para iniciar sesión.';
  }
  if (code === 'auth/user-disabled') {
    return 'Esta cuenta de Google se encuentra deshabilitada en la plataforma.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Ya existe una cuenta registrada con este correo usando otro método de acceso.';
  }
  if (code === 'auth/invalid-credential') {
    return 'Google rechazó o devolvió una respuesta inválida al validar el acceso (auth/invalid-credential). Intenta nuevamente, prueba en una ventana de incógnito sin bloqueadores/extensiones, o verifica en Firebase Console → Authentication → Sign-in method → Google que el Client ID y Client Secret web estén guardados correctamente.';
  }
  if (code === 'auth/internal-error') {
    const rawDetail = extractErrorMessage(e.customData?.originalError ?? e.message, '');
    return rawDetail
      ? `Error interno al iniciar sesión con Google (${rawDetail}). Verifica ventanas emergentes y cookies.`
      : 'Error interno al iniciar sesión con Google. Verifica que las ventanas emergentes y cookies estén habilitadas e inténtalo de nuevo.';
  }

  const extracted = extractErrorMessage(
    err,
    'No se pudo completar el inicio de sesión con Google.'
  );
  return code && !extracted.includes(code) ? `${extracted} (${code})` : extracted;
}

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

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401 && firebaseUser) {
      setAuthActionError(
        extractErrorMessage(
          error,
          'Tu sesión anterior expiró o cambió de entorno. Inicia sesión nuevamente con Google.'
        )
      );
      void signOut(auth);
    }
  }, [error, firebaseUser]);

  const signInWithGoogle = async () => {
    setAuthActionError(null);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      if (credential.user?.uid && credential.user.uid === firebaseUser?.uid) {
        await refetch();
      }
    } catch (err: unknown) {
      console.error('Google Sign-In error:', err);
      const friendlyMessage = formatAuthError(err);
      setAuthActionError(friendlyMessage);
      throw err;
    }
  };

  const logout = async () => {
    setAuthActionError(null);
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

  const queryErrorText = error
    ? extractErrorMessage(error, 'No se pudo validar tu sesión con el servidor.')
    : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        me: data || null,
        meLoading: isLoading,
        meError: authActionError || queryErrorText,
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
