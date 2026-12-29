import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastState } from '../context/ToastContext';
import type { ToastLevel } from '../types/book';

const LEVEL_STYLES: Record<
  ToastLevel,
  { icon: React.ComponentType<{ className?: string }>; colorVar: string }
> = {
  info: { icon: Info, colorVar: 'var(--accent)' },
  success: { icon: CheckCircle2, colorVar: 'var(--success)' },
  warning: { icon: AlertTriangle, colorVar: 'var(--warning)' },
  error: { icon: AlertCircle, colorVar: 'var(--danger)' },
};

export const ToastStack: React.FC = React.memo(() => {
  const { toasts, dismissToast } = useToastState();

  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="系统通知"
      aria-live="polite"
      className="fixed top-toast-safe right-4 z-[80] flex flex-col gap-2 max-w-[calc(100vw-2rem)] sm:max-w-sm pointer-events-none"
    >
      {toasts.map((item) => {
        const meta = LEVEL_STYLES[item.level] ?? LEVEL_STYLES.info;
        const Icon = meta.icon;
        return (
          <div
            key={item.id}
            role="status"
            className="pointer-events-auto animate-toast-in flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border ring-1 ring-inset ring-white/10 backdrop-blur-md text-xs sm:text-sm"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
              borderColor: 'var(--border-strong)',
              borderLeftWidth: '3px',
              borderLeftColor: meta.colorVar,
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `color-mix(in srgb, ${meta.colorVar} 14%, transparent)`,
                color: meta.colorVar,
              }}
            >
              <Icon className="w-3.5 h-3.5" />
            </span>
            <span className="flex-1 leading-snug">{item.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="关闭通知"
              className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors shrink-0 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
});
