import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export type PWAInstallButtonVariant = 'sidebar' | 'header' | 'dark-header' | 'card-action';

export const PWAInstallButton: React.FC<{ variant?: PWAInstallButtonVariant }> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  if (isInstalled) {
    if (variant === 'card-action') {
      return (
        <div className="flex items-center gap-2 rounded-md border border-[#173C32]/20 bg-[#EFE9DA]/60 px-3.5 py-2.5 text-xs font-medium text-[#173C32]">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#173C32]" />
          <span>EQUUS ya está instalada como app en este dispositivo.</span>
        </div>
      );
    }
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted' || result === 'dismissed') {
        return;
      }
    }
    setShowGuide(true);
  };

  const buttonClassName =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 rounded-md border border-[#B89A5A]/45 bg-[#173C32] px-3 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#173C32]/85 transition-all duration-150 active:scale-[0.98] min-h-[40px] whitespace-nowrap cursor-pointer'
      : variant === 'dark-header'
        ? 'inline-flex items-center gap-2 rounded-md border border-[#B89A5A]/50 bg-[#173C32]/85 px-3.5 py-2 text-xs font-medium text-[#FAF8F3] hover:bg-[#173C32] transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer'
        : variant === 'card-action'
          ? 'inline-flex items-center justify-center gap-2 rounded-md bg-[#173C32] px-4 py-2.5 text-xs font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-all duration-150 active:scale-[0.98] whitespace-nowrap min-h-[40px] cursor-pointer'
          : 'inline-flex items-center gap-2 rounded-md border border-[#173C32]/25 bg-white px-2.5 sm:px-3 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer';

  const iconClassName =
    variant === 'header' ? 'w-3.5 h-3.5 shrink-0 text-[#7A5E26]' : 'w-3.5 h-3.5 shrink-0 text-[#D4B46A]';

  return (
    <>
      <button type="button" onClick={() => void handleAction()} className={buttonClassName}>
        {isInstallable ? (
          <Download className={iconClassName} />
        ) : (
          <Smartphone className={iconClassName} />
        )}
        {variant === 'header' ? (
          <>
            <span className="sm:hidden">Instalar</span>
            <span className="hidden sm:inline">Instalar App</span>
          </>
        ) : (
          <span>Instalar App</span>
        )}
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="equus-mobile-install-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B25]/65 sm:p-4 backdrop-blur-xs equus-backdrop-enter"
          >
            <div className="w-full max-w-sm rounded-t-3xl sm:rounded-xl border border-[#173C32]/25 bg-[#FAF8F3] px-5 pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] sm:p-6 text-[#252A28] shadow-2xl space-y-4 equus-modal-enter">
              <div className="sm:hidden flex justify-center pb-0.5" aria-hidden="true">
                <span className="w-10 h-1 rounded-full bg-[#173C32]/20" />
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#173C32] flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5 text-[#D4B46A]" />
                  </div>
                  <h3
                    id="equus-mobile-install-title"
                    className="font-serif text-xl font-semibold text-[#102B25] leading-tight"
                  >
                    Instalar EQUUS
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#465850] hover:text-[#102B25] hover:bg-[#EFE9DA] shrink-0 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#252A28] leading-relaxed">
                    Para ver el cuadro directo de instalación de tu navegador, abre EQUUS fuera de
                    esta vista previa.
                  </p>
                  {appUrl && (
                    <a
                      href={appUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShowGuide(false)}
                      className="inline-flex w-full items-center justify-center gap-2 min-h-[46px] rounded-lg bg-[#173C32] px-4 py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors"
                    >
                      <ExternalLink className="w-4 h-4 text-[#D4B46A]" />
                      <span>Abrir para instalar</span>
                    </a>
                  )}
                </div>
              ) : isIOS ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#252A28] leading-relaxed">
                    En iPhone o iPad toca{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#102B25]">
                      <Share className="w-3.5 h-3.5 text-[#7A5E26]" />
                      Compartir
                    </span>{' '}
                    en Safari y elige <strong>Agregar a inicio</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowGuide(false)}
                    className="w-full min-h-[46px] rounded-lg bg-[#173C32] py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-[#252A28] leading-relaxed">
                    Toca el menú <strong>⋮</strong> de tu navegador (o el ícono de instalar en la
                    barra superior) y selecciona <strong>Instalar aplicación</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowGuide(false)}
                    className="w-full min-h-[46px] rounded-lg bg-[#173C32] py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center gap-2 rounded-lg border border-[#B89A5A]/50 bg-[#102B25] px-3.5 py-2.5 text-xs font-medium text-[#FAF8F3] shadow-lg equus-toast-enter">
      <WifiOff className="w-3.5 h-3.5 text-[#D4B46A] shrink-0" />
      <span>Sin conexión — Mostrando datos en caché</span>
    </div>
  );
};
