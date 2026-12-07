import React, { forwardRef, useId } from 'react';
import { Loader2 } from 'lucide-react';

/**
 * EQUUS Official Brand Tokens (WCAG AA High-Legibility)
 * Palette:
 * - Verde bosque (principal): #173C32
 * - Verde profundo: #102B25
 * - Marfil (fondo): #F4F0E6
 * - Marfil claro (superficies): #FAF8F3
 * - Dorado suave (acento): #B89A5A / #7A5E26 (accesible en claro)
 * - Grafito (texto): #252A28
 * - Salvia legible (metadatos): #465850
 */
export const EQUUS_PALETTE = {
  forest: '#173C32',
  forestDeep: '#102B25',
  ivory: '#F4F0E6',
  ivorySurface: '#FAF8F3',
  gold: '#B89A5A',
  goldAccessible: '#7A5E26',
  graphite: '#252A28',
  sage: '#465850',
  crimson: '#9E2A2B',
} as const;

/* ==========================================================================
   BUTTONS
   ========================================================================== */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'gold' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#173C32] text-[#FAF8F3] border border-[#173C32] hover:bg-[#102B25] hover:border-[#102B25] focus-visible:outline-[#173C32] shadow-xs',
  secondary:
    'bg-[#FAF8F3] text-[#102B25] border border-[#252A28]/20 hover:bg-[#EFE9DA] hover:border-[#173C32]/40 focus-visible:outline-[#173C32]',
  outline:
    'bg-transparent text-[#102B25] border border-[#173C32]/40 hover:bg-[#173C32]/8 hover:border-[#173C32] focus-visible:outline-[#173C32]',
  ghost:
    'bg-transparent text-[#252A28] border border-transparent hover:bg-[#EFE9DA] hover:text-[#102B25] focus-visible:outline-[#173C32]',
  gold:
    'bg-[#B89A5A] text-[#102B25] font-semibold border border-[#B89A5A] hover:bg-[#A48647] hover:border-[#A48647] focus-visible:outline-[#173C32] shadow-xs',
  danger:
    'bg-[#9E2A2B] text-[#FAF8F3] border border-[#9E2A2B] hover:bg-[#7F1D1D] hover:border-[#7F1D1D] focus-visible:outline-[#9E2A2B] shadow-xs',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] px-3.5 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'min-h-[42px] px-4 py-2 text-sm gap-2 rounded-lg',
  lg: 'min-h-[48px] px-6 py-3 text-sm gap-2.5 rounded-xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      className = '',
      disabled,
      type = 'button',
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`inline-flex items-center justify-center font-sans font-medium whitespace-nowrap shrink-0 transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...props}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
        )}
        <span>{children}</span>
        {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);
Button.displayName = 'Button';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variant?: 'subtle' | 'outline' | 'ghost';
  size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ variant = 'subtle', size = 'md', className = '', type = 'button', children, ...props }, ref) => {
    const variantStyles =
      variant === 'outline'
        ? 'border border-[#252A28]/20 bg-white text-[#102B25] hover:border-[#173C32] hover:bg-[#FAF8F3]'
        : variant === 'ghost'
          ? 'text-[#465850] hover:bg-[#EFE9DA] hover:text-[#102B25]'
          : 'border border-[#173C32]/15 bg-[#EFE9DA]/80 text-[#102B25] hover:bg-[#EFE9DA]';

    const sizeStyles = size === 'sm' ? 'min-h-[36px] min-w-[36px]' : 'min-h-[42px] min-w-[42px]';

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center rounded-lg transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.95] disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173C32] cursor-pointer disabled:opacity-50 ${variantStyles} ${sizeStyles} ${className}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);
IconButton.displayName = 'IconButton';

/* ==========================================================================
   INPUTS & FORM CONTROLS
   ========================================================================== */

export const FieldLabel: React.FC<{
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ htmlFor, required, children, className = '' }) => (
  <label
    htmlFor={htmlFor}
    className={`block font-sans text-xs font-semibold text-[#102B25] mb-1.5 ${className}`}
  >
    {children}
    {required && (
      <span className="text-[#9E2A2B] ml-1" aria-hidden="true">
        *
      </span>
    )}
  </label>
);

export const FieldError: React.FC<{ message?: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <p className="mt-1.5 font-sans text-xs font-medium text-[#9E2A2B]" role="alert">
      {message}
    </p>
  );
};

const BASE_INPUT_CLASSES =
  'w-full rounded-lg border bg-white font-sans text-sm text-[#1B221F] placeholder:text-[#55665E] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#173C32]/20 focus:border-[#173C32] disabled:bg-[#EFE9DA] disabled:text-[#465850] disabled:cursor-not-allowed';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      leftIcon,
      rightElement,
      required,
      id,
      className = '',
      containerClassName = '',
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const inputId = id || autoId;

    return (
      <div className={containerClassName}>
        {label && (
          <FieldLabel htmlFor={inputId} required={required}>
            {label}
          </FieldLabel>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="absolute left-3 text-[#465850] pointer-events-none flex items-center">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={Boolean(error)}
            className={`${BASE_INPUT_CLASSES} min-h-[42px] py-2 ${leftIcon ? 'pl-9' : 'pl-3.5'} ${rightElement ? 'pr-10' : 'pr-3.5'} ${
              error ? 'border-[#9E2A2B] focus:border-[#9E2A2B] focus:ring-[#9E2A2B]/15' : 'border-[#252A28]/25'
            } ${className}`}
            {...props}
          />
          {rightElement && (
            <span className="absolute right-2.5 flex items-center">{rightElement}</span>
          )}
        </div>
        {hint && !error && <p className="mt-1.5 font-sans text-xs text-[#465850]">{hint}</p>}
        <FieldError message={error} />
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, required, id, rows = 3, className = '', containerClassName = '', ...props }, ref) => {
    const autoId = useId();
    const textareaId = id || autoId;

    return (
      <div className={containerClassName}>
        {label && (
          <FieldLabel htmlFor={textareaId} required={required}>
            {label}
          </FieldLabel>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          required={required}
          aria-invalid={Boolean(error)}
          className={`${BASE_INPUT_CLASSES} px-3.5 py-2.5 leading-relaxed ${
            error ? 'border-[#9E2A2B] focus:border-[#9E2A2B] focus:ring-[#9E2A2B]/15' : 'border-[#252A28]/25'
          } ${className}`}
          {...props}
        />
        {hint && !error && <p className="mt-1.5 font-sans text-xs text-[#465850]">{hint}</p>}
        <FieldError message={error} />
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  placeholder?: string;
  containerClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      options,
      placeholder,
      required,
      id,
      className = '',
      containerClassName = '',
      children,
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const selectId = id || autoId;

    return (
      <div className={containerClassName}>
        {label && (
          <FieldLabel htmlFor={selectId} required={required}>
            {label}
          </FieldLabel>
        )}
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={Boolean(error)}
          className={`${BASE_INPUT_CLASSES} min-h-[42px] px-3 py-2 ${
            error ? 'border-[#9E2A2B] focus:border-[#9E2A2B] focus:ring-[#9E2A2B]/15' : 'border-[#252A28]/25'
          } ${className}`}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        {hint && !error && <p className="mt-1.5 font-sans text-xs text-[#465850]">{hint}</p>}
        <FieldError message={error} />
      </div>
    );
  }
);
Select.displayName = 'Select';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, id, className = '', ...props }, ref) => {
    const autoId = useId();
    const checkId = id || autoId;

    return (
      <label
        htmlFor={checkId}
        className={`flex items-start gap-3 py-1 min-h-[40px] cursor-pointer select-none ${className}`}
      >
        <input
          ref={ref}
          id={checkId}
          type="checkbox"
          className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 shrink-0 rounded border-[#252A28]/30 text-[#173C32] accent-[#173C32] focus:ring-[#173C32]"
          {...props}
        />
        <span className="leading-snug">
          <span className="block font-sans text-sm font-medium text-[#252A28]">{label}</span>
          {description && (
            <span className="block font-sans text-xs text-[#465850] mt-0.5">{description}</span>
          )}
        </span>
      </label>
    );
  }
);
Checkbox.displayName = 'Checkbox';

/* ==========================================================================
   CARDS & STRUCTURAL SURFACES
   ========================================================================== */

export type CardVariant = 'ivory' | 'forest' | 'subtle' | 'outlined';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
}

const CARD_VARIANTS: Record<CardVariant, string> = {
  ivory: 'bg-[#FAF8F3] text-[#252A28] border border-[#173C32]/15 shadow-[0_1px_3px_rgba(16,43,37,0.06)]',
  forest: 'bg-[#102B25] text-[#FAF8F3] border border-[#173C32] shadow-[0_1px_3px_rgba(0,0,0,0.18)]',
  subtle: 'bg-[#EFE9DA]/85 text-[#252A28] border border-[#173C32]/15',
  outlined: 'bg-transparent text-[#252A28] border border-[#173C32]/20',
};

const CARD_PADDINGS: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-4 sm:p-6',
  lg: 'p-5 sm:p-8',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ variant = 'ivory', padding = 'none', className = '', children, ...props }, ref) => (
    <div
      ref={ref}
      className={`rounded-xl ${CARD_VARIANTS[variant]} ${CARD_PADDINGS[padding]} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
);
Card.displayName = 'Card';

export const CardHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, className = '' }) => (
  <div
    className={`px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#173C32]/14 flex flex-wrap items-center justify-between gap-3 ${className}`}
  >
    <div className="min-w-0 flex-1">
      <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#102B25] leading-snug truncate">
        {title}
      </h2>
      {subtitle && <p className="mt-0.5 font-sans text-xs text-[#465850]">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
  </div>
);

export const CardContent: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => <div className={`p-4 sm:p-6 ${className}`}>{children}</div>;

export const CardFooter: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[#173C32]/14 flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 ${className}`}
  >
    {children}
  </div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent' | 'alert';
  className?: string;
}> = ({ label, value, hint, icon, tone = 'default', className = '' }) => (
  <Card
    variant="ivory"
    padding="md"
    className={`transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-12px_rgba(16,43,37,0.16)] ${className}`}
  >
    <div className="flex items-center justify-between gap-2 sm:gap-3">
      <p className="font-sans text-xs font-medium text-[#465850]">{label}</p>
      {icon && (
        <span className="w-8 h-8 rounded-lg bg-[#EFE9DA] text-[#7A5E26] flex items-center justify-center shrink-0">
          {icon}
        </span>
      )}
    </div>
    <p
      className={`mt-2 sm:mt-2.5 font-serif text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight ${
        tone === 'alert'
          ? 'text-[#9E2A2B]'
          : tone === 'accent'
            ? 'text-[#173C32]'
            : 'text-[#102B25]'
      }`}
    >
      {value}
    </p>
    {hint && <p className="mt-1 sm:mt-1.5 font-sans text-xs text-[#465850] tabular-nums">{hint}</p>}
  </Card>
);

export const SectionHeading: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, className = '' }) => (
  <div
    className={`flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-[#173C32]/15 ${className}`}
  >
    <div className="min-w-0">
      <h1 className="font-serif text-2xl sm:text-4xl font-semibold tracking-tight text-[#102B25] text-balance leading-tight">
        {title}
      </h1>
      {subtitle && <p className="mt-1 sm:mt-1.5 font-sans text-xs sm:text-sm text-[#465850] max-w-2xl leading-relaxed">{subtitle}</p>}
    </div>
    {action && <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">{action}</div>}
  </div>
);

export const Divider: React.FC<{ tone?: 'subtle' | 'gold'; className?: string }> = ({
  tone = 'subtle',
  className = '',
}) => (
  <hr
    className={`border-0 border-t ${
      tone === 'gold' ? 'border-[#B89A5A]/45' : 'border-[#173C32]/15'
    } ${className}`}
  />
);
