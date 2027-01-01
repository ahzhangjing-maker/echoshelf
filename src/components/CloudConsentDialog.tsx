import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  type CloudConsentRequest,
  setCloudConsentHandler,
} from '../utils/cloudConsent';

interface PendingConsent {
  req: CloudConsentRequest;
  resolve: (accepted: boolean) => void;
}

export const CloudConsentDialog: React.FC = () => {
  const { t } = useEchoShelf();
  const [queue, setQueue] = useState<PendingConsent[]>([]);
  const queueRef = useRef<PendingConsent[]>([]);
  queueRef.current = queue;
  const current = queue[0] ?? null;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setCloudConsentHandler(
      (req) =>
        new Promise<boolean>((resolve) => {
          setQueue((prev) => [...prev, { req, resolve }]);
        })
    );
    return () => {
      setCloudConsentHandler(null);
      for (const item of queueRef.current) {
        item.resolve(false);
      }
    };
  }, []);

  const settleCurrent = (accepted: boolean) => {
    if (!current) return;
    current.resolve(accepted);
    setQueue((prev) => prev.slice(1));
  };

  useModalEscape(Boolean(current), () => settleCurrent(false));
  useModalFocusTrap(Boolean(current), dialogRef);

  useEffect(() => {
    if (current) {
      const timer = window.setTimeout(() => cancelBtnRef.current?.focus(), 0);
      return () => window.clearTimeout(timer);
    }
  }, [current]);

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.45)', backdropFilter: 'blur(4px)' }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cloud-consent-title"
        aria-describedby="cloud-consent-desc"
        className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-coral) 12%, var(--bg-app))',
              color: 'var(--brand-coral)',
            }}
          >
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 id="cloud-consent-title" className="text-sm font-semibold">
              {t('cloudConsent.title')}
            </h2>
            <p
              id="cloud-consent-desc"
              className="text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('cloudConsent.sendingPrefix')}{' '}
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {current.req.serviceLabel}
              </span>{' '}
              <span className="font-mono text-[11px]">({current.req.host})</span>{' '}
              {t('cloudConsent.sendingSuffix')}
            </p>
          </div>
        </div>

        <div
          className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          · {current.req.dataSummary}
        </div>

        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {t('cloudConsent.localFirstFootnote')}
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={() => settleCurrent(false)}
            className="px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-secondary)',
            }}
          >
            {t('cloudConsent.rejectBtn')}
          </button>
          <button
            type="button"
            onClick={() => settleCurrent(true)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {t('cloudConsent.allowBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
