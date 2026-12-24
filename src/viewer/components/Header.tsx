import {
  Bell,
  FileSpreadsheet,
  Moon,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
  SunMoon,
  Upload,
} from 'lucide-react';
import type { ThemePreference, WorkbookRecord } from '../../types/models';

interface HeaderProps {
  workbook: WorkbookRecord | null;
  isAcquiring: boolean;
  isBulkRunning: boolean;
  theme: ThemePreference;
  activeWatchCount: number;
  onReloadExcel: () => void;
  onPickLocalFile: () => void;
  onEnrichSheet: () => void;
  onOpenWatchlist: () => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

export function Header({
  workbook,
  isAcquiring,
  isBulkRunning,
  theme,
  activeWatchCount,
  onReloadExcel,
  onPickLocalFile,
  onEnrichSheet,
  onOpenWatchlist,
  onCycleTheme,
  onOpenSettings,
}: HeaderProps) {
  const themeLabel =
    theme === 'light' ? 'Світла тема' : theme === 'dark' ? 'Темна тема' : 'Системна тема';

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : SunMoon;

  return (
    <header className="top-header">
      <div className="brand-block">
        <img src="icons/icon-48.png" alt="" className="brand-logo" width={36} height={36} />
        <div>
          <h1 className="brand-title">Недопилено</h1>
          <div className="brand-meta">
            {workbook ? (
              <>
                <span>
                  Місто: <strong>{workbook.cityName || workbook.cityKey || 'Невідомо'}</strong>
                </span>
                <span>•</span>
                <span>
                  Файл: <FileSpreadsheet size={13} style={{ verticalAlign: '-2px' }} />{' '}
                  {workbook.filename}
                </span>
                <span>•</span>
                <span>
                  Оновлено: {new Date(workbook.fetchedAt).toLocaleString('uk-UA')}
                </span>
              </>
            ) : (
              <span>Завантажте прайс залишків з viyar.ua або локальний .xlsx</span>
            )}
          </div>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onReloadExcel}
          disabled={isAcquiring}
        >
          <RefreshCw size={16} className={isAcquiring ? 'spin' : undefined} />
          {isAcquiring ? 'Завантаження…' : 'Перезавантажити Excel'}
        </button>

        <button type="button" className="btn" onClick={onPickLocalFile} disabled={isAcquiring}>
          <Upload size={16} />
          Локальний .xlsx
        </button>

        {workbook && (
          <button
            type="button"
            className="btn"
            onClick={onEnrichSheet}
            disabled={isBulkRunning}
          >
            <Sparkles size={16} />
            Оновити весь аркуш
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onOpenWatchlist}
          title="Відстеження потрібних залишків за розкладом"
        >
          <Bell size={16} />
          Відстеження
          {activeWatchCount > 0 && <span className="tab-count">{activeWatchCount}</span>}
        </button>

        <button
          type="button"
          className="btn btn-icon"
          onClick={onCycleTheme}
          title={themeLabel}
          aria-label={themeLabel}
        >
          <ThemeIcon size={17} />
        </button>

        <button
          type="button"
          className="btn btn-icon"
          onClick={onOpenSettings}
          title="Налаштування"
          aria-label="Налаштування"
        >
          <Settings size={17} />
        </button>
      </div>
    </header>
  );
}
