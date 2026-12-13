/**
 * Source picker for media elements.
 *
 * Images and GIFs get the GoodNotes-style sheet: files, photo library (iOS
 * only), camera and a document scan. Audio and video offer a file or a
 * recording made right in the dialog.
 *
 * Everything is dependency-free: the camera and the microphone go through
 * `getUserMedia` + `MediaRecorder`, the scan is a local contrast/grayscale
 * pass over the captured photo.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Camera, FileUp, Image as ImageIcon, Mic, ScanLine, Square, Video, X } from 'lucide-react';
import { tr } from '../lib/i18n';

export type MediaKind = 'image' | 'audio' | 'video';

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Flattens a photo into a high-contrast grey "scan" of the page. */
const scanify = (src: string) =>
  new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = frame.data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        /* Stretch the mid tones to paper white and ink black. */
        const value = Math.max(0, Math.min(255, ((luma - 70) / 130) * 255));
        px[i] = value;
        px[i + 1] = value;
        px[i + 2] = value;
      }
      ctx.putImageData(frame, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

function Recorder({
  kind,
  onDone,
  onCancel,
}: {
  kind: 'audio' | 'video';
  onDone: (src: string, name: string) => void;
  onCancel: () => void;
}) {
  const [state, setState] = useState<'idle' | 'live' | 'saving'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(() => stopStream, []);

  useEffect(() => {
    if (state !== 'live') return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  const start = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === 'audio' ? { audio: true } : { audio: true, video: { facingMode: 'user' } },
      );
      streamRef.current = stream;
      if (videoRef.current && kind === 'video') {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => undefined);
      }
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || (kind === 'audio' ? 'audio/webm' : 'video/webm'),
        });
        stopStream();
        void readAsDataUrl(blob).then((src) =>
          onDone(src, `${kind === 'audio' ? 'Aufnahme' : 'Video'}-${Date.now()}.webm`),
        );
      };
      recorder.start();
      recorderRef.current = recorder;
      setSeconds(0);
      setState('live');
    } catch {
      setError(tr('Kein Zugriff auf Mikrofon oder Kamera'));
    }
  };

  const stop = () => {
    setState('saving');
    recorderRef.current?.stop();
    recorderRef.current = null;
  };

  return (
    <div className="media-recorder">
      {kind === 'video' && (
        <video ref={videoRef} className="media-recorder-preview" muted playsInline />
      )}
      <div className="media-recorder-row">
        <span className={`media-recorder-dot${state === 'live' ? ' on' : ''}`} />
        <span className="mono media-recorder-time">
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:
          {String(seconds % 60).padStart(2, '0')}
        </span>
        {state === 'idle' && (
          <button className="btn sm primary" onClick={() => void start()}>
            {kind === 'audio' ? <Mic size={12} /> : <Video size={12} />} {tr('Aufnahme starten')}
          </button>
        )}
        {state === 'live' && (
          <button className="btn sm danger" onClick={stop}>
            <Square size={11} /> {tr('Stoppen')}
          </button>
        )}
        {state === 'saving' && <span className="mono">{tr('Wird gespeichert …')}</span>}
        <button className="btn sm" onClick={onCancel}>
          {tr('Abbrechen')}
        </button>
      </div>
      {error && <p className="media-error">{error}</p>}
    </div>
  );
}

export function MediaSourceDialog({
  kind,
  title,
  onClose,
  onPick,
  floating = false,
}: {
  kind: MediaKind;
  title?: string;
  onClose: () => void;
  onPick: (src: string, name: string) => void;
  /** A widget dialog: no blurred backdrop, and it moves by its head. */
  floating?: boolean;
}) {
  const [mode, setMode] = useState<'menu' | 'record'>('menu');
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const startMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!floating || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    if (!target.closest('.modal-head')) return;
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    /* The portal sits outside the zoomed root, so these are screen pixels. */
    drag.current = { dx: event.clientX - box.left, dy: event.clientY - box.top };
    setPos({ x: box.left, y: box.top });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const grab = drag.current;
    const box = boxRef.current;
    if (!grab || !box) return;
    setPos({
      x: Math.min(
        Math.max(8, event.clientX - grab.dx),
        Math.max(8, window.innerWidth - box.offsetWidth - 8),
      ),
      y: Math.min(
        Math.max(8, event.clientY - grab.dy),
        Math.max(8, window.innerHeight - 48),
      ),
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const filesRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const scanRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const takeFile = (file: File | undefined, scan: boolean) => {
    if (!file) return;
    if (!scan) {
      void readAsDataUrl(file).then((src) => onPick(src, file.name));
      return;
    }
    setBusy(true);
    void readAsDataUrl(file)
      .then(scanify)
      .then((src) => onPick(src, `${file.name.replace(/\.[^.]+$/, '')}-scan.jpg`))
      .finally(() => setBusy(false));
  };

  const accept =
    kind === 'image' ? 'image/*,image/gif' : kind === 'audio' ? 'audio/*' : 'video/*';

  const options =
    kind === 'image'
      ? [
          {
            id: 'files',
            icon: <FileUp size={18} />,
            label: tr('Aus Dateien'),
            hint: tr('Bild oder GIF vom Gerät'),
            run: () => filesRef.current?.click(),
          },
          ...(isIos()
            ? [
                {
                  id: 'photos',
                  icon: <ImageIcon size={18} />,
                  label: tr('Aus Fotos'),
                  hint: tr('Fotomediathek'),
                  run: () => photosRef.current?.click(),
                },
              ]
            : []),
          {
            id: 'camera',
            icon: <Camera size={18} />,
            label: tr('Aus Kamera'),
            hint: tr('Foto aufnehmen'),
            run: () => cameraRef.current?.click(),
          },
          {
            id: 'scan',
            icon: <ScanLine size={18} />,
            label: tr('Dokument scannen'),
            hint: tr('Foto als gescannte Seite'),
            run: () => scanRef.current?.click(),
          },
        ]
      : [
          {
            id: 'files',
            icon: <FileUp size={18} />,
            label: tr('Aus Dateien'),
            hint: kind === 'audio' ? tr('Audiodatei') : tr('Videodatei'),
            run: () => filesRef.current?.click(),
          },
          {
            id: 'record',
            icon: kind === 'audio' ? <Mic size={18} /> : <Video size={18} />,
            label: tr('Aufnehmen'),
            hint: kind === 'audio' ? tr('Mit dem Mikrofon') : tr('Mit der Kamera'),
            run: () => setMode('record'),
          },
        ];

  return createPortal(
    <div
      className={`scrim${floating ? ' is-plain' : ''}`}
      onMouseDown={onClose}
    >
      <div
        ref={boxRef}
        className={`modal media-modal${floating ? ' is-floating' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? tr('Quelle wählen')}
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={startMove}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={pos ? { position: 'fixed', left: pos.x, top: pos.y, transform: 'none' } : undefined}
      >
        <div className="modal-head">
          <span className="modal-title">
            {title ??
              (kind === 'image'
                ? tr('Bild einfügen')
                : kind === 'audio'
                  ? tr('Audio')
                  : tr('Video'))}
          </span>
          <button className="iconbtn" onClick={onClose} title={tr('Schließen')}>
            <X size={14} />
          </button>
        </div>
        <div className="modal-body">
          {mode === 'record' ? (
            <Recorder
              kind={kind === 'audio' ? 'audio' : 'video'}
              onDone={onPick}
              onCancel={() => setMode('menu')}
            />
          ) : (
            <div className="media-options">
              {options.map((option) => (
                <button
                  key={option.id}
                  className="media-option"
                  onClick={option.run}
                  disabled={busy}
                >
                  <span className="media-option-icon">{option.icon}</span>
                  <span className="media-option-text">
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          {busy && <p className="media-error">{tr('Scan wird verarbeitet …')}</p>}
        </div>
        <input
          ref={filesRef}
          type="file"
          accept={accept}
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            takeFile(file, false);
          }}
        />
        <input
          ref={photosRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            takeFile(file, false);
          }}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            takeFile(file, false);
          }}
        />
        <input
          ref={scanRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            takeFile(file, true);
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
