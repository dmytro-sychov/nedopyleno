import { useState, type DragEvent } from 'react';
import { FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';

interface EmptyStateProps {
  isAcquiring: boolean;
  onAcquireAuto: () => void;
  onPickLocalFile: () => void;
  onDropFile: (file: File) => void;
}

export function EmptyState({
  isAcquiring,
  onAcquireAuto,
  onPickLocalFile,
  onDropFile,
}: EmptyStateProps) {
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      onDropFile(file);
    }
  };

  return (
    <div
      className={`empty-state ${dragging ? 'dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <FileSpreadsheet size={48} style={{ color: 'var(--accent)' }} />
      <h2 style={{ margin: 0 }}>Каталог залишків ВіЯр</h2>
      <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '520px' }}>
        Автоматично завантажте актуальний прайс залишків для вашого вибраного міста на{' '}
        <strong>viyar.ua</strong> або перетягніть сюди локальний файл <code>.xlsx</code>.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onAcquireAuto}
          disabled={isAcquiring}
        >
          <RefreshCw size={16} className={isAcquiring ? 'spin' : undefined} />
          {isAcquiring ? 'Завантаження з viyar.ua…' : 'Завантажити залишки з viyar.ua'}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onPickLocalFile}
          disabled={isAcquiring}
        >
          <Upload size={16} />
          Вибрати файл .xlsx
        </button>
      </div>
    </div>
  );
}
