import { useEffect, useRef, useState } from 'react';
import { Bell, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { RemnantWatch, WatchScheduleConfig } from '../../types/models';
import type { SizeFilterMode } from '../../lib/sizeFilter';
import { formatWatchSummary } from '../../lib/watchMatcher';

const BRAND_OPTIONS = [
  'Egger',
  'Kronospan',
  'Swiss Krono',
  'ARPA',
  'FENIX',
  'Luxeform',
  'RICCI',
  'Fundermax',
  'Gentas',
  'Інше',
];

interface WatchlistModalProps {
  isOpen: boolean;
  watches: RemnantWatch[];
  schedule: WatchScheduleConfig;
  nextAlarmAt: number | null;
  isCheckingNow: boolean;
  lastCheckMessage: string | null;
  onClose: () => void;
  onSaveWatches: (next: RemnantWatch[]) => void;
  onSaveSchedule: (next: WatchScheduleConfig) => void;
  onRunCheckNow: () => void;
  onApplyWatchFilter: (watch: RemnantWatch) => void;
}

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00A0]/g, '').replace(',', '.').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function WatchlistModal({
  isOpen,
  watches,
  schedule,
  nextAlarmAt,
  isCheckingNow,
  lastCheckMessage,
  onClose,
  onSaveWatches,
  onSaveSchedule,
  onRunCheckNow,
  onApplyWatchFilter,
}: WatchlistModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [brand, setBrand] = useState('');
  const [thickness, setThickness] = useState('');
  const [sizeMode, setSizeMode] = useState<SizeFilterMode>('min');
  const [lengthMm, setLengthMm] = useState('');
  const [widthMm, setWidthMm] = useState('');
  const [areaSqm, setAreaSqm] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const hasCriteria = Boolean(
    query.trim() ||
      brand ||
      parseOptionalNumber(thickness) !== null ||
      parseOptionalNumber(lengthMm) !== null ||
      parseOptionalNumber(widthMm) !== null ||
      parseOptionalNumber(areaSqm) !== null ||
      parseOptionalNumber(maxPrice) !== null,
  );

  const handleAddWatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasCriteria) return;
    const watch: RemnantWatch = {
      id:
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: label.trim(),
      enabled: true,
      query: query.trim(),
      brand,
      thickness: parseOptionalNumber(thickness),
      sizeMode,
      lengthMm: parseOptionalNumber(lengthMm),
      widthMm: parseOptionalNumber(widthMm),
      areaSqm: parseOptionalNumber(areaSqm),
      maxPrice: parseOptionalNumber(maxPrice),
      createdAt: Date.now(),
      lastMatchedCount: 0,
      lastMatchedAt: null,
    };
    onSaveWatches([watch, ...watches]);
    setLabel('');
    setQuery('');
    setBrand('');
    setThickness('');
    setLengthMm('');
    setWidthMm('');
    setAreaSqm('');
    setMaxPrice('');
  };

  const toggleWatch = (id: string) => {
    onSaveWatches(watches.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)));
  };

  const deleteWatch = (id: string) => {
    onSaveWatches(watches.filter((w) => w.id !== id));
  };

  const modeWord = sizeMode === 'max' ? 'до' : 'від';

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog watch-dialog"
      aria-labelledby="watch-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
    >
      <div className="dialog-header">
        <h1 id="watch-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bell size={18} />
          Відстеження залишків
        </h1>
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
        <div className="watch-schedule-box">
          <div className="watch-schedule-row">
            <label className="watch-check-label">
              <input
                type="checkbox"
                checked={schedule.enabled}
                onChange={(e) =>
                  onSaveSchedule({ ...schedule, enabled: e.target.checked })
                }
              />
              <span>Перевіряти прайс за розкладом</span>
            </label>

            <select
              className="select"
              style={{ width: 'auto' }}
              aria-label="Інтервал перевірки"
              value={schedule.intervalMinutes}
              onChange={(e) =>
                onSaveSchedule({
                  ...schedule,
                  enabled: true,
                  intervalMinutes: Number(e.target.value),
                })
              }
            >
              <option value={5}>Кожні 5 хв</option>
              <option value={15}>Кожні 15 хв</option>
              <option value={30}>Кожні 30 хв</option>
              <option value={60}>Щогодини</option>
              <option value={180}>Кожні 3 год</option>
              <option value={360}>Кожні 6 год</option>
              <option value={720}>Кожні 12 год</option>
              <option value={1440}>Раз на добу</option>
            </select>

            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onRunCheckNow}
              disabled={isCheckingNow}
            >
              <RefreshCw size={14} className={isCheckingNow ? 'spin' : undefined} />
              {isCheckingNow ? 'Перевірка…' : 'Перевірити зараз'}
            </button>
          </div>

          <div className="watch-schedule-meta">
            {schedule.lastCheckedAt ? (
              <span>
                Остання перевірка: {new Date(schedule.lastCheckedAt).toLocaleString('uk-UA')}
              </span>
            ) : (
              <span>Фонову перевірку ще не запускали.</span>
            )}
            {schedule.enabled && watches.some((w) => w.enabled) ? (
              nextAlarmAt ? (
                <span>
                  Наступна перевірка: {new Date(nextAlarmAt).toLocaleString('uk-UA')}
                </span>
              ) : (
                <span>Таймер активується…</span>
              )
            ) : schedule.enabled ? (
              <span>Додайте активне правило для запуску розкладу.</span>
            ) : (
              <span>Розклад вимкнено.</span>
            )}
            {schedule.lastError && (
              <span style={{ color: 'var(--red-text)' }}>Помилка: {schedule.lastError}</span>
            )}
            {lastCheckMessage && <span>{lastCheckMessage}</span>}
          </div>
        </div>

        <form className="watch-form" onSubmit={handleAddWatch}>
          <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>Додати правило пошуку</div>

          <div className="watch-form-grid">
            <input
              type="text"
              className="input"
              placeholder="Назва (напр. Стільниця на кухню)"
              aria-label="Назва правила"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="Код або ключові слова (напр. Egger H1180)"
              aria-label="Код товару або ключові слова"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="select"
              aria-label="Бренд"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
            >
              <option value="">Будь-який бренд</option>
              {BRAND_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="Товщина, мм (напр. 18)"
              aria-label="Товщина, мм"
              value={thickness}
              onChange={(e) => setThickness(e.target.value)}
            />
            <input
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="Ціна до, ₴"
              aria-label="Максимальна ціна, ₴"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>

          <div className="size-filter-row" style={{ borderTop: 'none', paddingTop: 0 }}>
            <div className="size-mode-group" role="radiogroup" aria-label="Режим розміру">
              <label className="size-mode-option">
                <input
                  type="radio"
                  name="watch-size-mode"
                  value="min"
                  checked={sizeMode === 'min'}
                  onChange={() => setSizeMode('min')}
                />
                <span>від</span>
              </label>
              <label className="size-mode-option">
                <input
                  type="radio"
                  name="watch-size-mode"
                  value="max"
                  checked={sizeMode === 'max'}
                  onChange={() => setSizeMode('max')}
                />
                <span>до</span>
              </label>
            </div>

            <input
              type="text"
              inputMode="numeric"
              className="input size-input"
              placeholder={`Довжина ${modeWord}, мм`}
              aria-label={`Довжина ${modeWord}, мм`}
              value={lengthMm}
              onChange={(e) => setLengthMm(e.target.value)}
            />
            <span className="size-sep">×</span>
            <input
              type="text"
              inputMode="numeric"
              className="input size-input"
              placeholder={`Ширина ${modeWord}, мм`}
              aria-label={`Ширина ${modeWord}, мм`}
              value={widthMm}
              onChange={(e) => setWidthMm(e.target.value)}
            />
            <span className="size-sep">•</span>
            <input
              type="text"
              inputMode="decimal"
              className="input size-input"
              placeholder={`Площа ${modeWord}, м²`}
              aria-label={`Площа ${modeWord}, м²`}
              value={areaSqm}
              onChange={(e) => setAreaSqm(e.target.value)}
            />

            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!hasCriteria}
              title={
                hasCriteria
                  ? 'Додати правило відстеження'
                  : 'Вкажіть хоча б один критерій (код/назву, бренд, товщину, розмір або ціну)'
              }
            >
              <Plus size={15} />
              Додати
            </button>
          </div>
        </form>

        <div className="watch-list">
          {watches.length === 0 ? (
            <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', textAlign: 'center', padding: '12px' }}>
              Список відстеження порожній. Додайте потрібний матеріал вище.
            </div>
          ) : (
            watches.map((w) => (
              <div key={w.id} className="watch-item">
                <label className="watch-item-main">
                  <input
                    type="checkbox"
                    checked={w.enabled}
                    onChange={() => toggleWatch(w.id)}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                      {w.label || formatWatchSummary(w)}
                    </div>
                    {w.label && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {formatWatchSummary(w)}
                      </div>
                    )}
                  </div>
                </label>

                <div className="watch-item-actions">
                  {w.lastMatchedCount > 0 && (
                    <span className="badge badge-green">Знайдено: {w.lastMatchedCount}</span>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onApplyWatchFilter(w)}
                    title="Показати відповідні товари в каталозі"
                  >
                    <Search size={13} />
                    Показати
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    onClick={() => deleteWatch(w.id)}
                    aria-label="Видалити правило"
                    title="Видалити"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={onClose}>
          Закрити
        </button>
      </div>
    </dialog>
  );
}
