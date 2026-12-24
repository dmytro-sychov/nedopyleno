import { ChevronDown, RotateCcw, Ruler, Search } from 'lucide-react';
import type { SizeFilterMode } from '../../lib/sizeFilter';

export type SortOption =
  | 'default'
  | 'excel_price_asc'
  | 'excel_price_desc'
  | 'unit_price_asc'
  | 'unit_price_desc'
  | 'site_price_asc'
  | 'site_price_desc'
  | 'savings_desc'
  | 'pieces_desc';

export type EnrichmentFilter = 'all' | 'enriched' | 'pending' | 'fuzzy' | 'not_found';

export interface FilterState {
  query: string;
  section: string;
  brand: string;
  thickness: string;
  enrichment: EnrichmentFilter;
  sort: SortOption;
  sizeMode: SizeFilterMode;
  minLength: string;
  minWidth: string;
  minArea: string;
}

interface FilterBarProps {
  filters: FilterState;
  sections: string[];
  brands: string[];
  thicknesses: number[];
  onChange: (next: FilterState) => void;
  onReset: () => void;
}

export function FilterBar({
  filters,
  sections,
  brands,
  thicknesses,
  onChange,
  onReset,
}: FilterBarProps) {
  const update = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    onChange({ ...filters, [key]: value });
  };

  const hasSizeValues = Boolean(
    filters.minLength.trim() || filters.minWidth.trim() || filters.minArea.trim(),
  );
  const modeWord = filters.sizeMode === 'max' ? 'до' : 'від';

  return (
    <section className="filter-panel" aria-label="Пошук та фільтри">
      <div className="filter-bar">
      <div className="field-wrap">
        <Search size={16} className="field-icon" />
        <input
          type="search"
          className="input input-with-icon"
          placeholder="Пошук: код товару, назва, розмір…"
          aria-label="Пошук товарів"
          value={filters.query}
          onChange={(e) => update('query', e.target.value)}
        />
      </div>

      <select
        className="select"
        aria-label="Розділ"
        value={filters.section}
        onChange={(e) => update('section', e.target.value)}
      >
        <option value="">Усі розділи</option>
        {sections.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>

      <select
        className="select"
        aria-label="Бренд"
        value={filters.brand}
        onChange={(e) => update('brand', e.target.value)}
      >
        <option value="">Усі бренди</option>
        {brands.map((b) => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
      </select>

      <select
        className="select"
        aria-label="Товщина"
        value={filters.thickness}
        onChange={(e) => update('thickness', e.target.value)}
      >
        <option value="">Усі товщини</option>
        {thicknesses.map((t) => (
          <option key={t} value={String(t)}>
            {t} мм
          </option>
        ))}
      </select>

      <select
        className="select"
        aria-label="Статус сайту"
        value={filters.enrichment}
        onChange={(e) => update('enrichment', e.target.value as EnrichmentFilter)}
      >
        <option value="all">Усі статуси</option>
        <option value="enriched">З даними сайту</option>
        <option value="pending">Ще не завантажено</option>
        <option value="fuzzy">Неточний збіг</option>
        <option value="not_found">Не знайдено</option>
      </select>

      <select
        className="select"
        aria-label="Сортування"
        value={filters.sort}
        onChange={(e) => update('sort', e.target.value as SortOption)}
      >
        <option value="default">За замовчуванням</option>
        <option value="excel_price_asc">Ціна залишку: зростання</option>
        <option value="excel_price_desc">Ціна залишку: спадання</option>
        <option value="unit_price_asc">Ціна за м²/м.п.: зростання</option>
        <option value="unit_price_desc">Ціна за м²/м.п.: спадання</option>
        <option value="site_price_asc">Ціна сайту: зростання</option>
        <option value="site_price_desc">Ціна сайту: спадання</option>
        <option value="savings_desc">Найбільша вигода (%)</option>
        <option value="pieces_desc">Кількість шматків</option>
      </select>

      <button type="button" className="btn" onClick={onReset} title="Скинути фільтри">
        <RotateCcw size={15} />
        Скинути
      </button>
      </div>

      <details className="size-filter-details">
        <summary className="size-filter-summary">
          <span className="size-filter-label">
            <Ruler size={15} />
            Фільтр за розміром
          </span>
          {hasSizeValues && (
            <span className="badge badge-accent">Активний</span>
          )}
          <ChevronDown size={15} className="size-chevron" />
        </summary>

        <div className="size-filter-row" aria-label="Фільтр за потрібним розміром">
          <div className="size-mode-group" role="radiogroup" aria-label="Режим фільтра розміру">
            <label className="size-mode-option">
              <input
                type="radio"
                name="size-filter-mode"
                value="min"
                checked={filters.sizeMode === 'min'}
                onChange={() => update('sizeMode', 'min')}
              />
              <span>від</span>
            </label>
            <label className="size-mode-option">
              <input
                type="radio"
                name="size-filter-mode"
                value="max"
                checked={filters.sizeMode === 'max'}
                onChange={() => update('sizeMode', 'max')}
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
            value={filters.minLength}
            onChange={(e) => update('minLength', e.target.value)}
          />

          <span className="size-sep" aria-hidden="true">×</span>

          <input
            type="text"
            inputMode="numeric"
            className="input size-input"
            placeholder={`Ширина ${modeWord}, мм`}
            aria-label={`Ширина ${modeWord}, мм`}
            value={filters.minWidth}
            onChange={(e) => update('minWidth', e.target.value)}
          />

          <span className="size-sep" aria-hidden="true">•</span>

          <input
            type="text"
            inputMode="decimal"
            className="input size-input"
            placeholder={`Площа ${modeWord}, м²`}
            aria-label={`Площа ${modeWord}, м²`}
            value={filters.minArea}
            onChange={(e) => update('minArea', e.target.value)}
          />
        </div>
      </details>
    </section>
  );
}
