import { Pause, Play, X } from 'lucide-react';
import type { BulkEnrichmentState } from '../../lib/enrichmentQueue';

interface BulkProgressBarProps {
  state: BulkEnrichmentState;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export function BulkProgressBar({
  state,
  onPause,
  onResume,
  onCancel,
}: BulkProgressBarProps) {
  if (state.status === 'idle' || state.total === 0) return null;

  const pct = Math.min(100, Math.round((state.completed / state.total) * 100));

  return (
    <div className="status-banner" role="status" aria-live="polite">
      <span>
        Оновлення даних із сайту: <strong>{state.completed}</strong> / {state.total} ({pct}%)
        {state.failed > 0 ? ` • помилок: ${state.failed}` : ''}
      </span>

      <div className="progress-track" aria-hidden="true">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div style={{ display: 'flex', gap: '6px' }}>
        {state.status === 'running' ? (
          <button type="button" className="btn btn-sm" onClick={onPause}>
            <Pause size={14} />
            Пауза
          </button>
        ) : (
          <button type="button" className="btn btn-sm btn-primary" onClick={onResume}>
            <Play size={14} />
            Продовжити
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={onCancel}>
          <X size={14} />
          Скасувати
        </button>
      </div>
    </div>
  );
}
