import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Ocurrió un error inesperado al cargar este módulo.';
    if (error?.message) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
        if (parsed && typeof parsed.error === 'string') {
          if (parsed.error.toLowerCase().includes('permission') || parsed.error.toLowerCase().includes('insufficient')) {
            message =
              'No cuentas con autorización en la bóveda en la nube para realizar esta operación. Verifica que tu cuenta esté verificada y asignada como administrador.';
          } else {
            message = parsed.error;
          }
        }
      } catch {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-[#173C32]/20 bg-[#FAF8F3] p-8 max-w-xl mx-auto my-8 text-center shadow-xs">
          <div className="w-11 h-11 rounded-full bg-[#EFE9DA] text-[#7B2D26] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold text-[#102B25]">
            No se pudo completar la operación
          </h2>
          <p className="mt-2 text-sm text-[#465850] leading-relaxed">{this.state.message}</p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 rounded-md bg-[#173C32] px-4 py-2 text-sm font-medium text-[#FAF8F3] hover:bg-[#102B25] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reintentar</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
