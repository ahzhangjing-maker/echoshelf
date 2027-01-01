import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { resolveLocale, translate } from '../i18n';
import { BrandLogo } from './BrandLogo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset?: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onReset?: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : '',
    };
  }

  componentDidCatch(error: unknown): void {
    console.error('[EchoShelf] Caught UI exception:', error);
  }

  render() {
    if (this.state.hasError) {
      const locale = resolveLocale('auto');
      const fallbackMessage =
        this.state.message || translate(locale, 'errorBoundary.unexpectedError');
      return (
        <div
          role="alert"
          className="rounded-3xl border p-8 text-center space-y-3 max-w-lg mx-auto mt-10"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-center justify-center gap-2">
            <BrandLogo size={34} decorative />
            <AlertTriangle className="w-6 h-6 text-[var(--accent-text)]" />
          </div>
          <h2 className="font-serif-editorial text-lg font-bold">
            {translate(locale, 'errorBoundary.title')}
          </h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {fallbackMessage}
            {translate(locale, 'errorBoundary.dataSafeNote')}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              this.props.onReset?.();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{translate(locale, 'errorBoundary.recoverBtn')}</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
