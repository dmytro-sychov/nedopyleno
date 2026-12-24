import { RotateCcw, Search } from 'lucide-react';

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

  return (
    <section className="filter-bar" aria-label="Пошук та фільтри">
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
    </section>
  );
}
