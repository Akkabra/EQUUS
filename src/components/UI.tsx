import React, { useEffect, useId, useRef, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Camera, Trash2, Link2 } from 'lucide-react';
import { Card, MetricCard, SectionHeading } from '../ui/components.tsx';
import { isSafeImageUrl } from '../lib/formatters.ts';

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <SectionHeading title={title} subtitle={subtitle} action={action} className="pb-6" />
);

export const SurfaceCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <Card variant="ivory" padding="none" className={className}>
    {children}
  </Card>
);

export const StatCell: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'accent' | 'alert';
}> = ({ label, value, hint, tone = 'default' }) => (
  <MetricCard label={label} value={value} hint={hint} tone={tone} />
);

export const EquusModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-xl' }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#102B25]/55 sm:p-4 backdrop-blur-xs equus-backdrop-enter"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-xl border border-[#173C32]/20 bg-[#FAF8F3] text-[#252A28] shadow-2xl equus-modal-enter`}
      >
        <div className="sticky top-0 z-10 bg-[#FAF8F3] border-b border-[#173C32]/14">
          <div className="sm:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <span className="w-10 h-1 rounded-full bg-[#173C32]/20" />
          </div>
          <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-2 sm:pt-4 pb-3.5 sm:pb-4">
            <div className="min-w-0">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#102B25] leading-snug">
                {title}
              </h2>
              {subtitle && <p className="mt-0.5 text-xs text-[#465850]">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#465850] hover:bg-[#EFE9DA] hover:text-[#102B25] transition-all duration-150 active:scale-95 shrink-0"
              aria-label="Cerrar ventana"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] sm:p-6">
          {children}
        </div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
  danger?: boolean;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  loading = false,
  danger = true,
}) => {
  if (!open) return null;
  return (
    <EquusModal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3">
        <AlertTriangle
          className={`w-5 h-5 shrink-0 mt-0.5 ${
            danger ? 'text-[#9E2A2B]' : 'text-[#7A5E26]'
          }`}
        />
        <p className="text-sm text-[#252A28] leading-relaxed">{description}</p>
      </div>
      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="w-full sm:w-auto px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg border border-[#252A28]/25 bg-white text-[#252A28] hover:bg-[#EFE9DA] transition-colors min-h-[44px]"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 text-sm font-medium rounded-lg text-[#FAF8F3] transition-colors min-h-[44px] disabled:opacity-60 ${
            danger
              ? 'bg-[#9E2A2B] hover:bg-[#7F1D1D]'
              : 'bg-[#173C32] hover:bg-[#102B25]'
          }`}
        >
          {loading ? 'Procesando...' : confirmLabel}
        </button>
      </div>
    </EquusModal>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="rounded-lg border border-dashed border-[#173C32]/25 bg-[#FAF8F3] px-6 py-12 text-center equus-page-enter">
    <h3 className="font-serif text-2xl font-semibold text-[#102B25]">{title}</h3>
    <p className="mt-2 text-sm text-[#465850] max-w-md mx-auto">{description}</p>
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="divide-y divide-[#173C32]/12 rounded-lg border border-[#173C32]/15 bg-[#FAF8F3]">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center justify-between px-5 py-4 animate-pulse">
        <div className="space-y-2 w-1/2">
          <div className="h-4 bg-[#173C32]/12 rounded w-3/4" />
          <div className="h-3 bg-[#173C32]/8 rounded w-1/2" />
        </div>
        <div className="h-4 bg-[#173C32]/12 rounded w-20" />
      </div>
    ))}
  </div>
);

export const ProfileMonogram: React.FC<{
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, photoUrl, size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const dims =
    size === 'sm' ? 'w-9 h-9 text-xs' : size === 'lg' ? 'w-14 h-14 text-lg' : 'w-11 h-11 text-sm';
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (photoUrl && isSafeImageUrl(photoUrl) && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-md object-cover border border-[#173C32]/20 shrink-0 bg-[#EFE9DA]`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-md bg-[#173C32] text-[#FAF8F3] font-serif font-semibold flex items-center justify-center shrink-0 border border-[#B89A5A]/55`}
    >
      {initials || 'EQ'}
    </div>
  );
};

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('La imagen supera el límite de 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Archivo de imagen inválido o no compatible.'));
    image.src = rawDataUrl;
  });

  const maxSide = 400;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (!width || !height) {
    throw new Error('No se pudieron obtener las dimensiones de la imagen.');
  }

  if (width > maxSide || height > maxSide) {
    if (width >= height) {
      height = Math.round((height * maxSide) / width);
      width = maxSide;
    } else {
      width = Math.round((width * maxSide) / height);
      height = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no permite procesar imágenes.');
  }

  ctx.fillStyle = '#FAF8F3';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let compressed = canvas.toDataURL('image/jpeg', 0.82);
  if (compressed.length > 420_000) {
    compressed = canvas.toDataURL('image/jpeg', 0.65);
  }
  if (compressed.length > 445_000) {
    throw new Error('La fotografía sigue siendo demasiado pesada tras optimizarla.');
  }
  return compressed;
}

export const PhotoUploadField: React.FC<{
  value?: string | null;
  onChange: (value: string) => void;
  nameForPreview: string;
  label?: string;
  allowUrlInput?: boolean;
}> = ({
  value,
  onChange,
  nameForPreview,
  label = 'Fotografía de perfil',
  allowUrlInput = true,
}) => {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrlField, setShowUrlField] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setProcessing(true);
    try {
      const optimized = await resizeImageFileToDataUrl(file);
      onChange(optimized);
    } catch (err) {
      setError((err as Error).message || 'Error al procesar la imagen.');
    } finally {
      setProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="rounded-lg border border-[#173C32]/15 bg-[#EFE9DA]/45 p-3.5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
        <ProfileMonogram
          name={nameForPreview || 'EQUUS'}
          photoUrl={value}
          size="lg"
        />
        <div className="flex-1 min-w-0 space-y-1.5">
          <p className="font-sans text-xs font-semibold text-[#102B25]">{label}</p>
          <p className="font-sans text-[11px] text-[#465850]">
            Sube una imagen desde tu dispositivo (se optimiza automáticamente a máx. 400×400 px).
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#173C32]/30 bg-white px-3 py-2 text-xs font-medium text-[#102B25] hover:bg-[#FAF8F3] hover:border-[#173C32] transition-colors disabled:opacity-60 min-h-[42px]"
            >
              <Camera className="w-3.5 h-3.5 text-[#7A5E26]" />
              <span>{processing ? 'Procesando...' : 'Elegir foto del dispositivo'}</span>
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setError(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#9E2A2B]/25 bg-white px-2.5 py-2 text-xs font-medium text-[#9E2A2B] hover:bg-[#9E2A2B]/8 transition-colors min-h-[42px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar foto</span>
              </button>
            )}
            {allowUrlInput && (
              <button
                type="button"
                onClick={() => setShowUrlField((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#465850] hover:text-[#102B25] underline-offset-2 hover:underline px-2 min-h-[42px]"
              >
                <Link2 className="w-3 h-3" />
                <span>{showUrlField ? 'Ocultar enlace' : 'O usar URL'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {allowUrlInput && showUrlField && (
        <div>
          <input
            type="url"
            value={value && !value.startsWith('data:') ? value : ''}
            onChange={(e) => {
              setError(null);
              onChange(e.target.value);
            }}
            placeholder="https://..."
            className="w-full rounded-md border border-[#252A28]/25 bg-white px-3 py-2 text-xs text-[#1B221F] placeholder:text-[#55665E] focus:outline-none focus:border-[#173C32]"
          />
        </div>
      )}

      {error && (
        <p className="text-xs font-medium text-[#9E2A2B]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export const FeedbackBanner: React.FC<{
  message: string | null;
  type?: 'error' | 'success';
  onDismiss?: () => void;
}> = ({ message, type = 'error', onDismiss }) => {
  if (!message) return null;
  return (
    <div
      className={`rounded-md border px-4 py-3 text-sm flex items-center justify-between gap-3 equus-toast-enter ${
        type === 'success'
          ? 'border-[#173C32]/30 bg-[#173C32]/10 text-[#102B25]'
          : 'border-[#9E2A2B]/35 bg-[#9E2A2B]/10 text-[#7F1D1D]'
      }`}
    >
      <div className="flex items-center gap-2">
        {type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#173C32]" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#9E2A2B]" />
        )}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="p-1 opacity-70 hover:opacity-100">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
