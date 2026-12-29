import type React from 'react';
import { Loader2 } from 'lucide-react';
import type { SourceHealthResult } from '../utils/sourceHealth';

interface SourceHealthBadgeProps {
  health?: SourceHealthResult;
  compact?: boolean;
}

function formatCheckedTime(checkedAt?: number): string {
  if (!checkedAt) return '';
  try {
    return ` · ${new Date(checkedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })}`;
  } catch {
    return '';
  }
}

export const SourceHealthBadge: React.FC<SourceHealthBadgeProps> = ({ health, compact = false }) => {
  if (!health || health.status === 'idle') return null;

  const checkedSuffix = formatCheckedTime(health.checkedAt);

  if (health.status === 'checking') {
    return (
      <span
        role="status"
        aria-label="正在检测连通性"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
      >
        <Loader2 className="w-2.5 h-2.5 animate-spin" />
        {!compact && <span>检测中</span>}
      </span>
    );
  }

  if (health.status === 'ok') {
    const label = typeof health.latencyMs === 'number' ? `${health.latencyMs}ms` : '可用';
    const title = `连接正常 (${label})${checkedSuffix}`;
    return (
      <span
        role="status"
        aria-label={title}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium font-tabular shrink-0 text-emerald-700 dark:text-emerald-300"
        style={{ backgroundColor: 'rgba(16, 185, 129, 0.14)' }}
        title={title}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  if (health.status === 'timeout') {
    const title = `${health.message || '连接超时'}${checkedSuffix}`;
    return (
      <span
        role="status"
        aria-label={title}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 text-amber-800 dark:text-amber-300"
        style={{ backgroundColor: 'rgba(245, 158, 11, 0.16)' }}
        title={title}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        <span>{compact ? '超时' : '连接超时'}</span>
      </span>
    );
  }

  const label = health.httpStatus ? `异常 ${health.httpStatus}` : '不可用';
  const title = `${health.message || '无法连接'}${checkedSuffix}`;
  return (
    <span
      role="status"
      aria-label={title}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 text-red-700 dark:text-red-300"
      style={{ backgroundColor: 'rgba(239, 68, 68, 0.14)' }}
      title={title}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
