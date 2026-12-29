import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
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
      message: error instanceof Error ? error.message : '页面渲染时发生意外异常',
    };
  }

  componentDidCatch(error: unknown): void {
    console.error('[EchoShelf] Caught UI exception:', error);
  }

  render() {
    if (this.state.hasError) {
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
          <h2 className="font-serif-editorial text-lg font-bold">EchoShelf · 回声视图遇到意外异常</h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {this.state.message}（你的本地书籍、播放进度和笔记均已安全保留）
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
            <span>恢复视图</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
