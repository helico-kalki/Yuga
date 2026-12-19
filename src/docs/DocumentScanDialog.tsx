/**
 * Web document scanner dialog.
 *
 * Uses the device camera (getUserMedia) when available and falls back to
 * picking image files. Every platform gets the same flow: live preview,
 * capture one or more pages, optional local AI enhancement, then insert them
 * as scanned page images.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, FileUp, Loader2, ScanLine, Sparkles, Trash2, X } from 'lucide-react';
import { tr } from '../lib/i18n';
import {
  scanVariantsFromCanvas,
  scanVariantsFromFile,
  type ScannedPage,
  type ScanVariants,
} from './docScan';

type Props = {
  onClose: () => void;
  onScanned: (pages: ScannedPage[]) => void;
  /** Close right after this many pages (used by single-image inserts). */
  maxPages?: number;
};

type DialogPage = ScanVariants & { name: string };

export function DocumentScanDialog({ onClose, onScanned, maxPages }: Props) {
  const [status, setStatus] = useState<'starting' | 'live' | 'error'>('starting');
  const [error, setError] = useState('');
  const [pages, setPages] = useState<DialogPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [aiEnhance, setAiEnhance] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const pagesRef = useRef<DialogPage[]>([]);
  pagesRef.current = pages;
  const aiRef = useRef(aiEnhance);
  aiRef.current = aiEnhance;

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const startCamera = async () => {
    setStatus('starting');
    setError('');
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setError(tr('Keine Kamera verfügbar'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setStatus('live');
    } catch {
      setStatus('error');
      setError(tr('Kein Zugriff auf die Kamera'));
    }
  };

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setStatus('starting');
      setError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        if (alive) {
          setStatus('error');
          setError(tr('Keine Kamera verfügbar'));
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (!alive) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setStatus('live');
      } catch {
        if (!alive) return;
        setStatus('error');
        setError(tr('Kein Zugriff auf die Kamera'));
      }
    };
    void run();
    return () => {
      alive = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selected = (list: DialogPage[], enhanced: boolean): ScannedPage[] =>
    list.map((page) => ({
      src: enhanced ? page.enhanced : page.raw,
      width: enhanced ? page.enhancedWidth : page.width,
      height: enhanced ? page.enhancedHeight : page.height,
      name: page.name,
    }));

  const takePages = (incoming: DialogPage[], enhanced: boolean) => {
    if (!incoming.length) return;
    const next = [...pagesRef.current, ...incoming];
    const limited = maxPages ? next.slice(0, maxPages) : next;
    pagesRef.current = limited;
    setPages(limited);
    if (maxPages && limited.length >= maxPages) {
      stopCamera();
      onScanned(selected(limited, enhanced));
    }
  };

  const settle = () => new Promise<void>((resolve) => window.setTimeout(resolve, 30));

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    /* Capture the framed page, not the area around the guide. */
    const sourceX = vw * 0.09;
    const sourceY = vh * 0.09;
    const sourceW = vw * 0.82;
    const sourceH = vh * 0.82;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sourceW);
    canvas.height = Math.round(sourceH);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, sourceX, sourceY, sourceW, sourceH, 0, 0, canvas.width, canvas.height);
    setBusy(true);
    setError('');
    await settle();
    try {
      const variants = scanVariantsFromCanvas(canvas);
      takePages(
        [{ ...variants, name: `Scan ${pagesRef.current.length + 1}` }],
        aiRef.current,
      );
    } catch {
      setError(tr('Scan fehlgeschlagen'));
    } finally {
      setBusy(false);
    }
  };

  const takeFiles = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError('');
    await settle();
    try {
      const incoming: DialogPage[] = [];
      for (const file of files) {
        const variants = await scanVariantsFromFile(file);
        incoming.push({
          ...variants,
          name: file.name.replace(/\.[^.]+$/, '') || `Scan ${pagesRef.current.length + incoming.length + 1}`,
        });
        if (maxPages && pagesRef.current.length + incoming.length >= maxPages) break;
      }
      takePages(incoming, aiRef.current);
    } catch {
      setError(tr('Scan fehlgeschlagen'));
    } finally {
      setBusy(false);
    }
  };

  const finish = () => {
    if (!pagesRef.current.length) return;
    stopCamera();
    onScanned(selected(pagesRef.current, aiEnhance));
  };

  return createPortal(
    <div className="scrim" onMouseDown={onClose}>
      <div
        className="modal scan-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr('Dokument scannen')}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <span className="modal-title">
            <ScanLine size={14} /> {tr('Dokument scannen')}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X size={14} />
          </button>
        </div>
        <div className="modal-body scan-body">
          <div className="scan-stage">
            <video
              ref={videoRef}
              className={`scan-video${status === 'live' ? ' live' : ''}`}
              muted
              playsInline
              autoPlay
            />
            {status === 'live' && <div className="scan-guide" aria-hidden="true" />}
            {status === 'starting' && (
              <div className="scan-state">
                <Loader2 className="spin" size={18} />
                <span>{tr('Kamera wird geöffnet …')}</span>
              </div>
            )}
            {status === 'error' && (
              <div className="scan-state">
                <Camera size={20} />
                <span>{error || tr('Keine Kamera verfügbar')}</span>
                <button className="btn sm" onClick={() => void startCamera()}>
                  {tr('Erneut versuchen')}
                </button>
              </div>
            )}
            {busy && status === 'live' && (
              <div className="scan-busy">
                <Loader2 className="spin" size={14} /> {tr('Scan wird verbessert …')}
              </div>
            )}
          </div>

          <label className="scan-ai">
            <input
              type="checkbox"
              checked={aiEnhance}
              disabled={busy}
              onChange={(event) => setAiEnhance(event.target.checked)}
            />
            <span>
              <strong>
                <Sparkles size={12} /> {tr('Mit lokaler KI verbessern')}
              </strong>
              <small>
                {tr(
                  'Entfernt Schatten, erhöht den Kontrast, schärft Text und richtet schiefe Seiten gerade. Läuft nur auf diesem Gerät.',
                )}
              </small>
            </span>
          </label>

          <div className="scan-actions">
            <button
              className="btn primary"
              onClick={() => void capture()}
              disabled={status !== 'live' || busy}
            >
              {busy ? <Loader2 className="spin" size={14} /> : <Camera size={14} />}
              {busy ? tr('Scan wird verarbeitet …') : tr('Seite aufnehmen')}
            </button>
            <button
              className="btn"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              {busy ? <Loader2 className="spin" size={14} /> : <FileUp size={14} />}
              {tr('Bilder wählen')}
            </button>
          </div>

          {pages.length > 0 && (
            <div className="scan-pages">
              {pages.map((page, index) => (
                <div className="scan-page" key={`${page.name}-${index}`}>
                  <img
                    src={aiEnhance ? page.enhanced : page.raw}
                    alt={page.name}
                    draggable={false}
                  />
                  <button
                    className="iconbtn scan-page-remove"
                    title={tr('Seite entfernen')}
                    aria-label={tr('Seite entfernen')}
                    onClick={() => {
                      const next = pages.filter((_, i) => i !== index);
                      pagesRef.current = next;
                      setPages(next);
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {error && status === 'live' && <p className="media-error">{error}</p>}

          <div className="scan-foot">
            <span className="scan-hint">
              {status === 'live'
                ? tr('Seite im Rahmen ausrichten und aufnehmen.')
                : tr('Bilder wählen, wenn keine Kamera verfügbar ist.')}
            </span>
            <div className="row">
              <button
                className="btn sm"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
              >
                {tr('Abbrechen')}
              </button>
              <button
                className="btn sm primary"
                onClick={finish}
                disabled={!pages.length || busy}
              >
                {tr('Fertig')}
                {pages.length > 0 ? ` (${pages.length})` : ''}
              </button>
            </div>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple={!maxPages || maxPages > 1}
          style={{ display: 'none' }}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) void takeFiles(files);
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
