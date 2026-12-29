import type React from 'react';
import { Loader2 } from 'lucide-react';
import type { SourceHealthResult } from '../utils/sourceHealth';

interface SourceHealthBadgeProps {
  health?: SourceHealthResult;
  compact?: boolean;
}

export const SourceHealthBadge: React.FC<SourceHealthBadgeProps> = ({ health, compact = false }) => {
  if (!health || health.status === 'idle') return null;

  if (health.status === 'checking') {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
      >
        <Loader2 className="w-2.5 h-2.5 animate-spin" />
        {!compact && <span>检测中</span>}
      </span>
    );
  }

  if (health.status === 'ok') {
    const label = health.latencyMs ? `${health.latencyMs}ms` : '可用';
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
        style={{
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
          color: 'rgb(5, 150, 105)',
        }}
        title={`连接正常 (${label})`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        <span>{label}</span>
      </span>
    );
  }

  if (health.status === 'timeout') {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
        style={{
          backgroundColor: 'rgba(245, 158, 11, 0.16)',
          color: 'rgb(180, 83, 9)',
        }}
        title={health.message || '连接超时'}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        <span>{compact ? '超时' : '连接超时'}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
      style={{
        backgroundColor: 'rgba(239, 68, 68, 0.14)',
        color: 'rgb(185, 28, 28)',
      }}
      title={health.message || '无法连接'}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
      <span>{health.httpStatus ? `异常 ${health.httpStatus}` : '不可用'}</span>
    </span>
  );
};
