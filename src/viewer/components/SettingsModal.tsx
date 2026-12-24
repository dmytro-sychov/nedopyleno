import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import type { ExtensionSettings, ThemePreference } from '../../types/models';

const REPO_URL = 'https://github.com/dmytro-sychov/nedopyleno';
const ISSUES_URL = 'https://github.com/dmytro-sychov/nedopyleno/issues';

interface SettingsModalProps {
  isOpen: boolean;
  settings: ExtensionSettings;
  storageStats: {
    rowCount: number;
    enrichedCount: number;
    workbookFetchedAt: number | null;
  };
  onClose: () => void;
  onSave: (next: ExtensionSettings) => void;
  onClearEnriched: () => Promise<void>;
  onClearAll: () => Promise<void>;
}

export function SettingsModal({
  isOpen,
  settings,
  storageStats,
  onClose,
  onSave,
  onClearEnriched,
  onClearAll,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ExtensionSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleSave = () => {
    onSave({
      ...draft,
      cacheTtlHours: Math.max(1, Math.min(720, Number(draft.cacheTtlHours) || 24)),
      enrichmentConcurrency: Math.max(1, Math.min(4, Number(draft.enrichmentConcurrency) || 2)),
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
    >
      <div className="dialog-header">
        <h1 id="settings-title">Налаштування</h1>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          onClick={onClose}
          aria-label="Закрити"
        >
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        <label className="form-row">
          <span>Тема оформлення</span>
          <select
            className="select"
            value={draft.theme}
            onChange={(e) => setDraft({ ...draft, theme: e.target.value as ThemePreference })}
          >
            <option value="system">Як у системі</option>
            <option value="light">Світла</option>
            <option value="dark">Темна</option>
          </select>
        </label>

        <label className="form-row">
          <span>Термін зберігання кешу (годин)</span>
          <input
            type="number"
            min={1}
            max={720}
            className="input"
            value={draft.cacheTtlHours}
            onChange={(e) => setDraft({ ...draft, cacheTtlHours: Number(e.target.value) })}
          />
        </label>

        <label className="form-row">
          <span>Одночасних запитів до сайту (1–4)</span>
          <input
            type="number"
            min={1}
            max={4}
            className="input"
            value={draft.enrichmentConcurrency}
            onChange={(e) =>
              setDraft({ ...draft, enrichmentConcurrency: Number(e.target.value) })
            }
          />
        </label>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-subtle)',
            fontSize: '0.8125rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div>
            Збережено в IndexedDB: <strong>{storageStats.rowCount}</strong> рядків залишків,{' '}
            <strong>{storageStats.enrichedCount}</strong> товарів із сайту.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" className="btn btn-sm" onClick={() => void onClearEnriched()}>
              <Trash2 size={14} />
              Очистити кеш товарів
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void onClearAll()}>
              <Trash2 size={14} />
              Очистити весь кеш
            </button>
          </div>
        </div>

        <div className="about-box">
          <div>
            <strong>Недопилено</strong> • v
            {typeof chrome !== 'undefined' && chrome.runtime?.getManifest
              ? chrome.runtime.getManifest().version
              : '1.0.0'}
          </div>
          <div className="about-links">
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="about-link">
              GitHub <ExternalLink size={12} />
            </a>
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className="about-link">
              Повідомити про помилку <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={onClose}>
          Скасувати
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSave}>
          Зберегти
        </button>
      </div>
    </dialog>
  );
}
