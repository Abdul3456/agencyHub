import { Check, AlertCircle, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types/meridian';

interface ToastBarProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastBar({ toasts, onDismiss }: ToastBarProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
    >
      {toasts.slice(-3).map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg surface-bg border line-border shadow-[0_6px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)] transition-opacity duration-150"
        >
          {t.tone === 'success' && <Check className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0 mt-0.5" />}
          {t.tone === 'error' && <AlertCircle className="w-4 h-4 text-[#DC2626] dark:text-[#F87171] shrink-0 mt-0.5" />}
          {t.tone === 'warning' && <AlertCircle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0 mt-0.5" />}
          {(!t.tone || t.tone === 'default') && <Info className="w-4 h-4 ink-muted shrink-0 mt-0.5" />}

          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium ink-primary leading-snug">{t.title}</p>
            {t.description && (
              <p className="text-[12px] ink-muted leading-snug mt-0.5 truncate">{t.description}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded ink-muted hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
