import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export type PWAInstallButtonVariant = 'sidebar' | 'header' | 'dark-header' | 'card-action';

export const PWAInstallButton: React.FC<{ variant?: PWAInstallButtonVariant }> = ({
  variant = 'header',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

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

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback: user can copy manually from the visible input field
    }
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

  const labelText = isInstallable ? 'Instalar App' : 'Descargar App';

  const androidSection = (
    <div
      className={`rounded-lg border p-4 space-y-2 ${
        isAndroid
          ? 'border-[#173C32] bg-white shadow-xs'
          : 'border-[#173C32]/18 bg-white/80'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[#102B25]">Android (Chrome o Edge)</p>
        {isAndroid && (
          <span className="text-[11px] font-semibold text-[#173C32]">Tu dispositivo</span>
        )}
      </div>
      <ol className="space-y-1.5 text-xs text-[#252A28] list-decimal list-inside leading-relaxed">
        <li>
          Abre el enlace de EQUUS en <strong>Google Chrome</strong> o <strong>Edge</strong>.
        </li>
        <li>
          Toca el menú <strong>⋮</strong> en la esquina superior derecha.
        </li>
        <li>
          Selecciona <strong>Instalar aplicación</strong> o{' '}
          <strong>Agregar a pantalla principal</strong>.
        </li>
      </ol>
    </div>
  );

  const iosSection = (
    <div
      className={`rounded-lg border p-4 space-y-2 ${
        isIOS
          ? 'border-[#173C32] bg-white shadow-xs'
          : 'border-[#173C32]/18 bg-white/80'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[#102B25]">iPhone / iPad (Safari)</p>
        {isIOS && (
          <span className="text-[11px] font-semibold text-[#173C32]">Tu dispositivo</span>
        )}
      </div>
      <ol className="space-y-1.5 text-xs text-[#252A28] list-decimal list-inside leading-relaxed">
        <li>
          Abre el enlace de EQUUS en <strong>Safari</strong>.
        </li>
        <li className="inline-flex flex-wrap items-center gap-1">
          <span>Toca el botón</span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#102B25]">
            <Share className="w-3.5 h-3.5 text-[#7A5E26]" />
            Compartir
          </span>
          <span>en la barra inferior.</span>
        </li>
        <li>
          Desplázate y elige <strong>Agregar a inicio</strong> → <strong>Agregar</strong>.
        </li>
      </ol>
    </div>
  );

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
            <span className="sm:hidden">App móvil</span>
            <span className="hidden sm:inline">{labelText}</span>
          </>
        ) : (
          <span>{labelText}</span>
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
            <div className="w-full max-w-md rounded-t-3xl sm:rounded-xl border border-[#173C32]/25 bg-[#FAF8F3] px-5 pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] sm:p-6 text-[#252A28] shadow-2xl max-h-[92dvh] overflow-y-auto space-y-4 equus-modal-enter">
              <div className="sm:hidden flex justify-center pb-0.5" aria-hidden="true">
                <span className="w-10 h-1 rounded-full bg-[#173C32]/20" />
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#173C32] flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5 text-[#D4B46A]" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="equus-mobile-install-title"
                      className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] leading-tight"
                    >
                      Descargar EQUUS en móvil
                    </h3>
                    <p className="text-xs text-[#465850] mt-0.5">
                      Instala la app en tu pantalla de inicio sin tienda de aplicaciones.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#465850] hover:text-[#102B25] hover:bg-[#EFE9DA] shrink-0"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="rounded-lg border border-[#B89A5A]/55 bg-[#EFE9DA]/80 p-3.5 text-xs text-[#252A28] leading-relaxed">
                  Estás viendo EQUUS dentro de una vista previa embebida. Copia el enlace de abajo y
                  ábrelo directamente en el navegador de tu teléfono para activar la instalación.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#465850]">
                  Enlace directo para abrir en tu celular
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={appUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-0 min-h-[42px] rounded-lg border border-[#173C32]/20 bg-white px-3 py-2 text-xs font-mono text-[#102B25]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1.5 min-h-[42px] rounded-lg border border-[#173C32]/25 bg-white px-3.5 py-2 text-xs font-medium text-[#102B25] hover:bg-[#EFE9DA] whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#173C32]" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#7A5E26]" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {isIOS ? (
                  <>
                    {iosSection}
                    {androidSection}
                  </>
                ) : (
                  <>
                    {androidSection}
                    {iosSection}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[46px] rounded-lg bg-[#173C32] py-2.5 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors"
              >
                Entendido
              </button>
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
