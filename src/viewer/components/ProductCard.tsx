import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageOff,
  RefreshCw,
  Scissors,
} from 'lucide-react';
import type { EnrichedProduct, ProductGroup } from '../../types/models';
import {
  computeSavingsPercent,
  convertSitePriceToExcelUnit,
  formatUah,
} from '../../lib/pricing';

interface ProductCardProps {
  group: ProductGroup;
  enriched: EnrichedProduct | undefined;
  isLoading: boolean;
  showSheetTags: boolean;
  onRefresh: (productCode: string) => void;
}

export function ProductCard({
  group,
  enriched,
  isLoading,
  showSheetTags,
  onRefresh,
}: ProductCardProps) {
  const [imgIdx, setImgIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const images = enriched?.images ?? [];
  const safeIdx = images.length > 0 ? imgIdx % images.length : 0;
  const activeImg = images[safeIdx] ?? null;

  const convertedSite = convertSitePriceToExcelUnit(group, enriched);
  const savingsPct = computeSavingsPercent(group, enriched);
  const targetUrl =
    enriched?.productUrl ??
    enriched?.searchUrl ??
    `https://viyar.ua/ua/search?page=1&q=${encodeURIComponent(group.productCode)}`;

  const visibleRemnants = expanded ? group.remnants : group.remnants.slice(0, 4);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(group.productCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard permissions error
    }
  };

  return (
    <article className="product-card">
      <div className="card-media">
        {activeImg && !imgFailed ? (
          <img
            src={activeImg}
            alt={group.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="media-placeholder">
            <ImageOff size={28} />
            <span>{isLoading ? 'Завантаження фото…' : 'Фото відсутнє'}</span>
          </div>
        )}

        {images.length > 1 && !imgFailed && (
          <>
            <button
              type="button"
              className="media-nav prev"
              aria-label="Попереднє фото"
              onClick={() => setImgIdx((i) => (i - 1 + images.length) % images.length)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="media-nav next"
              aria-label="Наступне фото"
              onClick={() => setImgIdx((i) => (i + 1) % images.length)}
            >
              <ChevronRight size={16} />
            </button>
            <div className="media-dots" aria-hidden="true">
              {images.slice(0, 6).map((url, idx) => (
                <span key={url} className={`media-dot ${idx === safeIdx ? 'active' : ''}`} />
              ))}
            </div>
          </>
        )}

        <div className="card-badges-overlay">
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            {group.brand !== 'Інше' && <span className="badge badge-accent">{group.brand}</span>}
            {group.thicknesses.length > 0 && (
              <span className="badge">{group.thicknesses.join('/')} мм</span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            {savingsPct !== null && savingsPct > 0 && (
              <span
                className="badge badge-green"
                title={`Дешевше на ${savingsPct}% за ${group.unitLabel} відносно ціни сайту`}
              >
                -{savingsPct}%
              </span>
            )}
            {savingsPct !== null && savingsPct < 0 && (
              <span
                className="badge badge-amber"
                title={`Дорожче на ${Math.abs(savingsPct)}% за ${group.unitLabel} відносно ціни сайту`}
              >
                +{Math.abs(savingsPct)}%
              </span>
            )}
            {enriched?.matchStatus === 'fuzzy' && (
              <span className="badge badge-amber">Неточний збіг</span>
            )}
            {enriched?.matchStatus === 'not_found' && (
              <span className="badge badge-red">Не знайдено</span>
            )}
            {enriched?.matchStatus === 'error' && (
              <span className="badge badge-red">Помилка</span>
            )}
          </div>
        </div>
      </div>

      <div className="card-body">
        <div className="card-meta-row">
          <button
            type="button"
            className="code-chip"
            onClick={handleCopyCode}
            title="Копіювати код товару"
          >
            {copied ? (
              <>
                <Check size={11} style={{ verticalAlign: '-1px' }} /> {group.productCode}
              </>
            ) : (
              `Код: ${group.productCode}`
            )}
          </button>

          {group.sections.map((sec) => (
            <span key={sec} className="badge">
              {sec}
            </span>
          ))}

          {showSheetTags &&
            group.sheets.map((sh) => (
              <span key={sh} className="badge badge-amber">
                {sh}
              </span>
            ))}

          {enriched?.hasNetSize && (
            <span
              className="badge badge-blue"
              title={enriched.netSizeTooltip ?? undefined}
            >
              <Scissors size={11} />
              {enriched.netSizeLabel ?? 'Чистий розмір'}
            </span>
          )}
        </div>

        <h2 className="card-title">{group.name}</h2>

        <div className="price-box">
          <div>
            <div className="price-label">Залишок (від)</div>
            <div className="price-value">
              {group.minUnitPrice !== null
                ? `${formatUah(group.minUnitPrice)} / ${group.unitLabel}`
                : formatUah(group.minPrice)}
            </div>
          </div>
          <div>
            <div className="price-label">Ціна на сайті</div>
            <div className="price-value">
              {convertedSite ? (
                <>
                  {formatUah(convertedSite.unitPrice)} / {convertedSite.unitLabel}
                  {convertedSite.wasConverted && (
                    <div className="price-label">
                      {formatUah(convertedSite.originalPrice)}
                      {convertedSite.originalMeasure ? ` / ${convertedSite.originalMeasure}` : ''}
                    </div>
                  )}
                </>
              ) : enriched?.price !== null && enriched?.price !== undefined ? (
                <>
                  {formatUah(enriched.price)}
                  {enriched.measure ? ` / ${enriched.measure}` : ''}
                </>
              ) : isLoading ? (
                'Оновлення…'
              ) : (
                '—'
              )}
            </div>
          </div>
        </div>

        <div className="remnants-list" aria-label="Доступні шматки">
          {visibleRemnants.map((r) => (
            <div key={r.id} className="remnant-item">
              <div className="remnant-top">
                <span>{r.dimensionsLabel}</span>
                <span>{formatUah(r.price)}</span>
              </div>
              <div className="remnant-sub">
                <span>
                  {r.quantity} шт
                  {r.areaOrLength !== null ? ` • ${r.areaOrLength} ${r.unitLabel}` : ''}
                  {r.unitPrice !== null ? ` • ${formatUah(r.unitPrice)}/${r.unitLabel}` : ''}
                </span>
                {showSheetTags && <span>{r.sheetName}</span>}
              </div>
              {r.barcode && (
                <div className="remnant-sub">
                  <span>{r.barcode}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        {group.remnants.length > 4 && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded
              ? 'Згорнути список'
              : `Показати ще ${group.remnants.length - 4} (усього ${group.remnants.length})`}
          </button>
        )}
      </div>

      <footer className="card-footer">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onRefresh(group.productCode)}
          disabled={isLoading}
        >
          <RefreshCw size={14} className={isLoading ? 'spin' : undefined} />
          Оновити
        </button>

        <a
          href={targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm btn-primary"
        >
          {enriched?.productUrl ? 'Відкрити на сайті' : 'Пошук на сайті'}
          <ExternalLink size={14} />
        </a>
      </footer>
    </article>
  );
}
