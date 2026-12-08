import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Button } from '../ui/components.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

const GoogleMark: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 5.04c1.9 0 3.51.68 4.82 1.88l3.59-3.59C18.23 1.29 15.32 0 12 0 7.31 0 3.25 2.69 1.27 6.61l4.18 3.24C6.46 6.96 9.01 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.87 3.01c2.26-2.09 3.55-5.17 3.55-8.83z"
    />
    <path
      fill="#FBBC05"
      d="M5.45 14.15c-.24-.71-.38-1.47-.38-2.15s.14-1.44.38-2.15L1.27 6.61C.46 8.23 0 10.06 0 12s.46 3.77 1.27 5.39l4.18-3.24z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3.01c-1.08.72-2.45 1.16-4.07 1.16-2.99 0-5.54-1.92-6.55-4.61l-4.18 3.24C3.25 21.31 7.31 24 12 24z"
    />
  </svg>
);

export const EquusSignInGate: React.FC = () => {
  const { signInWithGoogle, meError, clearError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const isQrCheckInFlow =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/asistencia-qr');

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch {
      // handled in AuthContext meError
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col justify-between text-[#FAF8F3]"
      style={{
        background: 'linear-gradient(160deg, #173C32 0%, #13322A 50%, #102B25 100%)',
      }}
    >
      {/* Minimal Editorial Top Utility */}
      <header className="w-full max-w-5xl mx-auto px-6 sm:px-10 pt-6 pb-2 flex items-center justify-between gap-4">
        <span className="font-sans text-xs text-[#E8D49E] tracking-[0.04em]">
          Gestión ecuestre inteligente
        </span>
        <PWAInstallButton variant="dark-header" />
      </header>

      {/* Centered Editorial Access Form */}
      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[416px] flex flex-col items-center">
          {/* High-Resolution Brand Isotipo */}
          <div
            className="flex flex-col items-center mb-7 equus-stagger-item"
            style={{ '--stagger-index': 0 } as React.CSSProperties}
          >
            <img
              src="/equus-isotipo-ivory.png"
              alt="Isotipo EQUUS"
              className="h-16 w-auto object-contain select-none"
              draggable={false}
            />
            <span className="mt-3 font-serif text-lg font-semibold tracking-[0.22em] text-[#FAF8F3]">
              EQUUS
            </span>
          </div>

          {/* Centered Ivory Editorial Access Card with Soft Shadows */}
          <section
            aria-labelledby="equus-signin-title"
            style={{ '--stagger-index': 1 } as React.CSSProperties}
            className="w-full rounded-xl bg-[#FAF8F3] text-[#252A28] p-8 sm:p-10 border border-[#B89A5A]/30 shadow-[0_24px_60px_-16px_rgba(5,16,13,0.45),0_8px_24px_-10px_rgba(5,16,13,0.22)] equus-stagger-item"
          >
            <div className="text-center">
              <h1
                id="equus-signin-title"
                className="font-serif text-[32px] font-semibold tracking-tight text-[#102B25] leading-[1.15] text-balance"
              >
                {isQrCheckInFlow ? 'Confirmar asistencia' : 'Iniciar sesión'}
              </h1>
              <p className="mt-2 font-sans text-sm text-[#465850] leading-relaxed">
                {isQrCheckInFlow
                  ? 'Inicia sesión con tu cuenta de estudiante o acudiente para registrar tu llegada mediante código QR.'
                  : 'Accede con tu cuenta autorizada al entorno privado de tu escuela ecuestre.'}
              </p>
            </div>

            {meError && (
              <div
                role="alert"
                className="mt-6 rounded-lg border border-[#9E2A2B]/35 bg-[#9E2A2B]/10 px-4 py-3 text-xs text-[#7F1D1D] flex items-start gap-2.5 leading-relaxed"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#9E2A2B]" />
                <span className="flex-1">{meError}</span>
                <button
                  type="button"
                  onClick={clearError}
                  aria-label="Cerrar aviso"
                  className="shrink-0 p-0.5 rounded text-[#9E2A2B]/80 hover:text-[#7F1D1D] hover:bg-[#9E2A2B]/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="mt-8">
              <Button
                variant="gold"
                size="lg"
                fullWidth
                loading={signingIn}
                onClick={handleLogin}
                leftIcon={
                  <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0 shadow-2xs">
                    <GoogleMark />
                  </span>
                }
                rightIcon={<ArrowRight className="w-4 h-4 text-[#102B25]" />}
                className="rounded-lg font-semibold tracking-[0.01em] shadow-[0_6px_18px_-6px_rgba(16,43,37,0.28)]"
              >
                {signingIn ? 'Verificando acceso...' : 'Continuar con Google'}
              </Button>
            </div>

            <div className="mt-7 pt-5 border-t border-[#173C32]/15 flex items-center justify-center gap-2 text-xs text-[#465850]">
              <ShieldCheck className="w-4 h-4 text-[#7A5E26] shrink-0" />
              <span>Acceso institucional verificado por rol</span>
            </div>
          </section>
        </div>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="w-full max-w-5xl mx-auto px-6 sm:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#E8D49E]/80">
        <span>EQUUS · Gestión ecuestre inteligente</span>
        <span>Entorno privado por institución</span>
      </footer>
    </div>
  );
};
