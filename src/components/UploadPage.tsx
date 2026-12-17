import { useCallback, useEffect, useRef, useState } from 'react';
import { useExtraction } from '../stores/extractionStore';
import { enabledRows } from '../stores/extractionStore';
import { logWarn } from '../lib/log';

/**
 * Upload / Scan page (spec 2.1): drag-and-drop, file picker, clipboard paste,
 * mobile camera capture. Validation + OCR progress live here.
 */
export function UploadPage({ onDone }: { onDone: (route: string) => void }) {
  const ex = useExtraction();
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    (file: File | Blob | null | undefined) => {
      if (!file) return;
      void ex.setFile(file);
    },
    [ex],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
      if (item) {
        const f = item.getAsFile();
        if (f) {
          logWarn('upload', 'Image pasted from clipboard');
          handleFile(f);
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  const ready = ex.status === 'ready';
  const working = ex.status === 'validating' || ex.status === 'ocr' || ex.status === 'parsing';

  return (
    <section className="page-enter" aria-label="Upload and scan">
      <h1>Upload a tracklist image</h1>
      <p className="muted">
        Album back covers, playlist screenshots, posters, social posts, handwritten setlists —
        everything is processed in YOUR browser. No upload server exists.
      </p>

      <div
        className={`dropzone ${drag ? 'drag' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="Drop an image here or activate to browse files"
        onClick={() => fileInput.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileInput.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
      >
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <circle cx="9" cy="9" r="2" />
          <path d="M21 15l-5-5-9 9" />
        </svg>
        <div style={{ fontWeight: 600 }}>Drop an image here, click to browse, paste from clipboard, or snap with your camera</div>
        <div className="small muted">
          JPG · PNG · WEBP · BMP · HEIC — max 15 MB — min 480×480 px
        </div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <button onClick={(e) => { e.stopPropagation(); fileInput.current?.click(); }}>Choose file</button>
          <button onClick={(e) => { e.stopPropagation(); cameraInput.current?.click(); }}>Use camera</button>
        </div>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp,image/heic,image/*"
        className="sr-only"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => handleFile(e.target.files?.[0])}
        aria-hidden="true"
      />

      {ex.error && (
        <div className="card" role="alert" style={{ borderColor: 'var(--danger-text)' }}>
          <strong style={{ color: 'var(--danger-text)' }}>Could not use this image</strong>
          <p className="small">{ex.error}</p>
        </div>
      )}

      {(ex.imagePreview || working) && (
        <div className="card">
          <div className="spread">
            <div>
              <h2 style={{ marginBottom: 4 }}>{ex.imageName ?? 'Image'}</h2>
              <div className="small muted">
                {ex.imageWidth}×{ex.imageHeight} px · {((ex.imageSizeBytes ?? 0) / 1024 / 1024).toFixed(2)} MB
              </div>
            </div>
            {ready && (
              <div className="row">
                <button onClick={() => onDone('/tracks')}>Review {ex.rows.length} tracks →</button>
                <button
                  className="btn-primary"
                  onClick={() => {
                    onDone('/search');
                    setTimeout(() => window.dispatchEvent(new CustomEvent('snaptrack:start-search')), 50);
                  }}
                >
                  Search {enabledRows().length} tracks now
                </button>
              </div>
            )}
          </div>
          {ex.imagePreview && (
            <img
              src={ex.imagePreview}
              alt="Uploaded tracklist preview"
              style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 10, marginTop: 12, display: 'block' }}
            />
          )}
          {working && (
            <div style={{ marginTop: 14 }}>
              <div className="spread small muted">
                <span>{ex.phase}</span>
                <span>{ex.pct}%</span>
              </div>
              <div className="progressbar" role="progressbar" aria-valuenow={ex.pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${ex.pct}%` }} />
              </div>
            </div>
          )}
          {ex.ocrPasses.length > 0 && (
            <ul className="small muted" style={{ marginTop: 10, marginBottom: 0 }}>
              {ex.ocrPasses.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          )}
          {ready && (
            <p className="small muted" style={{ marginTop: 10 }}>
              OCR finished — check the editable table next. Low-confidence rows are marked so you know what to verify.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
